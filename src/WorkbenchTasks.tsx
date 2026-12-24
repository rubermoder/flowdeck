import {TaskRepeat} from './TaskRepeat';
import {Star,AlarmClockPlus,CalendarCheck} from 'lucide-react';
import {taskDates} from './taskDates';
import {useTaskFiles} from './TaskFiles';
import {useReflow,useTaskLayout} from './workbenchMotion';
import {ChoiceField,TaskTimeField,type TaskTimeValue} from './WorkbenchFields';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {TaskMenu,VoiceCapture,dayOf,dayKey} from './WorkbenchTaskExtras';
import {Check,CheckCircle2,Clock3,ArrowUpRight,CalendarDays,Send,Repeat2,AlarmClock,ArrowRightLeft,Bell,ListChecks,Columns3,GripVertical,Plus,RefreshCw,Undo2} from 'lucide-react';
import {useProgressBar} from 'react-aria';
import {quickReminder} from './workbenchTaskTime';
import WorkbenchEditor,{showWorkbenchMenu,useWorkbenchLongPress} from './WorkbenchEditor';
import {showSiteToast} from './SiteToast';
import type {WorkbenchView} from './workbenchView';
import {deskId,laneOf,taskLanes as lanes,todoRoot,type DeskTask} from './workbenchPreferences';

type Lane=typeof lanes[number];
const limit=300;
const minute=60000;

function localTime(at:number){
  const date=new Date(at);
  return new Date(at-date.getTimezoneOffset()*minute).toISOString().slice(0,16);
}
function reminderParts(at:number,now:number,filter?:string){
  const [date,time]=localTime(at).split('T');
  const tomorrow=new Date(now);
  tomorrow.setDate(tomorrow.getDate()+1);
  const day=date===localTime(now).slice(0,10)?'今天':date===localTime(+tomorrow).slice(0,10)?'明天':date.slice(5);
  return [day===filter?'':day,time] as const;
}

function reminderText(at:number,now:number,filter?:string){
  return reminderParts(at,now,filter).filter(Boolean).join(' ');
}

function TaskTime({task,now,filter}:{task:DeskTask;now:number;filter?:string}){
  if(task.done)return null;
  if(task.allDay){
    const day=task.date||(task.remindAt?localTime(task.remindAt).slice(0,10):'');
    if(!day)return null;
    const spanDays=task.duration&&task.duration>=2880?Math.round(task.duration/1440):1;
    const endDay=spanDays>1?new Date(Date.parse(day+'T00:00:00Z')+(spanDays-1)*86400000).toISOString().slice(0,10):'';
    const today=dayKey(new Date(now));
    const tomorrow=new Date(now);tomorrow.setDate(tomorrow.getDate()+1);
    const tomorrowStr=dayKey(tomorrow);
    const dayLabel=day===today?'今天':day===tomorrowStr?'明天':day.slice(5);
    const hasAlert=!!task.remindAt&&task.reminderOffsets?.length!==0;
    const late=hasAlert?task.remindAt!<=now:day<today;
    const Icon=hasAlert?Bell:CalendarDays;
    return <time className="desk-task-time" aria-label={'事项日期 '+day} data-late={late||undefined} dateTime={day}>
      <Icon className="desk-time-ico" size={12} strokeWidth={1.8} aria-hidden/>
      <span className="desk-time-text">{endDay?`${day.slice(5)}~${endDay.slice(5)}`:dayLabel}</span>
    </time>;
  }
  const at=task.remindAt;
  if(!at)return null;
  const [day,time]=reminderParts(at,now,filter);
  const endClock=task.duration?localTime(at+task.duration*minute):'';
  const rangeText=endClock?(endClock.slice(0,10)===localTime(at).slice(0,10)?`${time}-${endClock.slice(11)}`:`${time}~${endClock.slice(5).replace('T',' ')}`):time;
  const label=[day,rangeText].filter(Boolean).join(' ');
  const Icon=task.reminderOffsets?.length===0?Clock3:Bell;
  return <time className="desk-task-time" aria-label={'事项 '+reminderText(at,now)} data-late={at<=now} dateTime={new Date(at).toISOString()}>
    <Icon className="desk-time-ico" size={12} strokeWidth={1.8} aria-hidden/>
    <span className="desk-time-text">{label}</span>
  </time>;
}

function formatCustomOffset(minutes:number,isAllDay:boolean,alertBase:string){
  if(!Number.isInteger(minutes)||minutes<0)return '自定义';
  if(minutes===0)return isAllDay?'当天 09:00':'到点提醒';
  if(isAllDay&&alertBase){
    const target=localTime(+new Date(alertBase)-minutes*minute);
    const clock=target.slice(11,16);
    const diffDays=Math.round((Date.parse(alertBase.slice(0,10)+'T00:00:00Z')-Date.parse(target.slice(0,10)+'T00:00:00Z'))/86400000);
    if(diffDays<=0)return `当天 ${clock}`;
    if(diffDays===7&&clock==='09:00')return '提前 1 周 09:00';
    return `提前 ${diffDays} 天 ${clock}`;
  }
  if(minutes%10080===0)return `提前 ${minutes/10080} 周`;
  if(minutes%1440===0)return `提前 ${minutes/1440} 天`;
  if(minutes%60===0)return `提前 ${minutes/60} 小时`;
  if(minutes>60&&minutes<1440)return `提前 ${Math.floor(minutes/60)} 小时 ${minutes%60} 分`;
  return `提前 ${minutes} 分钟`;
}

const reminderChoices:[string,string][]=[
  ['0','到点提醒'],['5','提前 5 分钟'],['15','提前 15 分钟'],['30','提前 30 分钟'],
  ['60','提前 1 小时'],['120','提前 2 小时'],['720','提前半天'],['1440','提前 1 天']
];
const allDayReminderChoices:[string,string][]=[
  ['off','不提醒'],
  ['0','当天 09:00'],
  ['1440','提前 1 天 09:00'],
  ['2880','提前 2 天 09:00'],
  ['10080','提前 1 周 09:00'],
];
function suggestedOffset(at:number,deadline:boolean,text:string){
  const minutes=deadline?60:/会议|开会|述职|评审|参会/.test(text)?15:0;
  return at-minutes*minute>Date.now()?minutes:0;
}

