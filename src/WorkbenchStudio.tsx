import {advance} from '../server/task-cycle.mjs';
import {mobilePageQuery} from './bodyScrollLock';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import Calendar from './WorkbenchCalendar';
import DeviceStatus,{type DevicePanel} from './WorkbenchDeviceStatus';
import {Ellipsis,Trash2,StickyNote,CalendarDays,CloudSun,Server,Monitor,Heart,ListChecks,Bell} from 'lucide-react';
import {useAccount} from './WorkspaceProvider';
import WorkbenchEditor,{showWorkbenchMenu,useWorkbenchMenu,useWorkbenchLongPress} from './WorkbenchEditor';
import {showSiteToast} from './SiteToast';
import Tasks from './WorkbenchTasks';
import {laneOf,deskId,saveSettings,settingsPath,type DeskData,type DeskTask,type WidgetPosition,type Widget} from './workbenchPreferences';
import {ToolIcon,type WorkbenchTool as Tool} from './WorkbenchToolActions';
import type {WorkbenchView} from './workbenchView';

type Check={id:string;reason?:string;state:'reachable'|'unknown'|'error';ms:number;at:number};
type Health={checks:Check[];home?:{name:string;path:string}[];volume:{total:number;free:number}};

export function useStudio(view:WorkbenchView,manager:boolean){
  const [health,update]=useState<Health>();
  const [desk,setDesk]=useState<DeskData>(view.catalog?.preferences?.desk??{});
  const live=useRef(desk);
  const player={audio:null as ReactNode,controls:null as ReactNode};
  useEffect(()=>{
    if(!manager)return;
    const controller=new AbortController();
    async function poll(){
      if(document.hidden)return;
      try{
        const r=await fetch(settingsPath+'/status',{cache:'no-store',signal:controller.signal});
        if(!r.ok)throw Error();
        const value=await r.json();
        if(!controller.signal.aborted)update(value);
      }catch{if(!controller.signal.aborted)update(undefined);}
    }
    void poll();
    const timer=setInterval(poll,30000);
    document.addEventListener('visibilitychange',poll);
    return ()=>{clearInterval(timer);controller.abort();document.removeEventListener('visibilitychange',poll);};
  },[manager]);
  const [sync,setSync]=useState<'ready'|'saving'|'offline'>('ready');
  const revision=useRef(0);
  const saving=useRef(0);
  const lastRefresh=useRef(0);
  const refreshTasks=useCallback(async(minAge=500)=>{
    if(!view.catalog?.taskService||document.hidden||saving.current)return;
    if(Date.now()-lastRefresh.current<minAge)return;
    lastRefresh.current=Date.now();
    const observed=revision.current;
    try{
      const data=await saveSettings(view,{},undefined,{refresh:true});
      if(observed!==revision.current||!view.catalog)return;
      if(JSON.stringify(data.desk?.tasks??[])!==JSON.stringify(live.current.tasks??[])){
        live.current={...live.current,tasks:data.desk?.tasks??[]};
        setDesk(live.current);
      }
      setSync('ready');
    }catch{if(observed===revision.current)setSync('offline');}
  },[view]);
  async function saveTasks(tasks:DeskTask[],changed:string){
    const previous=live.current.tasks??[];
    if(previous.some(t=>t.id===changed&&!t.done))tasks=tasks.map(t=>t.id===changed?advance(t):t);
    const sequence=++revision.current;
    saving.current++;
    live.current={...live.current,tasks};setDesk(live.current);
    setSync('saving');
    try{
      const data=await (view.catalog?.taskService
        ?saveSettings(view,{},undefined,{previous,tasks,changed})
        :saveSettings(view,{desk:live.current}));
      if(sequence===revision.current){
        live.current={...live.current,tasks:data.desk?.tasks??tasks};setDesk(live.current);
        setSync('ready');
      }
      return true;
    }catch(reason){
      if(sequence===revision.current){
        live.current={...live.current,tasks:view.catalog?.preferences?.desk?.tasks??previous};
        setDesk(live.current);setSync('offline');
        showSiteToast({type:'error',text:(reason as Error).message||'待办未同步，请重试。'});
      }
      return false;
    }finally{saving.current--;}
  }
  async function postponeTasks(ids:string[],today:string,at?:number){
    const target=new Set(ids);
    const eligibleNow=(t:DeskTask)=>target.has(t.id)&&!t.done&&!t.recurrence&&
      (t.remindAt?t.remindAt<=Date.now():!!t.date&&t.date<today);
    if(!target.size)return 0;
    const apply=(list:DeskTask[],match:(t:DeskTask)=>boolean)=>list.map(t=>{
      if(!match(t))return t;
      if(t.remindAt&&at)return {...t,date:undefined,remindAt:at,snoozeAt:undefined,reminderOffsets:undefined};
      const {remindAt:_,reminderOffsets:_offsets,snoozeAt:_snooze,...rest}=t;
      return {...rest,date:today};
    });
    if(view.catalog?.taskService){
      let count=0;
      for(const id of ids){
        const current=live.current.tasks??[];
        const item=current.find(t=>t.id===id&&eligibleNow(t));
        if(!item)continue;
        const ok=await saveTasks(apply(current,t=>t.id===id),id);
        if(!ok)break;
        count++;
      }
      return count;
    }
    const current=live.current.tasks??[];
    const eligible=current.filter(eligibleNow);
    if(!eligible.length)return 0;
    const ok=await saveTasks(apply(current,eligibleNow),eligible[0].id);
    return ok?eligible.length:0;
  }
  function change(patch:DeskData){
    const next={...live.current,...patch};
    live.current=next;setDesk(next);
    void saveSettings(view,{desk:view.catalog?.taskService?patch:next}).catch(()=>{
      if(live.current===next){live.current=view.catalog?.preferences?.desk??{};setDesk(live.current);}
      showSiteToast({type:'error',text:'个人设置未同步，请重试。'});
    });
  }
  const used=(id:string)=>change({used:{...live.current.used,[id]:Date.now()}});
  useEffect(()=>{
    const pushed=(event:MessageEvent)=>{if(event.data?.type==='desk-task-changed')void refreshTasks();};
    const onWake=()=>{void refreshTasks();};
    navigator.serviceWorker?.addEventListener('message',pushed);
    window.addEventListener('focus',onWake);
    window.addEventListener('desk-task-changed',onWake);
    return ()=>{navigator.serviceWorker?.removeEventListener('message',pushed);window.removeEventListener('focus',onWake);window.removeEventListener('desk-task-changed',onWake);};
  },[refreshTasks]);
  const [selected,inspect]=useState<string>();
  const [agenda,setAgenda]=useState(()=>new URLSearchParams(location.search).has('calendar'));
  return {agenda,setAgenda,view,manager,desk,change,used,health,player,saveTasks,postponeTasks,refreshTasks,sync,selected,inspect,
    native:!!view.catalog?.openTodoApp,connected:!!view.catalog?.taskService};
}
type Studio=ReturnType<typeof useStudio>;
const checkTitle=(c:Check)=>({reachable:'入口可达',unknown:'暂时无法确认',error:'入口不可达'}[c.state])+(c.reason?' · '+c.reason:'')+
  ' · '+c.ms+' ms · '+new Date(c.at).toLocaleTimeString();
