import {createPortal} from 'react-dom';
import {DateField} from './WorkbenchFields';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,ListChecks,Plus,Copy} from 'lucide-react';
import {TaskEditor} from './WorkbenchTasks';
import {dayOf,dayKey} from './WorkbenchTaskExtras';
import {deskId,laneOf,settingsPath,settingsSender} from './workbenchPreferences';
import {showSiteToast} from './SiteToast';
import WorkbenchEditor from './WorkbenchEditor';
import {MonthGrid,useMonthDays} from './WorkbenchMonth';
import type {useStudio} from './WorkbenchStudio';

type Entry={id:string;version:string;title:string;source?:string;editable:boolean;pending?:boolean;start:number;end:number;allDay:boolean};
type Feed={events:Entry[];calendars?:number;lists?:number;lastSync?:number};
const wall=(n:number)=>new Date(n+8*3600000).toISOString().slice(0,16);
const midnight=(day:string)=>Date.parse(day+'T00:00:00+08:00');
const intersects=(date:string,e:Entry)=>e.start<midnight(date)+86400000&&e.end>midnight(date);
const isForeignHolidayFeed=(source?:string)=>!!source&&/^(US Holidays|Holidays in |UK Holidays|Canadian Holidays|Australian Holidays|.*Holiday Calendar)$/i.test(source.trim());
function time(e:Entry,date:string){
  if(e.allDay)return '全天';
  return (wall(e.start).startsWith(date)?wall(e.start).slice(11):'00:00')+' – '+(wall(e.end).startsWith(date)?wall(e.end).slice(11):'24:00');
}
export default function Calendar({studio,active}:{studio:ReturnType<typeof useStudio>;active:boolean}){
  const [date,pick]=useState<string>();
  const [hoverDay,setHoverDay]=useState<{date:string;left:number;top:number;bottom:number}>();
  const [adding,add]=useState(false);
  const timed=useRef<{start:number;end:number}|undefined>(undefined);
  const [month,go]=useState(()=>new Date());
  const year=month.getFullYear(),m=month.getMonth(),today=new Date();
  const key=dayKey(new Date(year,m,1)).slice(0,7);
  const [draft,edit]=useState<Entry>();
  const [snapshot,show]=useState<Feed & {month:string}>();
  const feed=studio.manager&&snapshot?.month===key?snapshot:undefined;
  const [error,fail]=useState(false);
  const {manager,view,refreshTasks}=studio;
  const path='/calendar?month='+key;
  const sequence=useRef(0);
  const lastRead=useRef(0);
  const refresh=useCallback(async(alsoTasks=true)=>{
    if(document.hidden)return;
    if(alsoTasks)void refreshTasks();
    if(!manager)return;
    const n=++sequence.current;
    try{
      const response=await fetch(settingsPath+path,{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!Array.isArray(data.events))throw Error();
      if(n===sequence.current){lastRead.current=Date.now();show({...data,month:key});fail(false);}
    }catch{if(n===sequence.current)fail(true);}
  },[manager,path,refreshTasks]);
  useEffect(()=>{
    if(!active)return;
    if(!feed||Date.now()-lastRead.current>=60_000){fail(false);void refresh(true);}
    const poll=()=>void refresh(false);
    const onVisible=()=>void refresh(true);
    const timer=setInterval(poll,60_000);
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[active,refresh]);
  const days=useMonthDays(year,m);
  const tasks=studio.desk.tasks??[];
  const events=(feed?.events??[]).filter(e=>!isForeignHolidayFeed(e.source));
  function offsetDay(n:number){
    const d=new Date(date+'T12:00');
    d.setDate(d.getDate()+n);
    return d;
  }
  function selectDay(d:Date){go(d);pick(dayKey(d));}
  const daily=date?events.filter(e=>intersects(date,e)):[];
  const scheduled=tasks.filter(t=>dayOf(t)===date).sort((a,b)=>Number(a.done)-Number(b.done)||(a.remindAt??Infinity)-(b.remindAt??Infinity));
  const status=error?'刷新失败':!feed?'正在读取日程…':'';
  const state=!status?'reachable':error?'error':'waiting';
  function openEvent(entry:Entry){
    timed.current=entry.allDay?undefined:entry;
    edit(entry);
  }
  function toggleDay(entry:Entry,allDay:boolean){
    const first=midnight(wall(entry.start).slice(0,10));
    const last=midnight(wall(Math.max(entry.start,entry.end-1)).slice(0,10));
    if(allDay){
      timed.current=entry;
      edit({...entry,allDay,start:first,end:last+86400000});
    }else{
      const prior=timed.current;
      const start=first+(prior?(prior.start+28800000)%86400000:9*3600000);
      const end=last+(prior?((prior.end+28800000)%86400000||86400000):10*3600000);
      edit({...entry,allDay,start,end:end>start?end:start+3600000});
    }
  }
  const dayTitle=date?new Date(date+'T12:00').toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'}):'';
  async function schedule(id:string,date:string){
    const task=tasks.find(t=>t.id===id&&!t.done);
    if(!task)return;
    const at=new Date(date+'T09:00');
    if(!task.remindAt&&task.date){
      await studio.saveTasks(tasks.map(t=>t.id===id?{...t,date:dayKey(at),cycle:t.cycle?{...t.cycle,anchor:dayKey(at)}:undefined}:t),id);
      return;
    }
    if(task.remindAt){const was=new Date(task.remindAt);at.setHours(was.getHours(),was.getMinutes());}
    if(+at<=Date.now())return showSiteToast({type:'info',text:'请选择未来的日期，原任务未变动。'});
    await studio.saveTasks(tasks.map(t=>t.id===id?{...t,date:undefined,cycle:t.cycle?{...t.cycle,anchor:date}:undefined,remindAt:+at}:t),id);
  }
  async function save(){
    if(!draft)return;
    if(!draft.title.trim()||!Number.isFinite(draft.end)||!Number.isFinite(draft.start)||draft.end<=draft.start)throw Error('请填写标题，结束时间需晚于开始时间。');
    const send=await settingsSender(view);
    const data=await send(path,JSON.stringify({id:draft.id,version:draft.version,title:draft.title,start:draft.start,end:draft.end,allDay:draft.allDay}));
    sequence.current++;show({...data,month:key});fail(false);
    const start=wall(draft.start).slice(0,10);
    if(!date||!intersects(date,draft)){go(new Date(start+'T12:00'));pick(start);}
  }
  return <><div className="desk-month-nav"><button type="button" aria-label="上月" onClick={()=>go(new Date(year,m-1,1))}><ChevronLeft size={15}/></button>
    <button type="button" onClick={()=>go(new Date())}>{year} 年 {m+1} 月</button>
    <button type="button" aria-label="下月" onClick={()=>go(new Date(year,m+1,1))}><ChevronRight size={15}/></button></div>
    <MonthGrid days={days} cell={date=>{
      const count=tasks.filter(t=>!t.done&&dayOf(t)===date).length,entries=events.filter(e=>intersects(date,e)).length;
      return {count,entries,
      onMouseEnter:e=>{
        if(!(count+entries)||!matchMedia('(hover:hover)').matches)return;
        const r=e.currentTarget.getBoundingClientRect();
        setHoverDay({date,left:r.left+r.width/2,top:r.top,bottom:r.bottom});
      },
      onMouseLeave:()=>setHoverDay(cur=>cur?.date===date?undefined:cur),
      onClick:()=>{setHoverDay(undefined);pick(date);}, onDragOver:e=>{if(e.dataTransfer.types.includes('application/x-desk-task'))e.preventDefault();},
      onDrop:e=>{e.preventDefault();e.stopPropagation();void schedule(e.dataTransfer.getData('application/x-desk-task'),date);},
      };
    }}/>
    {hoverDay&&!date&&(()=>{
      const hEvents=events.filter(e=>intersects(hoverDay.date,e));
      const hTasks=tasks.filter(t=>!t.done&&dayOf(t)===hoverDay.date);
      const previewItems=[
        ...hEvents.map(e=>({key:'e:'+e.id,kind:'event' as const,tag:e.allDay?'':time(e,hoverDay.date),text:e.title})),
        ...hTasks.map(t=>({key:'t:'+t.id,kind:'task' as const,tag:t.allDay?'':t.remindAt?new Date(t.remindAt).toTimeString().slice(0,5):'',text:t.text})),
      ];
      if(!previewItems.length)return null;
      const showBelow=hoverDay.top<180;
      const left=Math.max(150,Math.min(window.innerWidth-150,hoverDay.left));
      return createPortal(<div className="desk-calendar-preview" role="tooltip"
        style={{left,top:showBelow?hoverDay.bottom+8:hoverDay.top-8,transform:showBelow?'translate(-50%,0)':'translate(-50%,-100%)'}}>
        <div className="desk-cal-pv-head">
          {hEvents.length>0&&<span className="desk-cal-pv-pill" data-kind="event"><i aria-hidden="true"/>{hEvents.length} 项日程</span>}
          {hTasks.length>0&&<span className="desk-cal-pv-pill" data-kind="task"><i aria-hidden="true"/>{hTasks.length} 项待办</span>}
          <time className="desk-cal-pv-date">{hoverDay.date.slice(5)}</time>
        </div>
        <ul>{previewItems.slice(0,5).map(item=><li key={item.key} data-kind={item.kind}><i aria-hidden="true"/><span>{item.text}</span>{item.tag&&<small>{item.tag}</small>}</li>)}</ul>
        {previewItems.length>5&&<p>还有 {previewItems.length-5} 项，点击查看全部</p>}
      </div>,document.body);
    })()}
    {date&&<WorkbenchEditor browse title={dayTitle} titleAction={<span className="desk-task-meta">{days.find(d=>d.date===date)?.full}</span>} close={()=>pick(undefined)} save={async()=>{}} done="">
      <div className="desk-agenda">
        <nav className="desk-week" aria-label="选择日期">
          <div><button type="button" aria-label="上一周" onClick={()=>selectDay(offsetDay(-7))}><ChevronLeft size={16}/></button>
            <button type="button" onClick={()=>selectDay(today)}>回到今天</button>
            <button type="button" aria-label="下一周" onClick={()=>selectDay(offsetDay(7))}><ChevronRight size={16}/></button>
          </div>
          {[...'一二三四五六日'].map((weekday,i)=>{
            const d=offsetDay(i-(offsetDay(0).getDay()+6)%7),key=dayKey(d);
            return <button key={key} type="button" aria-label={key} aria-pressed={key===date} aria-current={key===dayKey(today)?'date':undefined}
              onClick={()=>selectDay(d)}>{weekday}<b>{d.getDate()}</b></button>;
          })}
        </nav>
        {manager&&<section>
          <div className="desk-day-head"><CalendarDays size={18}/><h3>日程</h3><span>{daily.length}</span>
            <button type="button" onClick={()=>{
              const first=midnight(date);
              const hour=wall(Date.now()).startsWith(date)?Math.min(23,Number(wall(Date.now()).slice(11,13))+1):9;
              const start=first+hour*3600000;
              openEvent({id:'',version:'',title:'',start,end:start+3600000,allDay:false,editable:true});
            }}><Plus size={16}/>新建日程</button>
          </div>
          {!daily.length&&feed&&!error&&<p>暂无日程</p>}
          {daily.map(e=><button className="desk-day-row" style={{order:e.allDay?0:Math.max(1,1+Math.floor((e.start-midnight(date))/60000))}} key={e.id} type="button" onClick={()=>openEvent(e.editable?e:{...e,id:'',version:'',source:undefined})}>
            <span><b>{e.title}</b><small>{e.source||'默认日历'}{!e.editable?' · 复制为新日程':e.pending?' · 待同步':''}</small></span>
            <time>{time(e,date)}</time>{e.editable?<ChevronRight size={16}/>:<Copy size={15}/>}
          </button>)}
        </section>}
        <section>
          <div className="desk-day-head"><ListChecks size={18}/><h3>待办</h3><span>{scheduled.length}</span>
            <button type="button" onClick={()=>add(true)}><Plus size={16}/>添加待办</button>
          </div>
          {!scheduled.length&&<p>暂无待办</p>}
          {scheduled.map(t=><button className="desk-day-row" style={{order:t.remindAt?Math.max(1,1+Math.floor((t.remindAt-midnight(date))/60000)):1500}} key={t.id} type="button" data-done={t.done} onClick={()=>studio.inspect(t.id)}>
            <span><b>{t.text}</b><small>{laneOf(t)}{t.allDay&&' · 全天'}{(!t.remindAt||t.reminderOffsets?.length===0)&&' · 无提醒'}</small></span>
            {t.remindAt&&<time>{new Date(t.remindAt).toTimeString().slice(0,5)}{t.duration&&' – '+new Date(t.remindAt+t.duration*60000).toTimeString().slice(0,5)}</time>}<ChevronRight size={16}/>
          </button>)}
        </section>
        {manager&&<aside>
          <span role="status" aria-label={'本地日程，'+(status||'已就绪')} title={status||'已就绪'}>
            <i className="desk-status" aria-hidden="true" data-state={state}/>本地日程{status&&' · '+status}
          </span>
          {error&&<button type="button" onClick={()=>void refresh()}>重试</button>}
        </aside>}
      </div>
    </WorkbenchEditor>}
    {date&&adding&&<TaskEditor view={view} draft={{text:'',date}} connected={studio.connected} close={()=>add(false)}
      save={async({task:_,newId,...value})=>{
        if(tasks.length>=300)throw Error('待办已达 300 条，请先清理已完成的任务。');
        const id=newId??deskId();
        return studio.saveTasks([{...value,id,done:false},...tasks],id);
      }}/>}
    {date&&draft&&<WorkbenchEditor title={draft.id?'编辑日程':draft.editable?'新建日程':'复制为新日程'} titleAction={<span className="desk-task-meta">日历 · {draft.source||'默认日历'}</span>} close={()=>edit(undefined)} save={save} pending={!draft.title.trim()||draft.end<=draft.start} done="日程已保存">
      <section className="desk-event-form">
        {!draft.editable&&<small>原日历只读。保存后将在默认日历创建副本，原日程不变。</small>}
        {draft.id&&<small>仅修改这一次日程。</small>}
        <label>标题<input value={draft.title} placeholder="例如，项目例会" onChange={e=>edit({...draft,title:e.target.value})} required maxLength={512}/></label>
        <label className="desk-check">全天<input type="checkbox" checked={draft.allDay} onChange={e=>toggleDay(draft,e.target.checked)}/></label>
        {(['start','end'] as const).map(field=>{
          const adjust=field==='end'&&draft.allDay?86400000:0;
          return <DateField key={field} label={field==='start'?'开始':'结束'} allDay={draft.allDay} zone="Asia/Shanghai"
            value={wall(draft[field]-adjust).slice(0,draft.allDay?10:16)}
            onChange={v=>{
              const at=Date.parse(v+(draft.allDay?'T00:00':'')+':00+08:00')+adjust;
              edit(field==='end'?{...draft,end:at}:{...draft,start:at,end:at+Math.max(draft.end-draft.start,draft.allDay?86400000:60000)});
            }}/>;
        })}
        {draft.end<=draft.start?<p role="alert">{draft.allDay?'结束日期不能早于开始日期。':'结束时间需晚于开始时间。'}</p>:
          <small>{draft.allDay?'包含结束当天，共 '+((draft.end-draft.start)/86400000)+' 天':'北京时间 · 调整开始时间会保留时长'}</small>}
      </section>
    </WorkbenchEditor>}</>;
}