function initialTimeValue(draft:Draft,calendarDay?:string):TaskTimeValue{
  const lunar=!!draft.cycle?.lunar;
  if(draft.allDay){
    const d=draft.date||(draft.remindAt?localTime(draft.remindAt).slice(0,10):calendarDay||'');
    const spanDays=draft.duration&&draft.duration>=2880?Math.round(draft.duration/1440):1;
    const endDate=d&&spanDays>1?new Date(Date.parse(d+'T00:00:00Z')+(spanDays-1)*86400000).toISOString().slice(0,10):'';
    return {mode:'allDay',date:d,endDate,start:'',end:'',lunar};
  }
  if(draft.remindAt){
    const start=localTime(draft.remindAt);
    if(draft.duration&&draft.duration>0){
      return {mode:'range',date:start.slice(0,10),endDate:'',start,end:localTime(draft.remindAt+draft.duration*minute),lunar};
    }
    return {mode:'single',date:start.slice(0,10),endDate:'',start,end:'',lunar};
  }
  if(draft.date){
    return {mode:'allDay',date:draft.date,endDate:'',start:'',end:'',lunar};
  }
  return {mode:'none',date:calendarDay||'',endDate:'',start:'',end:'',lunar};
}

type Draft=Pick<DeskTask,'cycle'|'duration'|'allDay'|'memo'|'text'|'description'|'remindAt'|'reminderOffsets'|'snoozeAt'|'habit'|'priority'|'recurrence'|'date'>&{task?:DeskTask;newId?:string};
export function TaskEditor({view,draft,close,save,connected,remember,tasks=[],finishSplit,addReminder}:{tasks?:DeskTask[];finishSplit?:()=>void;addReminder?:(task:DeskTask)=>Promise<boolean>;refresh?:()=>Promise<void>;view:WorkbenchView;remember?:(title:string,description:string)=>void;draft:Draft;close:()=>void;save:(value:Draft)=>Promise<boolean>;connected:boolean}){
  const editor=useRef<HTMLDivElement>(null);
  useTaskLayout(editor);
  const calendarDay=!draft.task?draft.date:undefined;
  const todayStr=dayKey(new Date());
  const files=useTaskFiles(view,draft.task?.id);
  const [related,setRelated]=useState<DeskTask>();
  const [adding,setAdding]=useState(false);
  const [incomplete,setIncomplete]=useState<Set<string>>(()=>new Set());
  const [timeVal,setTimeVal]=useState<TaskTimeValue>(()=>initialTimeValue(draft,calendarDay));
  const [cycle,setCycle]=useState<NonNullable<DeskTask['cycle']>>(draft.cycle??{});
  const [inToday,setInToday]=useState(()=>!draft.remindAt&&(!draft.task||!!draft.memo||!!draft.date&&draft.date<=todayStr));
  const [priority,rank]=useState(draft.priority??4);
  const [recurrence,repeat]=useState(draft.recurrence??'');
  const [text,setText]=useState(draft.text);
  const [description,describe]=useState(draft.description??'');
  const eligible=!calendarDay&&!draft.task?.done;
  const dates=eligible&&addReminder?taskDates(description,Date.now(),text):[];
  const [editingCustom,setEditingCustom]=useState<number|null>(null);
  const focusMinutes=useRef<number|null>(null);
  function chooseCustom(index:number){
    focusMinutes.current=index;
    setEditingCustom(index);
  }
  function commitCustom(index:number){
    setOffsets(prev=>prev.map((v,j)=>j===index?(Number.isInteger(v)&&v>=0&&v<=525600?v:(timeVal.mode==='allDay'?30:10)):v));
    setEditingCustom(cur=>cur===index?null:cur);
  }
  const [offsets,setOffsets]=useState<number[]>(()=>{
    if(draft.allDay){
      if(draft.remindAt&&draft.reminderOffsets?.length!==0)return draft.reminderOffsets??[0];
      return [];
    }
    return draft.reminderOffsets??[0];
  });
  function applyTimeChange(next:TaskTimeValue){
    const prevMode=timeVal.mode;
    setTimeVal(next);
    if(next.lunar!==!!cycle.lunar)setCycle(c=>({...c,lunar:next.lunar,anchor:undefined}));
    if(next.mode==='none'){
      setInToday(true);
      if(!calendarDay)repeat('');
      return;
    }
    if(next.mode==='allDay'&&prevMode!=='allDay'){
      setOffsets([]);setEditingCustom(null);
    }else if((next.mode==='single'||next.mode==='range')&&(prevMode==='none'||prevMode==='allDay')){
      if(!offsets.length)setOffsets([0]);
    }
  }
  function changeDetails(body:string){
    update(text,body);
  }
  const update=(title:string,body:string)=>{
    setText(title);describe(body);remember?.(title,body);
  };
  const [split,setSplit]=useState<{id:string;title:string;body:string;pending:typeof files.pending}>();
  const replaced=!!split&&!!finishSplit&&!adding&&!incomplete.size&&timeVal.mode==='none'&&!draft.remindAt&&!draft.date&&!recurrence&&
    split.title===text&&split.body===description&&split.pending===files.pending&&tasks.some(t=>t.id===split.id&&!t.done&&t.description===description&&t.remindAt);
  const quick=connected&&!calendarDay&&!draft.task&&timeVal.mode==='none'?quickReminder(text,Date.now()):undefined;
  const when=timeVal.mode==='single'||timeVal.mode==='range'?timeVal.start:'';
  const allDayBase=timeVal.mode==='allDay'&&timeVal.date?`${timeVal.date}T09:00`:'';
  const alertBase=when||allDayBase;
  return <><WorkbenchEditor pending={adding} title={draft.task?'编辑待办':'新增待办'}
    titleAction={calendarDay?<span className="desk-task-meta">{calendarDay} · 保存到工作台待办</span>:draft.task&&<span className="desk-task-meta">{laneOf(draft.task)}{dayOf(draft.task)&&' · '+dayOf(draft.task)}</span>}
    close={()=>{if(replaced)finishSplit();close();}} confirmLabel={replaced?'完成拆分':files.retry?'重试附件':undefined} done="待办已保存" save={async()=>{
    if(replaced)return '已保留拆出的提醒';
    if(files.retry)return files.upload();
    const isAllDay=timeVal.mode==='allDay';
    const isRange=timeVal.mode==='range';
    const isSingle=timeVal.mode==='single';
    let remindAt:number|undefined;
    let nextDate:string|undefined;
    let duration:number|undefined;
    let reminderOffsets:number[]|undefined;
    if(quick){
      remindAt=quick.remindAt;
      reminderOffsets=quick.reminderOffsets;
    }else if(isAllDay){
      const d=timeVal.date||calendarDay||'';
      if(!d)throw Error('请选择日期。');
      const spanDays=timeVal.endDate&&timeVal.endDate>d?Math.round((Date.parse(timeVal.endDate+'T00:00:00Z')-Date.parse(d+'T00:00:00Z'))/86400000)+1:1;
      if(spanDays>365)throw Error('跨天整天事项最长支持 365 天。');
      if(spanDays>1)duration=spanDays*1440;
      if(offsets.length>0){
        remindAt=new Date(`${d}T09:00`).getTime();
        reminderOffsets=!(offsets.length===1&&offsets[0]===0)?offsets:undefined;
      }else{
        nextDate=d;
      }
    }else if(isSingle||isRange){
      remindAt=timeVal.start?new Date(timeVal.start).getTime():undefined;
      if(!remindAt||!Number.isFinite(remindAt))throw Error('请选择有效的事项时间。');
      if(isRange){
        const endMs=timeVal.end?new Date(timeVal.end).getTime():NaN;
        duration=Math.round((endMs-remindAt)/minute);
        if(!Number.isInteger(duration)||duration<=0||duration>525600)throw Error('结束时间须晚于开始时间，最长一年。');
      }
      reminderOffsets=!(offsets.length===1&&offsets[0]===0)?offsets:undefined;
    }
    const changed=remindAt!==draft.remindAt||JSON.stringify(reminderOffsets)!==JSON.stringify(draft.reminderOffsets);
    if(remindAt&&offsets.length>0&&changed&&offsets.some(n=>!Number.isInteger(n)||n<0||n>525600||(remindAt!-n*minute<=Date.now()&&(draft.remindAt!==remindAt||!(draft.reminderOffsets??[0]).includes(n)))))throw Error('提醒时间已过，请调整时间或改为“不提醒”。');
    if(offsets.length>1&&new Set(offsets).size!==offsets.length)throw Error('提醒时间重复，请调整或移除。');
    const first=remindAt?localTime(remindAt).slice(0,10):nextDate||'';
    if(recurrence&&(cycle.until!==undefined&&(!cycle.until||cycle.until<first)||cycle.weekdays===''))throw Error('请检查重复星期和截止日期。');
    const plan={duration,allDay:isAllDay||undefined,
      cycle:recurrence&&(draft.cycle||draft.recurrence!==recurrence||Object.keys(cycle).length)?{...cycle,anchor:draft.task&&first===dayOf(draft.task)?cycle.anchor||first:first}:undefined,
      };
    const snoozeAt=changed?undefined:draft.snoozeAt;
    const title=quick?.text??text.trim();
    if(!title)throw Error('请填写标题。');
    if(calendarDay&&when&&!when.startsWith(calendarDay))throw Error('请选择 '+calendarDay+' 当天的事项时间。');
    if(recurrence&&!remindAt&&!nextDate)throw Error('设置重复前，请先选择事项时间。');
    if(!await save({...draft,reminderOffsets,snoozeAt,...plan,newId:files.id,text:title,description:description.trim()?description:undefined,remindAt,habit:recurrence?draft.habit:undefined,priority:priority===4?undefined:priority,recurrence:recurrence||undefined,date:nextDate,memo:!remindAt&&!nextDate&&inToday||undefined}))throw Error('未保存，请核对最新清单后重试。');
    await files.upload();
  }}>
    <div {...files.drop} ref={editor} className="desk-task-form">
    {files.retry?files.field:<>
      <div className="desk-title-field">
        <label><input aria-label="标题" value={text} autoComplete="off" maxLength={160} onChange={e=>update(e.target.value,description)}
          placeholder="记一件事…"/></label>
        <VoiceCapture label="语音输入标题" receive={value=>update((text+value).slice(0,160),description)}/>
        <button type="button" className="planner-star" aria-label="星标" aria-pressed={priority===1} onClick={()=>rank(priority===1?draft.priority===1?4:draft.priority??4:1)}><Star size={18}/></button>
      </div>
    <div className="task-settings">
    <section className="desk-task-edit">
      {quick&&<button type="button" className="desk-parsed" onClick={()=>{
        update(quick.text,description);
        const s=localTime(quick.remindAt);
        setTimeVal({mode:'single',date:s.slice(0,10),endDate:'',start:s,end:'',lunar:!!cycle.lunar});
        setOffsets(quick.reminderOffsets??[0]);
      }}><Bell size={15}/>{reminderText(quick.remindAt,Date.now())}<span>{quick.text}</span>调整</button>}
      {!quick&&<>
        <div className="task-prop-list">
          <div className="planner-row task-tile"><span className="task-tile-icon" data-tone="time" aria-hidden="true"><CalendarCheck size={15}/></span>
            <TaskTimeField value={timeVal} fixedDay={calendarDay} onChange={applyTimeChange}/>
          </div>
          <TaskRepeat rule={recurrence} change={repeat} cycle={cycle} setCycle={setCycle}/>

          {timeVal.mode!=='none'&&alertBase&&(offsets.length===0
            ?<div className="planner-row task-tile">
              <span className="task-tile-icon" data-tone="alert" aria-hidden="true"><AlarmClock size={15}/></span>
              <ChoiceField label="提醒" value="off"
                options={[...(timeVal.mode==='allDay'?allDayReminderChoices:[['off','不提醒'] as const,...reminderChoices]),['custom','自定义'] as const]}
                onChange={key=>{
                  if(key==='off')return;
                  if(key==='custom'){chooseCustom(0);setOffsets([timeVal.mode==='allDay'?30:10]);}
                  else setOffsets([Number(key)]);
                }}/>
            </div>
            :<div className="task-tile task-alert-tile">
              <div className="task-alert-head">
                <span className="task-alert-title"><span className="task-tile-icon" data-tone="alert" aria-hidden="true"><AlarmClock size={15}/></span>提醒</span>
                {offsets.length<10&&<button type="button" className="planner-add" onClick={()=>{
                  const pool=timeVal.mode==='allDay'?[0,1440,2880,10080]:[15,0,5,30,60,120,720,1440,10,20];
                  const next=pool.find(n=>!offsets.includes(n))??15;
                  setOffsets([...offsets,next]);
                }}><AlarmClockPlus size={14}/>添加</button>}
              </div>
              {offsets.map((minutes,i)=>{
                const isAllDayMode=timeVal.mode==='allDay';
                const baseChoices=isAllDayMode?allDayReminderChoices.filter(([k])=>k!=='off'):reminderChoices;
                const valKey=String(minutes);
                const hasPreset=baseChoices.some(([key])=>key===valKey);
                const isEditing=editingCustom===i;
                const change=(n:number)=>setOffsets(offsets.map((v,index)=>i===index?n:v));
                const triggerAt=Number.isInteger(minutes)&&minutes>=0&&minutes<=525600?localTime(+new Date(alertBase)-minutes*minute).slice(5).replace('T',' '):'';
                const customLabel=formatCustomOffset(minutes,isAllDayMode,alertBase);
                const choiceOptions:[string,string][]=[
                  ...baseChoices,
                  ...(!hasPreset?[[valKey,customLabel] as [string,string]]:[]),
                  ['custom','自定义…'],
                  ['off',offsets.length===1?'不提醒':'移除'],
                ];
                return <div className="task-alert-item" key={i}>
                  <div className="task-alert-inline">
                    {isEditing
                      ?<div className="task-custom-inline" onKeyDown={e=>{
                        if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();commitCustom(i);}
                      }}>
                        <span>提前</span>
                        <input type="number" inputMode="numeric" min={0} max={525600} aria-label="提前分钟数"
                          ref={node=>{
                            if(!node||focusMinutes.current!==i)return;
                            focusMinutes.current=null;
                            requestAnimationFrame(()=>{
                              if(!node.isConnected)return;
                              node.focus();
                              node.select();
                            });
                          }}
                          value={Number.isNaN(minutes)?'':minutes}
                          onChange={e=>change(e.target.valueAsNumber)}
                          onBlur={e=>{
                            if(e.currentTarget.parentElement?.contains(e.relatedTarget as Node))return;
                            commitCustom(i);
                          }}/>
                        <span>分</span>
                        <button type="button" className="task-custom-ok" aria-label="确认自定义提醒" onMouseDown={e=>e.preventDefault()} onClick={()=>commitCustom(i)}><Check size={12}/></button>
                      </div>
                      :<ChoiceField compact label={i?'提醒 '+(i+1):'提醒时间'} value={valKey}
                        options={choiceOptions}
                        onChange={key=>{
                          if(key==='custom'){
                            if(hasPreset)change(isAllDayMode?30:10);
                            chooseCustom(i);
                            return;
                          }
                          if(editingCustom===i)setEditingCustom(null);
                          else if(editingCustom!==null&&key==='off'&&editingCustom>i)setEditingCustom(editingCustom-1);
                          if(key==='off')setOffsets(offsets.filter((_,j)=>i!==j));
                          else change(Number(key));
                        }}/>}
                    {triggerAt&&<time className="task-alert-at">{triggerAt}</time>}
                  </div>
                </div>;
              })}
            </div>)}

          {!calendarDay&&timeVal.mode==='none'&&<button type="button" role="switch" aria-checked={inToday} className="desk-today-switch task-tile" onClick={()=>setInToday(v=>!v)}>
            <span className="task-tile-icon" data-tone="today" aria-hidden="true"><CalendarDays size={15}/></span><span><strong>加入今天</strong><small>每天出现在今天清单</small></span><i aria-hidden="true"/>
          </button>}
        </div>
      </>}
    </section>
    </div>
    <section className="task-content">
    <div className="desk-task-description">
      <textarea aria-label="详情" rows={4} value={description} maxLength={20000} onChange={e=>changeDetails(e.target.value)} placeholder="写点详情或粘贴通知，自动识别时间…"/>
      <div className="desk-desc-toolbar">
        <VoiceCapture maxLength={4000} label="语音输入详情" buttonText="语音输入" receive={spoken=>{
          const sep=description.trim()&&!/[\n\s]$/.test(description)?'\n':'';
          changeDetails((description+sep+spoken).slice(0,20000));
        }}/>
      </div>
    </div>
    {!!dates.length&&<section className="task-dates" aria-labelledby="task-dates-heading">
      <h3 id="task-dates-heading">从详情识别到 {dates.length} 条提醒</h3>
      {dates.map(({at,label,text:subject,deadline})=>{
        const lead=suggestedOffset(at,deadline,subject);
        const value=localTime(at),selected=value===when;
        const existing=tasks.find(t=>t.id!==draft.task?.id&&t.remindAt===at&&t.text===subject);
        const exists=existing&&!incomplete.has(existing.id);
        return <div key={at} data-selected={selected||undefined}>
          <button type="button" aria-pressed={selected} onClick={()=>{
            setTimeVal({mode:'single',date:value.slice(0,10),endDate:'',start:value,end:'',lunar:!!cycle.lunar});
            setEditingCustom(null);setOffsets([lead]);
          }}>
            <Clock3 size={17} aria-hidden="true"/>
            <span><b>{label} · {subject}</b><small>事项 {value.slice(5).replace('T',' ')}{!selected&&(' · '+(lead?'提前 '+lead+' 分钟':'到点提醒'))}</small></span>
          </button>
          {selected&&<span className="task-date-selected"><CheckCircle2 size={14} aria-hidden="true"/>已选</span>}
          {!selected&&addReminder&&<button type="button" aria-live="polite" disabled={adding} title={exists?"打开已创建的提醒":undefined} onClick={async()=>{
            if(exists){setRelated(existing);return;}
            setAdding(true);
            try{
              const item=existing??{id:deskId(),text:subject,description,remindAt:at,reminderOffsets:lead?[lead]:undefined,done:false};
              if(!existing&&!await addReminder(item))return;
              try{
                await files.upload(item.id);
                setSplit({id:item.id,title:text,body:description,pending:files.pending});
                setIncomplete(old=>{const next=new Set(old);next.delete(item.id);return next;});
              }catch{
                setIncomplete(old=>new Set(old).add(item.id));
                showSiteToast({type:'error',text:'提醒已创建，附件未同步完成，请点击重试附件。'});
              }
            }finally{setAdding(false);}
          }}>{exists?<CheckCircle2 size={14} aria-hidden="true"/>:<Plus size={14} aria-hidden="true"/>}{exists?'已创建':existing?'重试附件':'创建提醒'}</button>}
        </div>;
      })}
    </section>}
    {files.field}
    </section>
    </>}
    </div>
  </WorkbenchEditor>
  {related&&<TaskEditor view={view} connected={connected} draft={{...related,task:related}} save={save} close={()=>setRelated(undefined)}/>}
  </>;
}