export function Status({check,fallback}:{check?:Check;fallback?:string}){
  const title=check?checkTitle(check):fallback;
  return title?<span role="img" aria-label={title} title={title} className="desk-status" data-state={check?.state??'unknown'}/>:null;
}
function Messages(){
  const {summary}=useAccount().workbenchMessages;
  return <button type="button" className="desk-inbox" onClick={()=>document.querySelector<HTMLButtonElement>('.workbench-message-entry button,button.workbench-message-entry')?.click()}>
    <b>{summary?.unreadCount??0}</b> 条未读<span>{summary?.latest?.title||'打开消息'}</span></button>;
}
function Weather({studio:{desk:{city},change},active}:{studio:Studio;active:boolean}){
  const [weather,report]=useState('');
  const last=useRef({city:'',at:0});
  useEffect(()=>{
    if(!active||!city)return;
    const ctrl=new AbortController();
    const get=(url:string)=>fetch(url,{signal:ctrl.signal,referrerPolicy:'no-referrer',credentials:'omit'}).then(r=>r.json());
    async function load(){
      const place=(await get('https://geocoding-api.open-meteo.com/v1/search?count=1&language=zh&name='+encodeURIComponent(city!))).results?.[0];
      if(!place){report('未找到城市');return;}
      const current=(await get('https://api.open-meteo.com/v1/forecast?latitude='+place.latitude+'&longitude='+place.longitude+'&current=temperature_2m,relative_humidity_2m')).current;
      if(ctrl.signal.aborted)return;
      last.current={city:city!,at:Date.now()};
      report(place.name+'  '+current.temperature_2m+'°C · 湿度 '+current.relative_humidity_2m+'%');
    }
    const run=()=>{if(!document.hidden)void load().catch(()=>{if(!ctrl.signal.aborted)report('天气暂不可用');});};
    if(last.current.city!==city){
      last.current={city,at:0};
      report('正在查询…');
    }
    if(Date.now()-last.current.at>=1800000)queueMicrotask(()=>{if(!ctrl.signal.aborted)run();});
    const timer=setInterval(run,1800000);
    return ()=>{ctrl.abort();clearInterval(timer);};
  },[active,city]);
  return <>{city&&<b>{weather}</b>}
    <form onSubmit={e=>{e.preventDefault();change({city:String(new FormData(e.currentTarget).get('city')).trim()});}}>
      <input name="city" aria-label="天气城市" defaultValue={city} maxLength={32} placeholder="城市名称"/><button>查询</button>
    </form><small>向 <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> 查询城市天气，清空后停止</small></>;
}
type Result={id:string;title:string;attachments:{name:string;url:string}[]};
function useResults(q:string,files=false){
  const [rows,set]=useState<Result[]>([]);
  useEffect(()=>{
    const abort=new AbortController();
    set([]);
    if(!files&&!q)return;
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch('/api/workbench/messages?'+new URLSearchParams({q,files:files?'1':'0'}),{cache:'no-store',signal:abort.signal});
        if(!res.ok)return;
        const {messages}=await res.json();
        if(!abort.signal.aborted)set(messages);
      }catch{/* The regular inbox remains available. */}
    },200);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[q,files]);
  return rows;
}
type AskDesk=(query:string)=>void;
function Note({studio}:{studio:Studio}){
  const [text,set]=useState(studio.desk.note??'');
  const pending=useRef(false);
  useEffect(()=>{if(!pending.current)set(studio.desk.note??'');},[studio.desk.note]);
  const save=()=>{if(pending.current){pending.current=false;studio.change({note:text});}};
  useEffect(()=>{const timer=setTimeout(save,600);return ()=>clearTimeout(timer);},[text]);
  return <><textarea value={text} aria-label="工作台便签" placeholder="随手记点什么…" maxLength={4000} onBlur={save} onChange={e=>{pending.current=true;set(e.target.value);}}/>
    <button type="button" disabled={!text.trim()||text.trim().length>160} onClick={async()=>{
      const id=deskId();
      if(await studio.saveTasks([{id,text:text.trim(),done:false},...studio.desk.tasks??[]],id))showSiteToast({type:'success',text:'已添加到待办，便签已保留。'});
    }}>转为待办</button></>;
}
export const widgetIcons={天气:CloudSun,日历:CalendarDays,待办:ListChecks,服务:Server,设备状态:Monitor,消息:Bell,收藏:Heart,便签:StickyNote};
type WidgetCardProps={
 capacity:number; position?:WidgetPosition;
 id:string;kind:Widget;size:string;resize:(size:string)=>void;remove:()=>void;
 dragging:boolean;insert?:'before'|'after';children:ReactNode;
};

