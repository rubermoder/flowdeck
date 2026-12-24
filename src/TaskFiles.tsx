import {TransferFill,saveOriginal} from './TransferFill';
import {useEffect,useState,useRef} from 'react';
import {Download,Paperclip,X} from 'lucide-react';
import {deskId,settingsPath,settingsSender} from './workbenchPreferences';
import type {WorkbenchView} from './workbenchView';

import {AttachmentIcon} from './WorkbenchMessages';
import SideDrawer from './SideDrawer';
type Stored={key:string;name:string};
export function useTaskFiles(view:WorkbenchView,taskId?:string){
  const [id]=useState(()=>taskId??deskId());
  const path='/task-files/'+id;
  const [preview,open]=useState<{url:string;name:string;file?:File;trigger:HTMLElement}>();
  const [files,list]=useState<Stored[]>([]);
  const [pending,queue]=useState<{key:string;file:File}[]>([]);
  const [progress,setProgress]=useState<Record<string,number|undefined>>({});
  const downloads=useRef(new Map<string,AbortController>());
  useEffect(()=>()=>{downloads.current.forEach(c=>c.abort());},[]);
  function paint(key:string,value?:number){
    setProgress(old=>({...old,[key]:value}));
  }
  function clear(key:string){
    setProgress(old=>{const next={...old};delete next[key];return next;});
  }
  async function download(key:string,url:string,name:string){
    if(downloads.current.has(key))return;
    const controller=new AbortController();
    downloads.current.set(key,controller);
    warn('');paint(key);
    try{
      await saveOriginal(url,name,v=>paint(key,v),controller.signal);
      await new Promise(resolve=>setTimeout(resolve,240));
    }catch{if(!controller.signal.aborted)warn('下载失败，请重试。');}
    finally{downloads.current.delete(key);clear(key);}
  }
  const [error,warn]=useState('');
  const [retry,setRetry]=useState(false);
  useEffect(()=>{
    if(!taskId)return;
    const controller=new AbortController();
    fetch(settingsPath+path,{cache:'no-store',signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      list((await r.json()).files);
    }).catch(()=>{if(!controller.signal.aborted)warn('附件列表读取失败，请重新打开。');});
    return ()=>controller.abort();
  },[path,taskId]);
  function add(items:FileList|File[]){
    const next=Array.from(items);
    if(files.length+pending.length+next.length>20)return warn('每条待办最多 20 个附件。');
    if(next.some(f=>!f.size||f.size>80*1024*1024||new TextEncoder().encode(f.name).length>220))
      return warn('请选择非空、单个不超过 80 MB 且文件名不超过 220 字节的文件。');
    warn('');
    queue(old=>[...old,...next.map(file=>({key:deskId(),file}))]);
  }
  async function upload(target=id){
    const split=target!==id;
    const destination='/task-files/'+target;
    if(split&&taskId){
      const send=await settingsSender(view);
      await send(destination+'?from='+encodeURIComponent(taskId),'{}');
    }
    if(!pending.length)return;
    try{
      const send=await settingsSender(view);
      for(const {file,key} of pending){
        paint(key);
        const chunk=512*1024;
        for(let offset=0;offset<file.size;offset+=chunk){
          const result=await send(destination+'/'+key+'?size='+file.size+'&offset='+offset,file.slice(offset,offset+chunk),file.name);
          if(result.saved){paint(key,100);break;}
          paint(key,Math.min(99,Math.floor((offset+chunk)*100/file.size)));
          if(offset+chunk>=file.size)throw Error('上传未确认');
        }
        setTimeout(()=>clear(key),240);
        if(split)continue;
        queue(old=>old.filter(x=>x.key!==key));
        list(old=>[...old,{key,name:file.name}]);
      }
      await new Promise(resolve=>setTimeout(resolve,240));
    }catch(e){
      pending.forEach(x=>clear(x.key));
      if(split)throw e;
      setRetry(true);
      throw Error('待办已保存，附件未全部上传。可重试附件或移除未上传文件。'+(e as Error).message);
    }
  }
  const drop={
    onDragOver(e:React.DragEvent){
      if(!e.dataTransfer.types.includes('Files'))return;
      e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';
      e.currentTarget.setAttribute('data-file-over','');
    },
    onDragLeave(e:React.DragEvent){
      if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))e.currentTarget.removeAttribute('data-file-over');
    },
    onDrop(e:React.DragEvent){
      if(!e.dataTransfer.types.includes('Files'))return;
      const handled=e.defaultPrevented;
      e.preventDefault();e.stopPropagation();e.currentTarget.removeAttribute('data-file-over');
      if(!handled&&!e.currentTarget.closest('fieldset:disabled'))add(e.dataTransfer.files);
    }
  };
  function attachment({key,name}:Stored,file?:File){
    const url=settingsPath+path+'/'+key;
    const action=file
      ?<button type="button" aria-label={'移除 '+name} onClick={()=>queue(old=>old.filter(x=>x.key!==key))}><X size={16}/></button>
      :<a href={url+'?download'} download={name} onClick={e=>{e.preventDefault();void download(key,e.currentTarget.href,name);}} aria-label={'下载 '+name}><Download size={16}/></a>;
    const active=Object.hasOwn(progress,key);
    const label=file?'正在上传 ':'正在下载 ';
    const fill=active?<TransferFill value={progress[key]} label={label+name}/>:null;
    const status=active?<span className="workbench-file-open-label">{progress[key]===undefined?label:progress[key]+'%'}</span>:file&&<span className="workbench-file-open-label">待上传</span>;
    return <div className="task-file workbench-file-card" key={key}>
      <div className="workbench-file-row">{fill}
        <button type="button" className="workbench-file-open workbench-file-label" aria-label={'打开 '+name} onClick={e=>open({url,name,file,trigger:e.currentTarget})}>
          <AttachmentIcon name={name}/><span>{name}</span>{status}
        </button>{action}
      </div>
    </div>;
  }
  const picker=useRef<HTMLInputElement>(null);
  const field=<div className="task-files">
    <input ref={picker} type="file" multiple hidden onChange={e=>{if(e.target.files?.length)add(e.target.files);e.target.value='';}}/>
    <button type="button" className="task-attach-bar" onClick={()=>picker.current?.click()}>
      <Paperclip size={15} aria-hidden="true"/>
      <span>添加附件</span>
      <small>{files.length+pending.length>0?`已选 ${files.length+pending.length} 个`:'支持拖放 · 单个 ≤ 80 MB'}</small>
    </button>
    {error&&<small role="alert">{error}</small>}
    {!!(files.length||pending.length)&&<div className="workbench-message-attachments">
      {files.map(item=>attachment(item))}
      {pending.map(({key,file})=>attachment({key,name:file.name},file))}
    </div>}
    {preview&&<TaskPreview {...preview} close={()=>open(undefined)}/>}
  </div>;
  return {id,field,drop,upload,retry,pending};
}

