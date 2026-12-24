import type {DeskTask} from './workbenchPreferences';
import {ChoiceField} from './WorkbenchFields';
import {mobilePageQuery} from './bodyScrollLock';
import {useLayoutEffect,useEffect,useId,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,CornerDownLeft,Plus,Search,Check,ChevronDown} from 'lucide-react';
import {ToolIcon,type WorkbenchTool as Tool} from './WorkbenchToolActions';
import {Highlight,useToolMatches} from './WorkbenchStudio';
import SearchField from './SearchField';
import {saveSettings,type SearchSettings as Prefs} from './workbenchPreferences';
import {showSiteToast} from './SiteToast';
import WorkbenchMessages from './WorkbenchMessages';
import type {WorkbenchView} from './workbenchView';

type Engine={name:string;url:string;icon?:string};
const engines:Engine[]=[
  {name:'百度',url:'https://www.baidu.com/s?wd=%s',icon:new URL('./workbench-baidu.png',import.meta.url).href},
  {name:'Google',url:'https://www.google.com/search?q=%s',icon:new URL('./workbench-google.png',import.meta.url).href},
  {name:'必应',url:'https://www.bing.com/search?q=%s',icon:new URL('./workbench-bing.png',import.meta.url).href},
  {name:'搜狗',url:'https://www.sogou.com/web?query=%s',icon:new URL('./workbench-sogou.png',import.meta.url).href},
];

function validTemplate(url:string){
  try{
    const u=new URL(url);
    return u.protocol==='https:'&&!u.username&&!u.password&&url.startsWith(u.origin+'/')&&
      url.split('%s').length===2&&!/\s/.test(url);
  }catch{return false;}
}
function preferences(key:string,remote?:Partial<Prefs>):Prefs{
  try{
    const {name,custom=[],suggest,history,directAppEnter}=remote??JSON.parse(localStorage.getItem(key)||'{}');
    if(Array.isArray(custom)&&custom.every(e=>typeof e?.name==='string'&&validTemplate(e.url)))
      return {history:history!==false,name,custom:custom.map(({name,url})=>({name,url})),suggest:suggest!==false,directAppEnter:!!directAppEnter};
  }catch{/* Private browsing or invalid settings. */}
  return {name:engines[0].name,custom:[],suggest:true,history:true,directAppEnter:false};
}

// Baidu supplies JSONP. Give each request its own opaque origin, no account access,
// and accept text only from the active frame. Never run remote code in the site.
function useSuggestions(term:string){
  const [result,setResult]=useState<{term:string;words:string[]}>();
  useEffect(()=>{
    if(!term||term.length>160)return;
    const frame=document.createElement('iframe');
    frame.hidden=true;
    frame.sandbox.add('allow-scripts');
    frame.referrerPolicy='no-referrer';
    function receive(e:MessageEvent){
      if(e.source!==frame.contentWindow||e.origin!=='null'||!Array.isArray(e.data))return;
      const words=e.data.slice(0,10).filter((v):v is string=>typeof v==='string'&&v.trim()!==''&&v.length<240);
      setResult({term,words});
      dispose();
    }
    function dispose(){
      window.removeEventListener('message',receive);
      frame.remove();
      clearTimeout(timeout);
    }
    let timeout:number;
    const timer=window.setTimeout(()=>{
      window.addEventListener('message',receive);
      frame.srcdoc='<meta name="referrer" content="no-referrer">'+
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' https://suggestion.baidu.com/su">'+
        '<script>function suggest(data){parent.postMessage(data.s,"*")}</script>'+
        '<script charset="gbk" src="https://suggestion.baidu.com/su?p=3&amp;cb=suggest&amp;wd='+encodeURIComponent(term)+'"></script>';
      document.body.append(frame);
      timeout=window.setTimeout(dispose,4500);
    },240);
    return ()=>{clearTimeout(timer);dispose();};
  },[term]);
  return term===result?.term?result.words:[];
}

function logo(engine:Engine){
  return engine.icon?<img src={engine.icon} width={23} height={23} alt=""/>:<b>{Array.from(engine.name)[0]}</b>;
}

export function useSearchSettings(view:WorkbenchView){
  const key='desk-search:'+view.accountId;
  const [prefs,setPrefs]=useState(()=>preferences(key,view.catalog?.preferences?.search));
  function apply(next:Prefs){
    setPrefs(next);
    try{localStorage.setItem(key,JSON.stringify(next));}catch{/* Server is authoritative. */}
  }
  return {prefs,apply};
}

