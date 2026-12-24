import {useEffect,useRef,useState,type PointerEvent as DeskPointer} from 'react';
import {CheckCheck,FolderInput,FolderPlus,Layers,Link2,SquareDashedMousePointer,Trash2,X} from 'lucide-react';
import {ToolIcon} from './WorkbenchToolActions';
import WorkbenchEditor from './WorkbenchEditor';
import {ChoiceField} from './WorkbenchFields';
import {folderId} from './WorkbenchFolder';
import type {Layout} from './workbenchPreferences';

type Entry={id:string;group:string;title:string;url:string;revision?:string;icon?:string};
type Action='移动到分页'|'移入文件夹'|'新建文件夹'|'检查书签'|'删除书签';

export function useCardSelection(){
  const [selected,set]=useState<Set<string>>();
  const [action,open]=useState<Action>();
  const area=useRef<HTMLDivElement>(null);
  const cancelDrag=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>()=>cancelDrag.current?.(),[]);
  function finish(){cancelDrag.current?.();set(undefined);open(undefined);}
  useEffect(()=>{
    if(!selected||action)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
      e.preventDefault();
      if(cancelDrag.current)cancelDrag.current();else finish();
    };
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[!!selected,action]);
  function toggle(id:string){
    const next=new Set(selected);
    if(!next.delete(id))next.add(id);
    set(next);
  }
  function start(e:DeskPointer<HTMLDivElement>){
    if(e.button!==0||e.pointerType!=='mouse'||!e.isPrimary||(!selected&&!e.shiftKey))return;
    const node=e.target as Element;
    if(!node.closest('.desk-collection')||node.closest('button,a,input,textarea,[data-widget],dialog,[popover]'))return;
    e.preventDefault();e.stopPropagation();
    const x=e.clientX,y=e.clientY,box=area.current!;
    const cards=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.workbench-group [data-select-id]'));
    const active=selected;
    const end=()=>{
      box.hidden=true;cancelDrag.current=undefined;
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);
    };
    const cancel=()=>{end();set(active);};
    function move(event:PointerEvent){
      if(event.pointerId!==e.pointerId)return;
      const left=Math.min(x,event.clientX),top=Math.min(y,event.clientY);
      const width=Math.abs(event.clientX-x),height=Math.abs(event.clientY-y);
      if(width+height<5)return;
      box.hidden=false;
      Object.assign(box.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      const next=new Set(e.shiftKey?active:undefined);
      for(const el of cards){
        const r=el.getBoundingClientRect();
        if(r.right>left&&r.left<left+width&&r.bottom>top&&r.top<top+height)next.add(el.dataset.selectId!);
      }
      set(next);
    }
    cancelDrag.current=cancel;
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);
  }
  return {selected,set,action,open,area,toggle,start,finish};
}

