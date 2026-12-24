import {useEffect,useRef,useState,type Dispatch,type MutableRefObject,type SetStateAction} from 'react';
import {saveBookmarkIcon,saveSettings,type Bookmark,type Layout} from './workbenchPreferences';
import type {WorkbenchView} from './workbenchView';
import {showSiteToast} from './SiteToast';

const ICON_FAIL_TTL=86_400_000;

export function readBookmarkIconFails(accountId:string):Record<string,number>{
  try{
    const raw=JSON.parse(localStorage.getItem('desk-icon-fail:'+accountId)||'{}');
    const now=Date.now(),clean:Record<string,number>={};
    for(const [k,v] of Object.entries(raw))if(typeof v==='number'&&now-v<ICON_FAIL_TTL)clean[k]=v;
    return clean;
  }catch{return {};}
}

export function writeBookmarkIconFails(accountId:string,map:Record<string,number>){
  try{localStorage.setItem('desk-icon-fail:'+accountId,JSON.stringify(map));}catch{/* Ignore storage limits */}
}

export function clearBookmarkIconFail(accountId:string,url:string){
  const fails=readBookmarkIconFails(accountId);
  if(url in fails||('ext:'+url) in fails){
    delete fails[url];
    delete fails['ext:'+url];
    writeBookmarkIconFails(accountId,fails);
  }
}

function ensureVisibleIconPng(png:string):Promise<string>{
  if(typeof document==='undefined'||!png.startsWith('data:image/'))return Promise.resolve(png);
  return new Promise(resolve=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const w=img.naturalWidth||64,h=img.naturalHeight||64;
        if(!w||!h){resolve(png);return;}
        const probe=document.createElement('canvas');
        probe.width=w;probe.height=h;
        const pctx=probe.getContext('2d');
        if(!pctx){resolve(png);return;}
        pctx.drawImage(img,0,0,w,h);
        const {data}=pctx.getImageData(0,0,w,h);
        let visible=0,nearWhite=0,transparent=0;
        const total=w*h;
        for(let i=0;i<data.length;i+=4){
          const a=data[i+3];
          if(a<=20){transparent++;continue;}
          visible++;
          if(data[i]>=225&&data[i+1]>=225&&data[i+2]>=225)nearWhite++;
        }
        // Only add a dark backdrop when a transparent icon is almost entirely white,
        // which would otherwise disappear against the light bookmark icon badge.
        if(visible>0&&transparent>total*0.05&&nearWhite/visible>=0.9){
          const size=Math.max(64,w,h);
          const out=document.createElement('canvas');
          out.width=size;out.height=size;
          const ctx=out.getContext('2d');
          if(!ctx){resolve(png);return;}
          ctx.fillStyle='#18181b';
          ctx.fillRect(0,0,size,size);
          const pad=Math.round(size*0.14);
          const inner=size-pad*2;
          const scale=Math.min(inner/w,inner/h);
          const dw=w*scale,dh=h*scale;
          ctx.drawImage(img,(size-dw)/2,(size-dh)/2,dw,dh);
          resolve(out.toDataURL('image/png'));
          return;
        }
      }catch{/* Keep original icon */}
      resolve(png);
    };
    img.onerror=()=>resolve(png);
    img.src=png;
  });
}

function askExtensionFavicon(url:string){
  if(!document.documentElement.dataset.chromeBookmarkFavicon)return Promise.resolve<string|undefined>(undefined);
  return new Promise<string|undefined>(resolve=>{
    const timer=window.setTimeout(()=>{cleanup();resolve(undefined);},1800);
    function onResult(event:Event){
      const detail=(event as CustomEvent<{url?:string;png?:string}>).detail;
      if(detail?.url!==url)return;
      cleanup();
      resolve(typeof detail.png==='string'&&detail.png.startsWith('data:image/png;base64,')?detail.png:undefined);
    }
    function cleanup(){window.clearTimeout(timer);window.removeEventListener('workbench-bookmark-favicon-result',onResult);}
    window.addEventListener('workbench-bookmark-favicon-result',onResult);
    window.dispatchEvent(new CustomEvent('workbench-bookmark-favicon',{detail:url}));
  });
}