export function readEngineFields(fields:FormData,prefs:Prefs){
  const name=String(fields.get('name')||'').trim(),url=String(fields.get('url')||'').trim().replace('%s%','%s');
  const custom=prefs.custom.filter(item=>!fields.getAll('remove').includes(item.name));
  if(name||url){
    if(!name||!validTemplate(url))throw Error('请填写名称和 HTTPS 搜索地址，用 %s 表示关键词。');
    if([...engines,...custom].some(item=>item.name===name))throw Error('这个名称已存在。');
    custom.push({name,url});
  }
  const selected=String(fields.get('defaultEngine'));
  return {custom,suggest:fields.has('suggest'),history:fields.has('history'),directAppEnter:fields.has('directAppEnter'),
    name:name||([...engines,...custom].some(item=>item.name===selected)?selected:engines[0].name)};
}

export function EngineFields({prefs}:{prefs:Prefs}){
  return <>
    <strong>搜索偏好</strong>
    <ChoiceField label="默认引擎" name="defaultEngine" value={prefs.name}
      options={[...engines,...prefs.custom].map(item=>[item.name,item.name])}/>
    <label className="desk-check"><input type="checkbox" name="suggest" defaultChecked={prefs.suggest}/><span>百度搜索联想<em>输入内容会发给百度</em></span></label>
    <label className="desk-check"><input type="checkbox" name="history" defaultChecked={prefs.history}/>保存本机搜索记录</label>
    <label className="desk-check"><input type="checkbox" name="directAppEnter" defaultChecked={!!prefs.directAppEnter}/>单个结果直接打开</label>
    {prefs.custom.map(item=><label key={item.name} className="desk-check"><input type="checkbox" name="remove" value={item.name}/><span>移除 {item.name}<em>保存后生效</em></span></label>)}
    <details className="desk-more-engine"><summary>添加搜索引擎</summary>
    <label>引擎名称<input aria-label="新增引擎名称" name="name" autoComplete="off" maxLength={24} placeholder="例如 DuckDuckGo"/></label>
    <div className="desk-engine-url">
      <label>搜索地址<input name="url" autoComplete="off" maxLength={1000} placeholder="https://duckduckgo.com/?q=%s" aria-describedby="desk-url-help"/></label>
      <small id="desk-url-help">使用 HTTPS，%s 代表搜索词。</small>
    </div>
    </details>
  </>;
}