function liftCard(card:HTMLElement,row:HTMLElement){
  const rect=card.getBoundingClientRect();
  const ghost=card.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-task');
  ghost.querySelectorAll('[popover]').forEach(n=>n.remove());
  ghost.inert=true;
  ghost.style.setProperty('--accent',getComputedStyle(card).getPropertyValue('--accent'));
  ghost.className='desk-lift';
  ghost.style.width=rect.width+'px';
  row.append(ghost);
  const base=ghost.getBoundingClientRect();
  ghost.style.left=rect.left-base.left+'px';
  ghost.style.top=rect.top-base.top+'px';
  row.dataset.dragging='true';
  card.dataset.held='true';
  return ghost;
}
type Drag={preview?:Target;pointer:number;node:HTMLElement;x:number;y:number;ghost?:HTMLElement};
type Target={lane:Lane;before?:string};
function targetAt(event:{clientX:number;clientY:number},source:HTMLElement):Target|undefined{
  const lane=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-lane]');
  if(!lane)return;
  const before=Array.from(lane.querySelectorAll('article')).find(node=>{
    const rect=node.getBoundingClientRect();
    return node!==source&&event.clientY<rect.top+rect.height/2;
  });
  return {lane:lane.dataset.lane as Lane,before:before?.dataset.task};
}