export function useCardSize(label:string,size:string,capacity:number,save:(s:string)=>void,position?:WidgetPosition,open?:(button:HTMLButtonElement)=>void){
  const [columns,rows]=size.split('x').map(Number);
  const width=Math.min(columns,capacity||columns);
  const drag=useRef<{id:number;x:number;y:number;dx:number;dy:number;value:string;handle:HTMLButtonElement}|null>(null);
  const [draft,preview]=useState<string>();
  const moved=useRef(false);
  function cancel(){
    if(!drag.current)return;
    const {handle,id}=drag.current;
    drag.current=null;
    if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
    moved.current=true;preview(undefined);
  }
  useEffect(()=>{
    function escape(e:KeyboardEvent){if(e.key==='Escape')cancel();}
    window.addEventListener('keydown',escape);
    window.addEventListener('blur',cancel);
    return ()=>{window.removeEventListener('keydown',escape);window.removeEventListener('blur',cancel);};
  },[]);
  function resolve(x:number,y:number){
    const w=x?Math.max(1,Math.min(capacity||1,width+x)):columns;
    return w+'x'+Math.max(1,Math.min(2000,rows+y));
  }
  const display=draft??size;
  const [w,h]=display.split('x').map(Number);
  const span=Math.min(capacity||1,w);
  const placement={gridColumn:(position?Math.min(position.column,position.columns-span+1)+' / ':'')+'span '+span,
    gridRow:(position?position.row+' / ':'')+'span '+h};
  const grip=<button type="button" className="desk-height" aria-label={'调整'+label+'大小'}
    title="拖动调整宽度和高度，或使用方向键" onPointerDown={e=>{
      e.stopPropagation();
      if(!e.isPrimary||e.button!==0||e.pointerType==='touch'||matchMedia(mobilePageQuery).matches)return;
      const css=getComputedStyle(e.currentTarget.closest('.workbench-grid')!);
      const dx=parseFloat(css.gridTemplateColumns)+parseFloat(css.columnGap),dy=parseFloat(css.gridAutoRows)+parseFloat(css.rowGap);
      if(!dx||!dy)return;
      moved.current=false;
      drag.current={id:e.pointerId,x:e.clientX,y:e.clientY+scrollY,dx,dy,value:size,handle:e.currentTarget};
      e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{
      const d=drag.current;
      if(!d||d.id!==e.pointerId)return;
      if(!moved.current&&Math.hypot(e.clientX-d.x,e.clientY+scrollY-d.y)<5)return;
      moved.current=true;
      if(e.clientY>innerHeight-35||e.clientY<50)window.scrollBy({top:e.clientY<50?-14:14,behavior:'instant'});
      d.value=resolve(Math.round((e.clientX-d.x)/d.dx),Math.round((e.clientY+scrollY-d.y)/d.dy));
      preview(d.value);
    }} onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerUp={e=>{
      const d=drag.current;
      if(!d||d.id!==e.pointerId)return;
      drag.current=null;preview(undefined);
      if(d.value!==size)save(d.value);
    }} onKeyDown={e=>{
      if(!e.key.startsWith('Arrow'))return;
      e.preventDefault();e.stopPropagation();
      const value=resolve(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp'));
      if(size!==value)save(value);
    }} onClick={e=>{e.stopPropagation();if(!e.detail||!moved.current)open?.(e.currentTarget);}}>
    {draft&&<span>{span} 列 × {h} 行</span>}
  </button>;
  return {placement,display,grip};
}

export function WidgetCard({id,kind,size,capacity,position,resize,remove,dragging,insert,children}:WidgetCardProps){
  const [columns,rows]=size.split('x').map(Number);
  const {menu,trigger,panel}=useWorkbenchMenu();
  const press=useWorkbenchLongPress((x,y)=>{if(menu.current)showWorkbenchMenu(menu.current,x,y);},
    target=>target instanceof Element&&!!target.closest('[data-widget-grip]'));
  const {placement,display,grip}=useCardSize(kind,size,capacity,resize,position,open);
  const choose=(x:number,y:number)=>{
    menu.current?.hidePopover();
    const value=x+'x'+y;
    if(size!==value)resize(value);
  };
  function open(button:HTMLButtonElement){
    const rect=button.getBoundingClientRect();
    const panel=menu.current!;
    if(panel.matches(':popover-open')){panel.hidePopover();return;}
    showWorkbenchMenu(panel,rect.right,rect.bottom+5);
    panel.style.left=Math.max(8,rect.right-panel.offsetWidth)+'px';
    if(rect.bottom+5+panel.offsetHeight>innerHeight-8)panel.style.top=Math.max(8,rect.top-panel.offsetHeight-5)+'px';
  }
  return <div className="workbench-tool-shell" style={placement} data-size={display} data-resizing={display!==size?display.replace('x',' × '):undefined}>
    <div className="workbench-card desk-widget site-card site-card-neutral" data-workbench-tool={id}
      {...press.pointerEvents} data-widget={kind} data-drag-source={dragging||undefined} data-insert={insert} tabIndex={0}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
      onContextMenu={e=>{
        if(e.defaultPrevented||(e.target as Element).closest('input,textarea,dialog,[popover]'))return;
        e.preventDefault();if(!press.claimContext())showWorkbenchMenu(menu.current!,e.clientX,e.clientY);
      }}>
      {children}
      {kind!=='待办'&&<button type="button" className="desk-widget-options" {...trigger} aria-label={kind+'组件设置'} title="调整尺寸或移除组件"
        onPointerDown={e=>e.stopPropagation()} onClick={e=>open(e.currentTarget)}><Ellipsis size={17}/></button>}
      {grip}
    </div>
    <div {...panel} popover="manual" className="workbench-tool-menu desk-widget-settings" role="group" aria-label={kind+'组件尺寸'}>
      <div className="desk-sizes"><b>宽度</b>{[1,2].map(n=>
        <button type="button" key={n} aria-pressed={columns===n} onClick={()=>choose(n,rows)}>{n} 列</button>)}</div>
      <div className="desk-sizes"><b>高度</b>{[1,2,3,4].map(n=>
        <button type="button" key={n} aria-pressed={rows===n}
          onClick={()=>choose(columns,n)}>{n} 行</button>)}</div>
      <hr/>
      <button type="button" className="workbench-menu-danger" onClick={remove}><Trash2 size={16}/>移除组件</button>
    </div>
  </div>;
}

export function WidgetBody({kind,studio,tools,pins,id,drafts,active}:{ask?:AskDesk;id:string;drafts:Map<string,string>;active:boolean;kind:Widget;studio:Studio;tools:Tool[];pins:string[]}){
  const list=tools.filter(t=>pins.includes(t.id));
  const {checks=[],volume}=studio.health??{};
  const [details,setDetails]=useState<DevicePanel>(null);
  const Icon=widgetIcons[kind];
  const body:Record<Widget,()=>ReactNode>={
    消息:()=><Messages/>,日历:()=><Calendar studio={studio} active={active}/>,
    便签:()=><Note studio={studio}/>,
    待办:()=><Tasks view={studio.view} calendar={()=>studio.setAgenda(true)} id={id} drafts={drafts} visible={active} native={studio.native} tasks={studio.desk.tasks??[]} save={studio.saveTasks} postpone={studio.postponeTasks} refresh={studio.refreshTasks} sync={studio.sync} connected={studio.connected}/>,
    天气:()=><Weather studio={studio} active={active}/>,
    设备状态:()=>studio.manager?<DeviceStatus details={details} setDetails={setDetails} active={active} tools={tools}/>:<span>仅管理员可查看设备状态</span>,
    服务:()=>volume?<><span>数据卷可用 · {Math.round(volume.free/1073741824)} GB</span>
      <label><input type="checkbox" checked={!!studio.desk.alerts} onChange={e=>studio.change({alerts:e.target.checked})}/>服务异常提醒</label>
      <progress value={volume.total-volume.free} max={volume.total}/>
      {checks.map(c=><span key={c.id} title={checkTitle(c)}><Status check={c}/>{tools.find(t=>t.id===c.id)?.title??c.id} · {c.state==='reachable'?c.ms+' ms':c.reason||'入口不可达'}</span>)}</>:<span>暂未取得服务数据</span>,
    收藏:()=>list.length?list.map(t=><a key={t.id} href={t.url} onClick={()=>studio.used(t.id)} target="_blank" rel="noreferrer">{t.title} ↗</a>):<span>右键工具卡片加入收藏</span>,
  };
  return <><strong data-widget-grip title="拖动标题移动组件"><Icon size={kind==='待办'?18:15}/>{kind}
      {kind==='设备状态'&&studio.manager&&<button type="button" className="desk-device-details" aria-haspopup="dialog" onPointerDown={e=>e.stopPropagation()} onClick={()=>setDetails('logs')}>详情</button>}
    </strong>
    <div className="desk-widget-body" onPointerDown={e=>{
      const target=e.target as Element;
      // Let touch gestures bubble to page-level horizontal swipe (useDeskPages);
      // desktop drag/long-press already ignore touch and widget bodies.
      if(e.pointerType==='touch'){
        if(target.closest('dialog,[popover],input,textarea,select,[contenteditable=true],[role=slider]'))e.stopPropagation();
        return;
      }
      if(target.closest('button,a,input,label,textarea,select,form,dialog,[popover],[contenteditable],[draggable=true]'))e.stopPropagation();
    }} onClick={e=>e.stopPropagation()}>{body[kind]()}</div></>;
}

const normalize=(q:string)=>q.toLowerCase().replace(/[\s·，。？?、_-]/g,'');
const media=/影视|电影|视频|影音|剧集|音乐|播放|歌单|music|emby|plex|jellyfin|moviepilot|symedia/i;
function intent(q:string){
  return normalize(q).replace(/^(请|帮我|想|请帮我|把|打开|查找|找|启动|一下|之前部署|查询|看看|我的|切换到|切换|的)+/g,'')
    .replace(/(现在|目前|的|相关|正常吗|在线吗|状态|是否|服务器|服务|工具|应用|运行|怎么样|整理到一个文件夹)/g,'');
}
function match(text:string,key:string){
  if(!key)return true;
  let at=0;
  for(const c of key){at=text.indexOf(c,at)+1;if(!at)return false;}
  return true;
}
export function useToolMatches(q:string,tools:Tool[],aliases:Record<string,string>,commands?:DeskData){
  const used=commands?.used;
  const [phonetic,index]=useState<Record<string,string>>({});
  const titles=q.trim()?JSON.stringify(tools.map(t=>[t.id,t.title,aliases[t.id]])):'';
  useEffect(()=>{
    if(!titles)return;
    let live=true;
    void import('pinyin-pro').then(({pinyin})=>{
      if(!live)return;
      index(Object.fromEntries((JSON.parse(titles) as string[][]).map(([id,title,alias])=>{
        const words=pinyin(title+' '+(alias||''),{toneType:'none',type:'array'});
        return [id,normalize(words.join('')+' '+words.map(w=>w[0]).join(''))];
      })));
    }).catch(()=>{});
    return ()=>{live=false;};
  },[titles]);
  const key=normalize(q),terms=intent(q),check=/状态|正常|在线|怎么样/.test(q);
  const unused=/没用|没使用|未使用|不常用/.test(q);
  const group=/整理|归类|文件夹/.test(q)&&/影视|影音|音乐/.test(q);
  const candidates=tools.filter(t=>{
    if(!commands&&!key)return false;
    if(commands&&unused)return !used?.[t.id]||Date.now()-used[t.id]>30*86400000;
    if(commands&&group)return media.test(t.title+' '+t.description);
    const device=t.device||'';
    const field=normalize(device+t.title+' '+(aliases[t.id]||'')+t.group+t.description);
    return !key||field.includes(key)||match(phonetic[t.id]||'',key)||match(normalize(t.title),key)||
      (!!terms&&(match(field,terms)||terms==='音乐'&&media.test(t.title)))||
      commands&&check&&!terms&&!!t.device;
  });
  return {key,terms,check,unused,group,candidates};
}
export function Highlight({text,term}:{text:string;term:string}){
  const at=term?text.toLowerCase().indexOf(term.toLowerCase()):-1;
  return at<0?<span>{text}</span>:<span>{text.slice(0,at)}<mark>{text.slice(at,at+term.length)}</mark>{text.slice(at+term.length)}</span>;
}

export function DeskLauncher({create,initial,studio,tools,aliases,current,names,close,choose,organize,openTool}:{
  create:(text:string)=>void;initial:string;studio:Studio;tools:Tool[];aliases:Record<string,string>;current:string;names:string[];close:()=>void;
  choose:(name:string)=>void;organize:(ids:string[],name:string)=>void;openTool:(t:Tool)=>void;
}){
  const [q,type]=useState(initial),[cursor,move]=useState(0),[confirm,request]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{input.current?.focus();},[]);
  const scope=q.trim().match(/^(?:查找|搜索|查看)?(待办|消息|文件|附件)[：: ]*/);
  const localQuery=q.trim().slice(scope?.[0].length??0);
  const {key,check,unused,group,candidates}=useToolMatches(scope?'':q,tools,aliases,studio.desk);
  const tasks=scope?.[1]==='待办';
  const files=scope?.[1]==='文件'||scope?.[1]==='附件';
  const results=useResults(tasks||check||group||unused?'':localQuery,files);
  const inbox=scope?.[1]==='消息'&&!localQuery;
  const needle=normalize(localQuery);
  const rows:{section:string;label:string;note:string;tool?:Tool;run:()=>void}[]=[];
  function filterBy(name:string){
    type((name?name+' ':'')+localQuery);
    move(0);request(false);input.current?.focus();
  }
  if(inbox)rows.push({section:'消息',label:'查看工作台消息',note:'消息',run:()=>{close();document.querySelector<HTMLButtonElement>('button.workbench-message-entry')?.click();}});
  if((scope||key)&&!group&&!check&&!unused){
    for(const t of studio.desk.tasks??[])if((!scope||tasks)&&normalize(t.text).includes(needle))
      rows.push({section:'待办',label:t.text,note:!t.done&&t.remindAt?new Date(t.remindAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):laneOf(t),run:()=>{close();studio.inspect(t.id);}});
    for(const r of results){
      for(const a of r.attachments)if(scope?.[1]!=='消息'&&normalize(a.name).includes(needle))rows.push({section:'文件',label:a.name,note:a.name.match(/\.([a-z0-9]{1,6})$/i)?.[1].toUpperCase()||'文件',run:()=>{window.open(a.url,'_blank','noopener,noreferrer');close();}});
      if(!files)rows.push({section:'消息',label:r.title,note:'消息',run:()=>{location.assign('/?messages=1&message='+encodeURIComponent(r.id));}});
    }
  }
  if(group&&candidates.length)rows.push({section:'整理',label:confirm?'确认整理到「影音」':'预览整理到「影音」',note:'共 '+candidates.length+' 项 · '+current,
    run:()=>{if(!confirm){request(true);return;}organize(candidates.map(t=>t.id),'影音');close();}});
  if(!group&&!check&&!unused){
    for(const name of names)if(key&&normalize(name).includes(key))rows.push({section:'分页',label:name,note:'分类',run:()=>{choose(name);close();}});
  }
  if(!scope)for(const t of candidates){
    const record=studio.health?.checks.find(c=>c.id===t.id);
    const last=studio.desk.used?.[t.id];
    const note=check?(record?checkTitle(record):'没有可用检测记录'):unused?(last?'上次打开 '+new Date(last).toLocaleDateString():'暂无打开记录'):
      [t.device,t.group].filter(Boolean).join(' · ');
    rows.push({section:'工具',label:t.title,note,tool:t,run:()=>{if(!group){openTool(t);close();}}});
  }
  const sections=[...new Set(rows.map(r=>r.section))];
  rows.sort((a,b)=>sections.indexOf(a.section)-sections.indexOf(b.section));
  const count=group?rows.filter(row=>!row.tool).length:rows.length;
  const selected=Math.min(cursor,Math.max(0,count-1));
  useEffect(()=>{document.getElementById('desk-option-'+selected)?.scrollIntoView({block:'nearest'});},[selected]);
  return <WorkbenchEditor browse title="快速启动" close={close} done="" save={async()=>{}}>
    <div className="desk-launch" onKeyDown={e=>{
      if(e.nativeEvent.isComposing||e.target!==input.current)return;
      if(e.key==='Enter'){e.preventDefault();rows[selected]?.run();}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();move((selected+(e.key==='ArrowDown'?1:-1)+count)%Math.max(count,1));}
    }}>
      <input ref={input} placeholder="搜索书签、待办、分类或消息" aria-label="工作台搜索" autoComplete="off"
        role="combobox" aria-expanded="true" aria-controls="desk-options" aria-activedescendant={rows.length?'desk-option-'+selected:undefined}
        value={q} onChange={e=>{type(e.target.value);move(0);request(false);}}/>
      <div className="desk-scope" aria-label="搜索范围">
        {['','待办','文件','消息'].map(name=><button type="button" key={name} aria-pressed={(scope?.[1]||'')===name} onClick={()=>filterBy(name)}>{name||'全部'}</button>)}
      </div>
      {!q&&<div className="desk-folder-controls">{['GitHub','服务状态','最近没使用工具','待办'].map(hint=>
        <button key={hint} type="button" onClick={()=>{type(hint);move(0);input.current?.focus();}}>{hint}</button>)}</div>}
      {confirm&&<small>移入本页新文件夹，仅影响你的布局，可撤销。</small>}
      <div id="desk-options" role="listbox">{rows.map(({label,note,tool,run,section},i)=>
        <div key={section+i} role="presentation">
          {(i===0||section!==rows[i-1].section)&&<strong className="desk-result-heading">{section}</strong>}
        <button id={'desk-option-'+i} key={i} type="button" role="option" aria-selected={selected===i}
          onClick={run} disabled={group&&!!tool}>
          {tool&&<span className="workbench-drag-icon"><ToolIcon src={tool.icon} title={tool.title} bookmarkUrl={tool.revision==='bookmark'?tool.url:undefined}/></span>}
          <Highlight text={label} term={localQuery}/>{note&&note!==section&&<small>{note}</small>}
        </button></div>)}
        {!rows.length&&<p role="status">{!localQuery&&tasks?'还没有待办':'没有匹配的结果'}<br/><small>换个关键词，或切换搜索范围</small></p>}
      </div>
      {localQuery&&!group&&!unused&&!check&&<div className="desk-scope desk-launch-actions">
        {(!scope||tasks)&&localQuery.length<=160&&<button type="button" onClick={()=>create(localQuery)}>＋ 新建待办</button>}

        {scope&&<button type="button" onClick={()=>filterBy('')}>搜索全部</button>}
      </div>}
      <small className="desk-launch-keys"><kbd>↑</kbd><kbd>↓</kbd>选择<kbd>Enter</kbd>{group?confirm?'确认整理':'预览':rows[selected]?.section==='分页'?'切换':rows[selected]?.section==='待办'?'编辑':'打开'}<kbd>Esc</kbd>关闭</small>
    </div>
  </WorkbenchEditor>;
}