export default function DeskSearch({view,settings,edit,tools,aliases,openTool,ask,used,tasks}:{tasks?:DeskTask[];used?:Record<string,number>;tools:Tool[];aliases:Record<string,string>;openTool:(t:Tool)=>void;ask:(q:string)=>void;view:WorkbenchView;settings:ReturnType<typeof useSearchSettings>;edit:()=>void}){
  const {prefs,apply}=settings;
  const historyKey='desk-history:'+view.accountId;
  const [history,setHistory]=useState<string[]>(()=>{
    try{const words=JSON.parse(localStorage.getItem(historyKey)||'[]');return Array.isArray(words)?words.filter(x=>typeof x==='string').slice(0,10):[];}catch{return [];}
  });
  function remember(next:string[]){
    setHistory(next);
    try{if(next.length)localStorage.setItem(historyKey,JSON.stringify(next));else localStorage.removeItem(historyKey);}catch{/* Optional local history. */}
  }
  useEffect(()=>{if(!prefs.history)remember([]);},[prefs.history,historyKey]);
  const [text,setText]=useState('');
  const [panel,setPanel]=useState<'engines'|'words'|null>(null);
  const [selection,select]=useState('');
  const [composing,setComposing]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const form=useRef<HTMLFormElement>(null);
  const listId=useId();
  const engineId=useId();
  const engineButton=useRef<HTMLButtonElement>(null);
  function focusEngine(){
    const active=form.current?.querySelector<HTMLButtonElement>('.desk-engines [aria-pressed=true]');
    active?.focus({preventScroll:true});
    active?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const choices=[...engines,...prefs.custom];
  const engine=choices.find(item=>item.name===prefs.name)??engines[0];
  const trimmed=text.trim();
  const skipBaidu=engine.name!=='百度'&&engine.name!=='搜狗'&&/^[a-zA-Z0-9._:/-]+$/.test(trimmed);
  const term=panel==='words'&&!composing&&prefs.suggest&&!skipBaidu?trimmed:'';
  const words=useSuggestions(term);
  const recent=panel==='words'&&!text&&prefs.history;
  const query=!composing?trimmed:'';
  const {candidates,check,unused,group}=useToolMatches(query,tools,aliases);
  const apps=recent&&used?tools.filter(t=>used[t.id]).sort((a,b)=>used[b.id]-used[a.id]).slice(0,3):candidates.slice(0,4);
  const web=recent?history:words.length?[...new Set([term,...words])].slice(0,10):[];
  const items:{id:string;label:string;tool?:Tool;note:string;run:()=>void}[]=panel==='words'?apps.map(tool=>({id:'app:'+tool.id,label:tool.title,tool,note:recent?'最近使用':'应用 · '+tool.group,run:()=>openTool(tool)})):[];
  if(panel==='words'&&query&&(check||unused||group||/待办|消息|文件|附件|今日安排|整理周报|延期检查/.test(query)||candidates.length>4)){
    items.push({id:'desk',label:query,note:'快速启动',run:()=>ask(query)});
  }
  for(const word of web)items.push({id:'web:'+word,label:word,note:'',run:()=>search(word)});
  const results=useRef<HTMLDivElement>(null);
  const hasResults=items.length>0;
  useLayoutEffect(()=>{
    const box=results.current;
    if(!box)return;
    const surface=box.closest('#site-content');
    const viewport=window.visualViewport;
    function fit(){
      if(!box)return;
      if(!matchMedia(mobilePageQuery).matches){box.style.removeProperty('--result-room');return;}
      const bottom=viewport?viewport.offsetTop+viewport.height:innerHeight;
      const pages=document.querySelector('.desk-pages')?.getBoundingClientRect().top||innerHeight;
      const top=form.current!.closest('.desk-search')!.getBoundingClientRect().bottom+12;
      box.style.setProperty('--result-room',Math.max(48,Math.min(bottom,pages)-top-8)+'px');
    }
    function align(){
      const bar=form.current?.closest('.desk-search');
      const header=document.querySelector('.site-header');
      if(bar&&header&&matchMedia(mobilePageQuery).matches&&bar.getBoundingClientRect().top<header.getBoundingClientRect().bottom){
        if(surface?.scrollTop)surface.scrollTop=0;
        window.scrollTo({top:0,behavior:'instant'});
      }
      fit();
    }
    align();
    window.addEventListener('resize',align);
    surface?.addEventListener('scroll',fit);
    window.addEventListener('scroll',fit);
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
    return ()=>{
      window.removeEventListener('resize',align);
      surface?.removeEventListener('scroll',fit);
      window.removeEventListener('scroll',fit);
      viewport?.removeEventListener('resize',fit);
      viewport?.removeEventListener('scroll',fit);
    };
  },[hasResults]);
  const active=items.findIndex(item=>item.id===selection);
  const value=items[active]?.label??text;
  function pick(i:number){
    if(composing)return;
    const item=items[i];
    if(item){dismiss();input.current?.blur();item.run();return;}
    if(i<0&&query&&prefs.directAppEnter&&apps.length===1){dismiss();input.current?.blur();openTool(apps[0]);return;}
    search(text);
  }
  const choice=useRef(0);
  function save(next:Prefs){
    const ticket=++choice.current;
    apply(next);
    void saveSettings(view,{search:next}).catch(()=>{
      if(ticket!==choice.current)return;
      apply(preferences('',view.catalog?.preferences?.search??{}));
      showSiteToast({type:'error',text:'搜索引擎未同步，请重新选择。'});
    });
  }
  function dismiss(){setPanel(null);select('');}
  useEffect(()=>{
    function focus(e:KeyboardEvent){
      if(e.key!=='/'||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||document.querySelector('dialog[open]')||
        (e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]')))return;
      e.preventDefault();input.current?.focus();
    }
    function outside(e:Event){
      if(!form.current?.contains(e.target as Node))dismiss();
    }
    window.addEventListener('keydown',focus);
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    return ()=>{
      window.removeEventListener('keydown',focus);
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
    };
  },[]);
  useEffect(()=>{
    if(active>=0)document.getElementById(listId+active)?.scrollIntoView({block:'nearest'});
  },[active,listId]);
  function search(word:string){
    if(!word.trim()||composing){input.current?.focus();return;}
    window.open(engine.url.replace('%s',encodeURIComponent(word.trim())),'_blank','noopener,noreferrer');
    if(prefs.history)remember([word.trim(),...history.filter(t=>t!==word.trim())].slice(0,10));
    setText(word);dismiss();input.current?.blur();
  }
  return <div className="desk-search">
    <form ref={form} role="search" onSubmit={e=>{e.preventDefault();pick(active);}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||composing)return;
        if(e.key==='Escape'&&panel){
          e.preventDefault();
          if(panel==='engines')engineButton.current?.focus({preventScroll:true});
          dismiss();return;
        }
        if(e.target===engineButton.current&&['ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault();select('');setPanel('engines');requestAnimationFrame(focusEngine);return;
        }
        if(panel==='engines'&&(e.target as Element).closest('.desk-engines')&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
          e.preventDefault();
          const options=Array.from(form.current!.querySelectorAll<HTMLButtonElement>('.desk-engines button'));
          const i=options.indexOf(e.target as HTMLButtonElement);
          const delta=e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1;
          options[e.key==='Home'?0:e.key==='End'?options.length-1:(i+delta+options.length)%options.length].focus();
          return;
        }
        if(e.target!==input.current||!items.length||!['ArrowUp','ArrowDown'].includes(e.key))return;
        e.preventDefault();
        select(items[e.key==='ArrowDown'?(active+1)%items.length:active<=0?items.length-1:active-1].id);
      }}>
      <button type="button" className="desk-engine" ref={engineButton} aria-label={'切换搜索引擎，当前'+engine.name}
        title="切换搜索引擎" aria-controls={engineId} aria-expanded={panel==='engines'}
        onClick={()=>{
          select('');setPanel(panel==='engines'?null:'engines');
          if(panel!=='engines')requestAnimationFrame(focusEngine);
        }}><span key={engine.name}>{logo(engine)}</span><ChevronDown size={12}/></button>
      <SearchField ref={input} label="搜索网页" autoComplete="off" spellCheck={false} enterKeyHint="search"
        aria-autocomplete="list" aria-controls={items.length?listId:undefined}
        aria-activedescendant={items[active]?listId+active:undefined}
        value={value} placeholder="搜索网页或应用" onFocus={()=>{select('');setPanel('words');}}
        onClick={()=>setPanel('words')} onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}
        onValueChange={v=>{setText(v);select('');setPanel('words');}}/>
      {/* In WebKit a mouse press can focus the directory and dismiss the menu before click. */}
      <div id={engineId} inert={panel!=='engines'} className="desk-popup desk-engines" role="group" aria-label="搜索引擎"
        onMouseDown={e=>{if(e.button===0&&(e.target as Element).closest('button'))e.preventDefault();}}>
        {choices.map(item=><button type="button" key={item.name} aria-label={item.name}
          aria-pressed={item.name===engine.name}
          onClick={()=>{save({...prefs,name:item.name});dismiss();input.current?.focus();}}>{logo(item)}<span>{item.name}</span>{item.name===engine.name&&<Check size={15}/>}</button>)}
        <button type="button" aria-label="管理搜索引擎" title="管理搜索引擎" data-tooltip-overflow="span" onClick={()=>{dismiss();edit();}}><Plus size={18}/><span>管理引擎</span></button>
      </div>
      {!!items.length&&<div ref={results} className="desk-popup desk-words">
        {recent&&history.length>0&&<button type="button" className="desk-clear" onClick={()=>{remember([]);input.current?.focus();}}>清空搜索历史</button>}
        <div role="listbox" id={listId} aria-label="搜索联想">
          {items.map(({id,label,tool,note},i)=><button key={id} role="option" type="button" id={listId+i} tabIndex={-1}
            aria-selected={i===active} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(i)}>
            {tool?<span className="desk-app-icon"><ToolIcon src={tool.icon} title={label} bookmarkUrl={tool.revision==='bookmark'?tool.url:undefined}/></span>:<Search size={15}/>}
            <Highlight text={label} term={query}/>{note&&<small>{note}</small>}
          </button>)}
        </div>
        <div className="desk-keys" aria-hidden="true"><ArrowUp/><ArrowDown/>选择<CornerDownLeft/>{items[active]?.note?'打开':'搜索网页'}</div>
      </div>}
    </form>
    <WorkbenchMessages tasks={tasks} view={view}/>
  </div>;
}