export function useBookmarkIconSync({view,bookmarks,layoutRef,setLayout,resolveFallback}:{
  view:WorkbenchView;
  bookmarks:Bookmark[];
  layoutRef:MutableRefObject<Layout>;
  setLayout:Dispatch<SetStateAction<Layout>>;
  resolveFallback:(url:string)=>string;
}){
  const iconAttempted=useRef(new Set<string>());
  const pendingIconUpdates=useRef(new Map<string,string>());
  const iconFlushTimer=useRef(0);
  const [extReady,bumpExtReady]=useState(0);

  function flushBookmarkIcons(){
    iconFlushTimer.current=0;
    const updates=new Map(pendingIconUpdates.current);
    pendingIconUpdates.current.clear();
    if(!updates.size)return;
    const currentList=layoutRef.current.bookmarks??[];
    let changed=false;
    const nextBookmarks=currentList.map(b=>{
      const icon=updates.get(b.id);
      if(!icon||b.icon)return b;
      changed=true;
      return {...b,icon};
    });
    if(!changed)return;
    const next={...layoutRef.current,bookmarks:nextBookmarks};
    layoutRef.current=next;
    setLayout(next);
    void saveSettings(view,{layout:next},undefined,undefined,true).catch(()=>{/* Retry on next load */});
  }

  function queueBookmarkIconSave(id:string,icon:string){
    pendingIconUpdates.current.set(id,icon);
    if(!iconFlushTimer.current)iconFlushTimer.current=window.setTimeout(flushBookmarkIcons,350);
  }

  function captureBookmarkIcon(toolId:string,png:string){
    const b=(layoutRef.current.bookmarks??[]).find(item=>item.id===toolId);
    if(!b||b.icon)return;
    const key='capture:'+toolId;
    if(iconAttempted.current.has(key))return;
    iconAttempted.current.add(key);
    void ensureVisibleIconPng(png).then(ready=>saveBookmarkIcon(view,{iconPng:ready})).then(saved=>{
      if(saved)queueBookmarkIconSave(toolId,saved);
    }).catch(()=>{/* Keep fallback */});
  }

  useEffect(()=>{
    const onReady=()=>bumpExtReady(n=>n+1);
    window.addEventListener('workbench-bookmark-favicon-ready',onReady);
    const checkVersion=()=>{
      const ds=document.documentElement.dataset;
      if(!(ds.chromeBookmarkDrop||ds.chromeBookmarkSync))return;
      const ver=ds.workbenchBookmarksVersion||'';
      const [maj=0,min=0]=ver.split('.').map(Number);
      if(maj>1||(maj===1&&min>=7))return;
      try{
        const key='desk-ext-hint-1.7';
        if(sessionStorage.getItem(key))return;
        sessionStorage.setItem(key,'1');
      }catch{/* Ignore storage limits */}
      showSiteToast({type:'info',text:'工作台书签扩展已更新至 1.7.0，请在 Chrome 扩展页点一下重载。'});
    };
    const timer=window.setTimeout(checkVersion,1200);
    return ()=>{window.clearTimeout(timer);window.removeEventListener('workbench-bookmark-favicon-ready',onReady);};
  },[]);

  useEffect(()=>{
    const hasExt=!!document.documentElement.dataset.chromeBookmarkFavicon;
    const fails=readBookmarkIconFails(view.accountId);
    const missing=bookmarks.filter(b=>{
      if(b.icon)return false;
      const attemptKey='fetch:'+b.id+':'+b.url+(hasExt?':ext':'');
      if(iconAttempted.current.has(attemptKey))return false;
      const fallback=resolveFallback(b.url);
      if(!fallback.startsWith('http://')&&!fallback.startsWith('https://'))return false;
      if(fails[b.url]&&(!hasExt||fails['ext:'+b.url]))return false;
      return true;
    });
    if(!missing.length)return;
    let cancelled=false;
    const queue=[...missing];
    for(const b of queue)iconAttempted.current.add('fetch:'+b.id+':'+b.url+(hasExt?':ext':''));
    const worker=async()=>{
      while(!cancelled&&queue.length){
        const b=queue.shift()!;
        let saved:string|null|undefined;
        if(!fails[b.url]){
          try{saved=await saveBookmarkIcon(view,{url:b.url});}catch{/* Ignore transient failure */}
          if(!saved){fails[b.url]=Date.now();writeBookmarkIconFails(view.accountId,fails);}
        }
        if(!saved&&hasExt&&!fails['ext:'+b.url]){
          const png=await askExtensionFavicon(b.url);
          if(png){
            try{
              const ready=await ensureVisibleIconPng(png);
              saved=await saveBookmarkIcon(view,{iconPng:ready});
            }catch{/* Ignore upload failure */}
          }
          if(!saved){fails['ext:'+b.url]=Date.now();writeBookmarkIconFails(view.accountId,fails);}
        }
        if(saved){
          delete fails[b.url];delete fails['ext:'+b.url];writeBookmarkIconFails(view.accountId,fails);
          queueBookmarkIconSave(b.id,saved);
        }
      }
    };
    const count=Math.min(3,queue.length);
    void Promise.all(Array.from({length:count},()=>worker()));
    return ()=>{cancelled=true;};
  },[extReady,bookmarks.map(b=>b.id+':'+b.url+':'+(b.icon||'')).join('|')]);

  useEffect(()=>()=>{if(iconFlushTimer.current)window.clearTimeout(iconFlushTimer.current);},[]);

  return {captureBookmarkIcon};
}