function TaskPreview({url,file,name,close}:{url:string;file?:File;name:string;close:()=>void}){
  const [src,setSrc]=useState('');
  const [text,setText]=useState<string>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    let href='';
    async function read(){
      const type=/\.pdf$/i.test(name)?'application/pdf':/\.(png|jpe?g|gif|webp)$/i.test(name)?'image':/\.(mp4|webm)$/i.test(name)?'video':/\.(mp3|wav)$/i.test(name)?'audio':'';
      if(!type&&!/\.(txt|md|json|csv|log)$/i.test(name))throw Error();
      const data=file??await fetch(url,{signal:controller.signal}).then(r=>{if(!r.ok)throw Error();return r.blob();});
      if(controller.signal.aborted)return;
      if(!type)return setText(await data.slice(0,500000).text());
      href=URL.createObjectURL(type==='application/pdf'?data.slice(0,data.size,type):data);
      setSrc(href);
    }
    read().catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>{controller.abort();if(href)URL.revokeObjectURL(href);};
  },[url,file,name]);
  return <SideDrawer title={name} width={900} onClose={close} onBack={close} backLabel="返回待办">
    {()=>failed?<p>暂不支持在线查看。{!file&&<a href={url+'?download'} download={name}>下载原件</a>}</p>
      :text!==undefined?<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text}{text.length>=500000?'…':''}</pre>
      :!src?'正在读取…':/\.pdf$/i.test(name)?<iframe src={src+'#pagemode=thumbs'} title={name} style={{width:'100%',height:'100%',border:0}}/>
      :/\.(mp4|webm)$/i.test(name)?<video src={src} controls style={{maxWidth:'100%'}}/>
      :/\.(mp3|wav)$/i.test(name)?<audio src={src} controls/>:<img src={src} alt={name} style={{maxWidth:'100%'}}/>}
  </SideDrawer>;
}