export function Organizer({selection,layout,tools,pages,current,commit,onDelete}:{
  selection:ReturnType<typeof useCardSelection>;layout:Layout;tools:Entry[];pages:string[];current:string;
  commit:(patch:Partial<Layout>)=>Promise<void>;
  onDelete:(ids:Set<string>)=>Promise<void>;
}){
  const {selected,set,action,open,finish,area}=selection;
  const [name,rename]=useState('');
  const ids=tools.filter(t=>selected?.has(t.id)).map(t=>t.id);
  const keys=new Set(ids);
  const here=tools.filter(t=>(layout.assignments[t.id]||t.group)===current&&!layout.folders.some(f=>f.items.includes(t.id)));
  const allBookmarks=tools.filter(t=>t.revision==='bookmark');
  const bookmarks=allBookmarks.filter(t=>keys.has(t.id));
  const toCheck=ids.length?bookmarks:allBookmarks;
  const folders=layout.folders;
  async function apply(fields:FormData){
    if(action==='删除书签'){
      if(!bookmarks.length)throw Error('请重新选择要删除的书签');
      await onDelete(new Set(bookmarks.map(t=>t.id)));
      finish();
      return;
    }
    if(!ids.length)throw Error('请重新选择卡片');
    const value=String(fields.get('destination')||'');
    const create=action==='新建文件夹';
    const folder=create?{name:name.trim(),group:current,id:folderId(),items:[]}:folders.find(f=>f.id===value);
    if(create&&(!name.trim()||folders.length>=200))throw Error(name.trim()?'文件夹已满':'请填写文件夹名称');
    const group=action==='移动到分页'?value:folder?.group;
    if(!group||!pages.includes(group))throw Error('目标已变化，请重新选择');
    const assignments={...layout.assignments},positions={...layout.positions};
    for(const t of tools)if(keys.has(t.id)){
      if(group===t.group)delete assignments[t.id];else assignments[t.id]=group;
      delete positions[t.id];
    }
    const next=folders.map(f=>({...f,items:f.items.filter(id=>!keys.has(id))}));
    if(folder){
      if(create)next.push({...folder,items:ids});else next.find(f=>f.id===value)!.items.push(...ids);
    }
    await commit({assignments,positions,folders:next,tools:[...(create?[folder!.id]:[]),...ids,...layout.tools.filter(id=>!keys.has(id))]});
    rename('');finish();
  }
  return <>
    <div hidden ref={area} className="desk-marquee"/>
    {selected&&<div className="desk-batch" role="group" aria-label="批量整理">
      <button type="button" onClick={()=>set(new Set(ids.length?[]:here.map(t=>t.id)))}><CheckCheck size={16}/>{ids.length?'清空 '+ids.length:'全选本页'}</button>
      <button type="button" disabled={!ids.length} onClick={()=>open('移动到分页')}><Layers size={16}/>移动到分页</button>
      <button type="button" disabled={!ids.length||!folders.length} onClick={()=>open('移入文件夹')}><FolderInput size={16}/>移入文件夹</button>
      <button type="button" disabled={!ids.length} onClick={()=>{rename('');open('新建文件夹');}}><FolderPlus size={16}/>新建文件夹</button>
      <button type="button" disabled={!toCheck.length} onClick={()=>open('检查书签')}><Link2 size={16}/>检查书签</button>
      <button type="button" className="desk-batch-danger" disabled={!bookmarks.length} onClick={()=>open('删除书签')}><Trash2 size={16}/>删除{bookmarks.length?' '+bookmarks.length:''}</button>
      <button type="button" aria-label="退出多选" onClick={finish}><X size={17}/></button>
    </div>}
    {action&&<WorkbenchEditor title={action==='删除书签'?'删除 '+bookmarks.length+' 个书签？':action} subject={action==='删除书签'?'6 秒内可撤销':action==='检查书签'?undefined:'已选 '+ids.length+' 项'} done={action==='删除书签'?'已删除书签':'已整理'} browse={action==='检查书签'} danger={action==='删除书签'} confirmLabel={action==='删除书签'?'确认删除':'保存'} close={()=>open(undefined)} save={apply}>
      {action==='检查书签'?<LinkCheck entries={toCheck}/>:action==='删除书签'?<DeleteBatch entries={bookmarks}/>:action==='新建文件夹'?
        <label>文件夹名称<input maxLength={32} required value={name} onChange={e=>rename(e.target.value)}/></label>:
        <ChoiceField label="目标位置" name="destination" value={action==='移动到分页'?pages.find(p=>p!==current)??current:folders[0]?.id??''}
          options={action==='移动到分页'?pages.map(p=>[p,p]):folders.map(f=>[f.id,f.group+' · '+f.name])}/>}
    </WorkbenchEditor>}
  </>;
}

export function SelectIcon(){return <SquareDashedMousePointer size={16}/>}

function DeleteBatch({entries}:{entries:Entry[]}){
  return <ul className="desk-delete-list">
      {entries.map(t=><li key={t.id}>
        <ToolIcon src={t.icon} title={t.title} bookmarkUrl={t.url}/><span className="desk-delete-name">{t.title}
        <small>{URL.canParse(t.url)?new URL(t.url).hostname:t.url}</small></span>
      </li>)}
    </ul>;
}

function LinkCheck({entries}:{entries:Entry[]}){
  const [results,report]=useState<Record<string,string>>({});
  const [running,run]=useState(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function check(){
    const job=new AbortController();controller.current=job;run(true);report({});
    const queue=entries.slice();
    async function worker(){
      while(queue.length&&!job.signal.aborted){
        const item=queue.shift()!;
        let status='无法确认 · 手动打开';
        const url=URL.canParse(item.url)?new URL(item.url):null;
        // Never proxy private addresses, send cookies or follow redirects.
        if(url?.protocol==='https:'&&!url.username&&!url.password){
          const timeout=new AbortController();
          const stop=()=>timeout.abort();
          job.signal.addEventListener('abort',stop);
          const timer=setTimeout(stop,5000);
          try{
            const response=await fetch(url,{method:'HEAD',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'manual',signal:timeout.signal});
            if(response.ok)status='可访问';
            else if([404,410].includes(response.status))status='疑似失效 · '+response.status;
            else if(response.type==='opaqueredirect')status='有跳转 · 手动确认';
          }catch{/* Blocked and offline responses cannot prove a broken bookmark. */}
          finally{clearTimeout(timer);job.signal.removeEventListener('abort',stop);}
        }else status='仅手动检查';
        if(!job.signal.aborted)report(old=>({...old,[item.id]:status}));
      }
    }
    await Promise.all([worker(),worker(),worker()]);run(false);
  }
  return <div className="desk-link-check">
    <p>仅检查个人书签。开始后浏览器会向所列 HTTPS 网址发送无凭据的 HEAD 请求。受访问限制的结果需手动确认，不会自动删除。</p>
    <button className="btn btn-primary" type="button" onClick={()=>running?controller.current?.abort():void check()}>{running?'停止检查':'开始检查'}</button>
    <small role="status">{Object.keys(results).length} / {entries.length}</small>
    {entries.map(t=><a key={t.id} href={t.url} target="_blank" rel="noopener noreferrer"><span>{t.title}<small>{URL.canParse(t.url)?new URL(t.url).hostname:''}</small></span><small>{results[t.id]||'未检查'}</small></a>)}
  </div>;
}