type Props={
  view:WorkbenchView;id:string;drafts:Map<string,string>;visible:boolean;
  tasks:DeskTask[];
  save:(tasks:DeskTask[],changed:string)=>Promise<boolean>;
  postpone?:(ids:string[],today:string,at?:number)=>Promise<number>;
  refresh:(minAge?:number)=>Promise<void>;
  sync:'ready'|'saving'|'offline';
  connected:boolean;native?:boolean;calendar:()=>void;
};
export default function Tasks({view,id:widgetId,drafts,visible,tasks,save,postpone,refresh,sync,connected,native,calendar}:Props){
  const [board,open]=useState(false);
  const listRef=useRef<HTMLElement>(null);
  const [draft,edit]=useState<Draft>();
  // Keep unfinished input per widget in this workspace only. Never send drafts with layout changes.
  const [input,updateInput]=useState(()=>drafts.get(widgetId)??'');
  function setInput(value:string){
    if(value)drafts.set(widgetId,value);
    else drafts.delete(widgetId);
    updateInput(value);
  }
  const [now,tick]=useState(Date.now);
  const [postponing,setPostponing]=useState(false);
  const [deleted,remember]=useState<{task:DeskTask;index:number;completion?:number}>();
  const [over,highlight]=useState<Target>();
  const drag=useRef<Drag|null>(null);
  const field=useRef<HTMLTextAreaElement>(null);
  const pending=tasks.filter(t=>!t.done),done=tasks.filter(t=>t.done);
  const full=(connected?pending.length:tasks.length)>=limit;
  const [starred,setStarred]=useState(false);
  const [filter,select]=useState('今天');
  const formKey=widgetId+':new';
  useLayoutEffect(()=>{
    const el=field.current;
    if(!el)return;
    const fit=()=>{
      el.style.removeProperty('--draft-height');
      // CSS owns the first three lines, including the focus transition.
      const height=el.scrollHeight;
      if(height>3*parseFloat(getComputedStyle(el).lineHeight))el.style.setProperty('--draft-height',height+'px');
    };
    fit();
    let width=el.clientWidth;
    const observer=new ResizeObserver(()=>{
      if(width!==el.clientWidth){width=el.clientWidth;fit();}
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[board,input]);
  const offsetDay=(delta:number)=>{const d=new Date(now);d.setDate(d.getDate()+delta);return dayKey(d);};
  const today=dayKey(new Date(now));
  const tomorrowKey=offsetDay(1);
  const weekKey=offsetDay(6);
  const monthKey=offsetDay(29);
  const inToday=(task:DeskTask)=>{
    const day=dayOf(task);
    return day?day<=today:!!task.memo||!task.paused&&(!!task.doing||task.priority===1);
  };
  const matchesFilter=(task:DeskTask,key:string)=>{
    if(key==='全部')return true;
    if(key==='今天')return inToday(task);
    const day=dayOf(task);
    if(key==='明天')return day===tomorrowKey;
    if(key==='7 天'||key==='30 天')return !!day&&day>=today&&day<=(key==='7 天'?weekKey:monthKey)&&
      (!task.remindAt||task.remindAt>now);
    return true;
  };
  const overdue=pending.filter(t=>!t.recurrence&&((!!t.remindAt&&t.remindAt<=now)||(!t.remindAt&&!!t.date&&t.date<today)));
  const [reschedule,showChoices]=useState(false);
  const alarms=overdue.filter(t=>t.remindAt);
  async function handlePostpone(delay=0){
    if(postponing||!overdue.length||!postpone)return;
    setPostponing(true);
    try{
      const at=delay?Math.ceil(Date.now()/minute+delay)*minute:undefined;
      const count=await postpone(overdue.map(t=>t.id),dayKey(new Date()),at);
      if(count!==overdue.length)showSiteToast({type:'error',text:`已更新 ${count} / ${overdue.length} 项，请核对剩余待办`});
      else showSiteToast({text:at?`已顺延 ${count} 项，提醒改为 ${reminderText(at,Date.now())}`:`已顺延 ${count} 项逾期待办到今天`});
      showChoices(false);
    }finally{setPostponing(false);}
  }
  const shown=pending.filter(t=>(!starred||t.priority===1)&&matchesFilter(t,filter))
    .sort((a,b)=>(dayOf(a)??'9999-99-99').localeCompare(dayOf(b)??'9999-99-99')||
      (a.remindAt??Infinity)-(b.remindAt??Infinity)||(a.priority??4)-(b.priority??4));
  if(filter==='全部'||filter==='今天'){
    shown.push(...done.filter(t=>(!starred||t.priority===1)&&t.completedAt&&dayKey(new Date(t.completedAt))===today));
  }
  useReflow(listRef,tasks,filter,true);
  const pressed=useRef<HTMLDivElement|null>(null);
  const hold=useWorkbenchLongPress((x,y)=>{
    if(pressed.current?.isConnected)showWorkbenchMenu(pressed.current,x,y);
  },target=>{
    const row=(target as Element).closest('.desk-task-list>div');
    pressed.current=row?.querySelector<HTMLDivElement>('[data-task-menu]')??null;
    return !!pressed.current;
  });
  function menu(e:React.MouseEvent){
    const popup=e.currentTarget.querySelector<HTMLDivElement>('.workbench-tool-menu');
    if(!popup)return;
    e.preventDefault();e.stopPropagation();showWorkbenchMenu(popup,e.clientX,e.clientY);
  }
  const {progressBarProps}=useProgressBar({'aria-label':'待办完成进度',value:done.length,maxValue:tasks.length||1});
  useEffect(()=>{
    if(!visible)return;
    const syncNow=()=>{tick(Date.now());if(!drag.current&&!touchCancel.current)void refresh();};
    const poll=()=>{tick(Date.now());if(!drag.current&&!touchCancel.current)void refresh(40_000);};
    poll();
    const timer=setInterval(poll,45_000);
    document.addEventListener('visibilitychange',syncNow);
    window.addEventListener('online',syncNow);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',syncNow);window.removeEventListener('online',syncNow);};
  },[refresh,visible]);
  function move(task:DeskTask,to:Lane,before?:string,drop=false){
    const next={...task,done:to==='已完成',
      completedAt:to==='已完成'?(task.completedAt??Date.now()):undefined,
      doing:to==='进行中'||undefined,paused:to==='暂停中'||undefined};
    const rest=tasks.filter(t=>t.id!==task.id);
    const last=rest.map(laneOf).lastIndexOf(to);
    const index=before?rest.findIndex(t=>t.id===before):drop&&last>=0?last+1:next.done?rest.filter(t=>!t.done).length:0;
    rest.splice(Math.max(index,0),0,next);
    if(laneOf(task)!==to||tasks.some((t,i)=>t.id!==rest[i].id)){
      if(!task.done&&next.done&&!task.recurrence)remember({task,index:tasks.indexOf(task),completion:next.completedAt});
      else if(deleted?.task.id===task.id)remember(undefined);
      void save(rest,task.id);
    }
  }
  async function submit({task,newId,text,description,remindAt,reminderOffsets,snoozeAt,cycle,duration,allDay,habit,priority,recurrence,date,memo}:Draft){
    if(task){
      if(!tasks.includes(task)&&JSON.stringify(task)!==JSON.stringify(tasks.find(t=>t.id===task.id)))return false;
      return save(tasks.map(t=>t.id===task.id?{...t,text,description,remindAt,reminderOffsets,snoozeAt,cycle,duration,allDay,habit,priority,recurrence,date,memo}:t),task.id);
    }
    if(!text||full)return false;
    if(remindAt&&remindAt<=Date.now())return false;
    const id=newId??deskId();
    const original=input;
    if(board)setInput('');
    const created:DeskTask={id,text,description,done:false,remindAt,reminderOffsets,snoozeAt,cycle,duration,allDay,habit,priority,recurrence,date,memo};
    const ok=await save([created,...tasks],id);
    // Keep the active filter when it already includes the new task.
    if(ok&&!matchesFilter(created,filter))select('全部');
    if(board&&!ok&&!drafts.has(widgetId))setInput(original||text);
    if(ok&&!board)drafts.delete(formKey);
    return ok;
  }
  function remove(task:DeskTask){
    remember({task,index:tasks.indexOf(task)});
    void save(tasks.filter(t=>t.id!==task.id),task.id);
  }
  useEffect(()=>{
    if(!deleted)return;
    const timer=setTimeout(()=>remember(undefined),6000);
    return ()=>clearTimeout(timer);
  },[deleted]);
  const [laneIndex,markLane]=useState(0);
  const lanesRef=useRef<HTMLDivElement>(null);
  const touchCancel=useRef<(()=>void)|null>(null);
  const dropTask=useRef((id:string,to:Target)=>{});
  dropTask.current=(id,to)=>{
    const task=tasks.find(t=>t.id===id);
    if(task)move(task,to.lane,to.before,true);
  };
  const ignoreClick=useRef(0);
  useEffect(()=>{
    const strip=lanesRef.current;
    if(!strip)return;
    let moving=false;
    function start(event:TouchEvent){
      touchCancel.current?.();
      const el=event.target as Element;
      const item=el.closest<HTMLElement>('article[data-task]');
      if(!item||event.touches.length!==1||el.closest('footer')||!strip)return;
      const row=strip,card=item;
      const origin=event.touches[0];
      let point=origin,frame=0,ghost:HTMLElement|undefined;
      let preview:Target|undefined;
      let shifted=false,lastFrame=0;
      const hold=setTimeout(()=>{
        moving=true;
        ghost=liftCard(card,row);
        frame=requestAnimationFrame(draw);
      },360);
      function draw(now:number){
        if(!ghost)return;
        const speed=Math.min(10,Math.max(1,Math.round((now-lastFrame)*.28)));
        lastFrame=now;
        const {clientX:x,clientY:y}=point;
        ghost.style.translate=(x-origin.clientX)+'px '+(y-origin.clientY)+'px';
        if(shifted){
          const edge=(v:number,min:number,max:number)=>v<min+34?-speed:v>max-34?speed:0;
          const rect=row.getBoundingClientRect();
          row.scrollLeft+=edge(x,rect.left,rect.right);
          const lane=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-lane]');
          if(lane){
            const box=lane.getBoundingClientRect();
            lane.scrollTop+=edge(y,box.top+30,box.bottom);
          }
          const next=preview=targetAt(point,card);
          highlight(old=>old?.lane===next?.lane&&old?.before===next?.before?old:next);
        }
        frame=requestAnimationFrame(draw);
      }
      function track(e:TouchEvent){
        if(e.touches.length!==1||!e.cancelable)return stop();
        point=e.touches[0];
        if(Math.hypot(point.clientX-origin.clientX,point.clientY-origin.clientY)>8)shifted=true;
        if(moving){e.preventDefault();preview=undefined;}
        else if(shifted)stop();
      }
      function finish(e:TouchEvent){
        if(moving&&e.cancelable)e.preventDefault();
        const to=moving&&shifted&&(preview??targetAt(point,card));
        stop();
        if(to)dropTask.current(card.dataset.task!,to);
      }
      function stop(){
        clearTimeout(hold);cancelAnimationFrame(frame);
        if(moving){
          ignoreClick.current=performance.now()+400;
          ghost?.remove();delete card.dataset.held;delete row.dataset.dragging;
          highlight(undefined);moving=false;
        }
        touchCancel.current=null;
        row.removeEventListener('touchmove',track);
        row.removeEventListener('touchend',finish);
        row.removeEventListener('touchcancel',stop);
      }
      touchCancel.current=stop;
      row.addEventListener('touchmove',track,{passive:false});
      row.addEventListener('touchend',finish,{passive:false});
      row.addEventListener('touchcancel',stop);
    }
    strip.addEventListener('touchstart',start,{passive:true});
    return ()=>{strip.removeEventListener('touchstart',start);touchCancel.current?.();};
  },[board]);
  function cancel(){
    touchCancel.current?.();
    const d=drag.current;
    if(!d)return;
    drag.current=null;
    d.ghost?.remove();
    delete d.node.dataset.held;
    if(lanesRef.current)delete lanesRef.current.dataset.dragging;
    if(d.node.hasPointerCapture(d.pointer))d.node.releasePointerCapture(d.pointer);
    highlight(undefined);
  }
  useEffect(()=>{
    if(!board)return;
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape'||(!drag.current&&!touchCancel.current))return;
      e.preventDefault();e.stopPropagation();cancel();
    }
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('blur',cancel);
      cancel();
    };
  },[board]);
  const quick=connected?quickReminder(input,now):undefined;
  const entry=quick??{text:input.trim(),memo:true};
  const capture=()=><div className="desk-capture" onMouseDown={e=>{
    if((e.target as Element).closest('button'))e.preventDefault();
    else if(e.target===e.currentTarget){e.preventDefault();field.current?.focus();}
  }}>
    <textarea rows={1} ref={field} aria-label="新待办" disabled={full} maxLength={160} autoComplete="off" value={input}
      onChange={e=>setInput(e.target.value)} placeholder={full?'已满 300 条，请清理旧任务':'记一件事，回车添加'} onKeyDown={e=>{
        if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void submit(entry);}
      }}/>
    {!full&&<VoiceCapture receive={text=>{setInput((input+text).slice(0,160));requestAnimationFrame(()=>field.current?.focus());}}/>}
    {connected&&<button type="button" title="添加带提醒的待办" aria-label="设置提醒" disabled={full} className="desk-quick-alarm" onClick={()=>edit(entry)}><Bell size={16}/>{quick&&<time>{reminderText(quick.remindAt,now)}</time>}</button>}
    <button type="button" aria-label="添加待办" disabled={full||!entry.text.trim()} onClick={()=>{void submit(entry);field.current?.focus();}}><Send size={18}/></button>
  </div>;
  const completed=deleted?.completion?tasks.find(t=>t.id===deleted.task.id&&t.done&&t.completedAt===deleted.completion):undefined;
  const undo=deleted&&(deleted.completion?!!completed:!full&&!tasks.some(t=>t.id===deleted.task.id))&&
    <button type="button" className="desk-task-undo" onClick={()=>{
      const items=tasks.filter(t=>t!==completed);
      const original=completed?{...completed,done:false,completedAt:undefined,doing:deleted.task.doing,paused:deleted.task.paused}:deleted.task;
      items.splice(deleted.index,0,original);void save(items,original.id);remember(undefined);
    }}><Undo2 size={14}/>{completed?'撤销完成':'撤销移除'}</button>;
  const progress=<span className="desk-task-progress" {...progressBarProps}>
    <i style={{background:'conic-gradient(var(--task-ok) '+(done.length/(tasks.length||1)*100)+'%,currentColor 0)'}}/>
    {done.length} / {tasks.length}
  </span>;
  const retry=sync==='offline'&&<span role="status" className="desk-retry-status">同步失败 <button type="button" className="desk-task-retry" onClick={()=>void refresh()} title="显示上次保存的清单，点击重新同步"><RefreshCw size={13}/>重试</button></span>;
  const actions=(task:DeskTask,showButton=false)=><TaskMenu showButton={showButton} task={task} actions={{
    change:patch=>{
      if(patch.done!==undefined&&patch.done!==task.done)return move(task,patch.done?'已完成':'待办');
      void save(tasks.map(t=>t.id===task.id?{...t,...patch}:t),task.id);
    },
    edit:()=>edit({...task,task}),duplicate:()=>edit({text:task.text,description:task.description,priority:task.priority}),
    remove:()=>remove(task),
  }}/>;
  const modify=(task:DeskTask)=><button type="button" className="desk-task-alarm" data-late={!!task.remindAt&&task.remindAt<=now&&!task.done}
    data-set={!!task.remindAt&&!task.done} aria-label={'编辑待办'+task.text} title="编辑待办和提醒" onClick={()=>edit({...task,task})}>
    <AlarmClock size={14}/>
  </button>;
  return <>
    {reschedule&&<WorkbenchEditor title="顺延逾期" browse close={()=>{if(!postponing)showChoices(false);}} done="" save={async()=>{}}>
      <div className="desk-reschedule">
        <p>{overdue.length} 项待办，{alarms.length} 项设有提醒。{overdue.length>alarms.length&&'未设提醒的移至今天。'}</p>
        <ul>{overdue.map(t=><li key={t.id}><span>{t.text}</span><small>{t.remindAt?'提醒':'仅日期'}</small></li>)}</ul>
        {[10,60].map(n=><button key={n} type="button" disabled={postponing||!alarms.length} onClick={()=>void handlePostpone(n)}>{n===10?'10 分钟后':'1 小时后'}提醒</button>)}
        <button type="button" disabled={postponing||!overdue.length} onClick={()=>void handlePostpone()}>移至今天，取消提醒</button>
      </div>
    </WorkbenchEditor>}
    <div className="desk-task-bar">
      <nav>
      <button type="button" className="desk-calendar-link" title="打开日历" aria-label="打开日历" onClick={calendar}><CalendarDays size={15}/></button>
      <button type="button" className="desk-open-board" onClick={()=>open(true)}><Columns3 size={14}/>看板</button>
      {native&&<a href={todoRoot} target="_blank" rel="noreferrer" title="打开 OpenTodo 完整版" aria-label="打开 OpenTodo 完整版"><ArrowUpRight size={16}/></a>}
      <button type="button" className="desk-task-add" aria-label="新增待办" aria-haspopup="dialog" disabled={full} onClick={()=>edit({...JSON.parse(drafts.get(formKey)??'{"text":""}')})}><Plus size={18}/></button></nav>
    </div>
    <div className="desk-task-tabs-row">
      <nav className="desk-task-tabs">{['全部','今天','明天','7 天','30 天'].map(key=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>select(key)}>{key}</button>)}
      </nav>
      <button type="button" className="planner-star" aria-label="只看星标" aria-pressed={starred} onClick={()=>setStarred(!starred)}><Star size={15}/></button>
    </div>
    <section ref={listRef} aria-label="任务清单" className="desk-task-list" aria-busy={sync==='saving'}
      {...hold.pointerEvents} onClickCapture={e=>{
        if(hold.suppressClick.current&&!(e.target as Element).closest('[popover]')){
          e.preventDefault();e.stopPropagation();hold.suppressClick.current=false;
        }
      }}>
      {retry||undo||(overdue.length>0&&postpone&&<button type="button" className="desk-task-postpone" disabled={postponing}
        title="把已逾期的非重复待办顺延到今天" onClick={()=>alarms.length?showChoices(true):void handlePostpone()}>{postponing?'顺延中…':`${overdue.length} 项逾期`}</button>)}
      {!shown.length&&<span className="desk-task-empty"><ListChecks size={22}/>{starred?'暂无星标事项':filter==='今天'?'今天暂无待办':filter==='明天'?'明天暂无待办':filter==='7 天'?'未来 7 天暂无待办':filter==='30 天'?'未来 30 天暂无待办':'暂无待办'}</span>}
      {shown.map(task=><div key={task.id} data-motion-key={task.id} data-priority={task.priority}
        onContextMenu={e=>{if(hold.claimContext()){e.preventDefault();e.stopPropagation();}else menu(e);}} draggable={connected} onDragStart={e=>{
          e.dataTransfer.setData('application/x-desk-task',task.id);e.dataTransfer.effectAllowed='move';e.stopPropagation();
        }}>
        <input type="checkbox" aria-label={task.text} checked={task.done} onChange={()=>move(task,task.done?'待办':'已完成')}/>
        <button type="button" className="desk-task-detail" onClick={()=>edit({...task,task})}>
          {task.priority===1&&<Star size={13} className="planner-mark" aria-label="重要"/>}
          {task.recurrence&&<Repeat2 size={13} aria-label="重复任务"/>}
          <span>{task.text}</span>
          {(task.doing||task.paused)&&<small data-paused={!!task.paused}>{laneOf(task)}</small>}
          {task.date&&!task.allDay&&!task.remindAt&&!task.done&&<time className="desk-task-time" dateTime={task.date} data-late={task.date<today||undefined} aria-label={'计划日期 '+task.date}>
            <CalendarDays className="desk-time-ico" size={12} strokeWidth={1.8} aria-hidden/>
            <span className="desk-time-text">{task.date===today?'今天':task.date===tomorrowKey?'明天':task.date.slice(5)}</span>
          </time>}
          <TaskTime task={task} now={now} filter={filter}/>
        </button>
        {actions(task)}
      </div>)}
    </section>
    {board&&<WorkbenchEditor browse title="任务看板"
      titleAction={<span className="desk-task-summary">{progress}{tasks.length&&!pending.length?'全部完成':'已完成'}</span>}
      done="" close={()=>{cancel();markLane(0);open(false);}} save={async()=>{}}>
      <section className="desk-board" onContextMenu={e=>e.stopPropagation()}>
        <div className="desk-board-tools">{capture()}{retry||undo}</div>
        <nav className="desk-lane-tabs" aria-label="跳到任务列">
          {lanes.map((lane,i)=><button type="button" key={lane} aria-pressed={i===laneIndex} onClick={()=>{
            const row=lanesRef.current!;
            row.scrollTo({left:row.children[i].getBoundingClientRect().left-row.getBoundingClientRect().left+row.scrollLeft,
              behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
          }}>{lane} <span>{tasks.filter(t=>laneOf(t)===lane).length}</span></button>)}
        </nav>
        <div className="desk-lanes" ref={lanesRef} onScroll={e=>{
          const row=e.currentTarget;
          const step=(row.children[1] as HTMLElement).offsetLeft-(row.children[0] as HTMLElement).offsetLeft;
          if(step>0)markLane(Math.max(0,Math.min(lanes.length-1,Math.round(row.scrollLeft/step))));
        }}>
          {lanes.map(lane=>{
            const entries=tasks.filter(t=>laneOf(t)===lane);
            const target=over?.lane===lane;
            return <section key={lane} data-lane={lane} data-over={target} aria-label={lane} data-append={target&&!over.before}>
              <h3>{lane}<span>{entries.length}</span></h3>
              {!entries.length&&<small>{target?'松开放在这里':'拖到这里'}</small>}
              {entries.map(task=><article key={task.id} onContextMenu={e=>{if(touchCancel.current)e.preventDefault();else menu(e);}}
                onClick={e=>{if(performance.now()>ignoreClick.current&&!(e.target as Element).closest('footer'))edit({...task,task});}} data-task={task.id} data-before={over?.before===task.id} onPointerDown={e=>{
                if(e.pointerType==='touch'||!e.isPrimary||e.button!==0||(e.target as Element).closest('button,select'))return;
                // Keep the lanes under the pointer until the drop position is resolved.
                if(document.activeElement===field.current)e.preventDefault();
                const node=e.currentTarget;
                node.setPointerCapture(e.pointerId);
                drag.current={node,pointer:e.pointerId,x:e.clientX,y:e.clientY};
              }} onPointerMove={e=>{
                const d=drag.current;
                if(!d||d.pointer!==e.pointerId||d.node!==e.currentTarget)return;
                const dx=e.clientX-d.x,dy=e.clientY-d.y;
                if(!d.ghost&&Math.hypot(dx,dy)<5)return;
                d.ghost??=liftCard(d.node,lanesRef.current!);
                d.ghost.style.translate=dx+'px '+dy+'px';
                d.preview=targetAt(e,d.node);highlight(d.preview);
              }} onLostPointerCapture={e=>{if(e.pointerType!=="touch")cancel();}} onPointerCancel={e=>{if(e.pointerType!=="touch")cancel();}} onPointerUp={e=>{
                if(e.pointerId!==drag.current?.pointer)return;
                if(drag.current.ghost)ignoreClick.current=performance.now()+350;
                const target=drag.current.ghost&&drag.current.preview;
                cancel();
                if(target){field.current?.blur();move(task,target.lane,target.before,true);}
              }}>
                <div><GripVertical size={15}/>{task.done?<s>{task.text}</s>:task.text}</div>
                <TaskTime task={task} now={now}/>
                <footer>
                  <span className="desk-task-status">
                    <ArrowRightLeft size={14}/>
                    <ChoiceField compact label={'进度 · '+task.text} value={lane} onChange={key=>move(task,key as Lane)}
                      options={lanes.map(name=>[name,name])}/>
                  </span>
                  {modify(task)}{actions(task,true)}
                </footer>
              </article>)}
            </section>;
          })}
        </div>
      </section>
    </WorkbenchEditor>}
    {draft&&<TaskEditor view={view} tasks={tasks} finishSplit={()=>{
      const source=draft.task;
      if(!source){if(!board)drafts.delete(formKey);return;}
      if(JSON.stringify(source)===JSON.stringify(tasks.find(t=>t.id===source.id)))remove(source);
    }} addReminder={async item=>{
      if(full){showSiteToast({type:'error',text:'待办数量已达上限'});return false;}
      return save([item,...tasks],item.id);
    }} refresh={refresh} remember={!draft.task&&!board?(text,description)=>drafts.set(formKey,JSON.stringify({text,description})):undefined} draft={draft} connected={connected} close={()=>edit(undefined)} save={submit}/>}
  </>;
}
