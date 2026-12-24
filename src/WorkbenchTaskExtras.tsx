import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,CalendarClock,Check,Clock3,Copy,Ellipsis,Star,Mic,Pause,Play,PenLine,Trash2,Undo2,X} from 'lucide-react';
import WorkbenchEditor,{showWorkbenchMenu,useWorkbenchMenu} from './WorkbenchEditor';
import {settingsPath,todoRoot,type DeskTask} from './workbenchPreferences';
import {showSiteToast} from './SiteToast';

export const tomorrowAtNine=()=>{
  const date=new Date();
  date.setDate(date.getDate()+1);date.setHours(9,0,0,0);
  return +date;
};
export const repeatChoices:[string,string][]=[['','不重复'],['every day','每天'],['every weekday','工作日'],['every week','每周'],['every 2 weeks','每两周'],['every month','每月'],['every quarter','每季度'],['every 6 months','每半年'],['every year','每年'],['custom','自定义']];
export const dayOf=(task:DeskTask)=>task.remindAt?dayKey(new Date(task.remindAt)):task.date;
export const dayKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function TaskHistory({close,native}:{close:()=>void;native?:boolean}){
  const [q,query]=useState(''),[offset,page]=useState(0);
  const [data,show]=useState<{total:number;items:(DeskTask&{completedAt:number})[]}>();
  const [error,fail]=useState(false);
  useEffect(()=>{
    const ctrl=new AbortController();
    show(undefined);fail(false);
    const timer=setTimeout(async()=>{
      try{
        const r=await fetch(settingsPath+'/task-history?'+new URLSearchParams({q,offset:String(offset)}),{signal:ctrl.signal,cache:'no-store'});
        if(!r.ok)throw Error();
        const value=await r.json();
        if(!ctrl.signal.aborted)show(value);
      }catch{if(!ctrl.signal.aborted)fail(true);}
    },180);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[q,offset]);
  function markdown(){
    if(!data?.items.length)return;
    const content=data.items.map(t=>'- [x] '+t.text.replace(/[\r\n]+/g,' ')+' ✅ '+dayKey(new Date(t.completedAt))).join('\n');
    const link=document.createElement('a');
    link.download='工作台完成记录-'+dayKey(new Date())+'-'+(1+offset/30)+'.md';
    link.href=URL.createObjectURL(new Blob([content+'\n'],{type:'text/markdown;charset=utf-8'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  return <WorkbenchEditor browse title="完成记录" close={close} done="" save={async()=>{}}>
    <section className="desk-log">
      <input type="search" aria-label="搜索完成记录" placeholder="搜索已完成的任务" value={q} onChange={e=>{query(e.target.value);page(0);}}/>
      <div>{data?data.items.map(t=><p key={t.id}><Check size={14}/>{t.text}<time>{new Date(t.completedAt).toLocaleDateString()}</time></p>):error?'暂时无法同步':'正在读取…'}
      {data?.total===0&&'暂无匹配记录'}</div>
      <footer><button type="button" disabled={!offset} onClick={()=>page(offset-30)}>上一页</button>
        <span>{data?.total??'—'} 条</span><button type="button" disabled={!data||offset+30>=data.total} onClick={()=>page(offset+30)}>下一页</button></footer>
      <button type="button" disabled={!data?.items.length} onClick={markdown}>导出本页 Markdown · 可用于 Obsidian</button>
      {native&&<nav>{[['notes','笔记'],['focus','专注'],['habits','习惯'],['month','月历'],['stats','统计'],['review','周回顾']].map(([path,title])=>
        <a key={path} target="_blank" rel="noreferrer" href={todoRoot+path}>{title}<ArrowUpRight size={13}/></a>)}</nav>}
    </section>
  </WorkbenchEditor>;
}

type Voice={
  lang:string;interimResults:boolean;continuous?:boolean;start:()=>void;stop:()=>void;abort:()=>void;
  onstart:()=>void;onspeechstart:()=>void;onspeechend:()=>void;
  onresult:(e:{results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void;
  onend:()=>void;onerror:(event:{error:string})=>void;
};
export function VoiceCapture({receive,maxLength=160,label='语音输入待办',buttonText}:{receive:(text:string)=>void;maxLength?:number;label?:string;buttonText?:string}){
  const voice=useRef<Voice|null>(null);
  const transcript=useRef('');
  const [phase,setPhase]=useState<'准备中'|'请说话'|'正在听'|'识别中'>();
  const [preview,show]=useState('');
  const [seconds,time]=useState(0);
  const listening=phase==='请说话'||phase==='正在听';
  useEffect(()=>{
    if(!listening)return;
    const started=Date.now();
    const timer=setInterval(()=>time(Math.floor((Date.now()-started)/1000)),500);
    return ()=>clearInterval(timer);
  },[listening]);
  function abort(){
    const session=voice.current;
    voice.current=null;
    transcript.current='';
    session?.abort();
  }
  function cancel(){abort();setPhase(undefined);}
  useEffect(()=>abort,[]);
  useEffect(()=>{
    if(!phase)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[phase]);
  function listen(){
    const api=window as Window&{SpeechRecognition?:new()=>Voice;webkitSpeechRecognition?:new()=>Voice};
    const Recognition=api.SpeechRecognition??api.webkitSpeechRecognition;
    const hint=(error?:string)=>showSiteToast({type:'info',text:error==='not-allowed'?'请允许浏览器使用麦克风。':
      error==='no-speech'?'没有听清，请再试一次。':'语音输入不可用，可用系统键盘听写。'});
    if(!Recognition||!window.isSecureContext)return hint();
    try{
      const session=voice.current=new Recognition();
      const current=()=>voice.current===session;
      session.lang='zh-CN';
      session.interimResults=true;
      if(maxLength>160)session.continuous=true;
      transcript.current='';
      show('');time(0);setPhase('准备中');
      session.onstart=()=>{if(current())setPhase('请说话');};
      session.onspeechstart=()=>{if(current())setPhase('正在听');};
      session.onspeechend=()=>{if(current()&&maxLength<=160)setPhase('识别中');};
      session.onresult=e=>{
        if(!current())return;
        const results=Array.from(e.results);
        const text=results.map(r=>r[0].transcript).join('').trim().slice(0,maxLength);
        transcript.current=text;
        show(text);
        if(maxLength<=160&&text&&results.every(r=>r.isFinal)){
          voice.current=null;transcript.current='';setPhase(undefined);receive(text);
        }
      };
      session.onerror=e=>{if(current()){voice.current=null;transcript.current='';setPhase(undefined);hint(e.error);}};
      session.onend=()=>{
        if(!current())return;
        const spoken=transcript.current;
        voice.current=null;transcript.current='';setPhase(undefined);
        if(spoken)receive(spoken);
        else hint('no-speech');
      };
      session.start();
    }catch{cancel();hint();}
  }
  if(!phase)return <button type="button" className={buttonText?'desk-voice-pill':undefined} onClick={listen} title="语音识别输入" aria-label={label}><Mic size={15}/>{buttonText&&<span>{buttonText}</span>}</button>;
  return <span className="desk-dictation" data-speaking={phase==='正在听'}>
    <button type="button" aria-label="取消语音输入" onClick={cancel}><X size={16}/></button>
    <span aria-hidden="true">{[6,12,18,10,16,8,13].map((height,i)=><i key={i} style={{height,animationDelay:-i*.11+'s'}}/>)}</span>
    <time>{[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}</time>
    <span role="status">{preview||phase}</span>
    <button type="button" aria-label="结束语音输入" disabled={!listening} onClick={()=>{
      setPhase('识别中');voice.current?.stop();
    }}><Check size={16}/></button>
  </span>;
}
type Actions={change:(patch:Partial<DeskTask>)=>void;edit:()=>void;duplicate:()=>void;remove:()=>void};
export function TaskMenu({task,actions,showButton=true}:{showButton?:boolean;task:DeskTask;actions:Actions}){
  const {menu,trigger,panel}=useWorkbenchMenu();
  const later=(minutes?:number)=>{
    const at=minutes?(Math.floor(Date.now()/60000)+minutes)*60000:tomorrowAtNine();
    actions.change(task.remindAt?{snoozeAt:at}:{done:false,date:undefined,memo:undefined,remindAt:at});
  };
  return <>
    {showButton&&<button type="button" className="desk-task-more" {...trigger} aria-label={'更多操作 · '+task.text}
      onClick={e=>{
        if(menu.current?.matches(':popover-open')){menu.current.hidePopover();return;}
        const box=e.currentTarget.getBoundingClientRect();
        showWorkbenchMenu(menu.current!,box.right,box.bottom);
      }}><Ellipsis size={16}/></button>}
    <div className="workbench-tool-menu" data-task-menu="" {...panel} popover="manual" onClick={()=>menu.current?.hidePopover()}>
      <button type="button" onClick={actions.edit}><PenLine size={16}/>编辑待办</button>
      <button type="button" onClick={()=>actions.change({priority:task.priority===1?undefined:1})}><Star size={16}/>{task.priority===1?'取消星标':'添加星标'}</button>
      <button type="button" onClick={()=>actions.change({done:!task.done,doing:undefined,paused:undefined})}><Check size={16}/>{task.done?'重新打开':'完成'}</button>
      {!task.done&&<><button type="button" onClick={()=>actions.change({doing:!task.doing||undefined,paused:undefined})}>
        {task.paused?<Play size={16}/>:<Clock3 size={16}/>}{task.paused?'恢复进行':task.doing?'放回待办':'开始进行'}</button>
        <button type="button" onClick={()=>actions.change({doing:undefined,paused:!task.paused||undefined})}>
          {task.paused?<Undo2 size={16}/>:<Pause size={16}/>}{task.paused?'放回待办':'暂停任务'}</button>
        <button type="button" onClick={()=>later(10)}><Clock3 size={16}/>10 分钟后提醒</button>
        <button type="button" onClick={()=>later(60)}><Clock3 size={16}/>1 小时后提醒</button>
        <button type="button" onClick={()=>later()}><CalendarClock size={16}/>明早 9 点提醒</button></>}
      <button type="button" onClick={actions.duplicate}><Copy size={16}/>复制为新待办</button>
      <button type="button" className="workbench-menu-danger" onClick={actions.remove}><Trash2 size={16}/>移除待办</button>
    </div>
  </>;
}
