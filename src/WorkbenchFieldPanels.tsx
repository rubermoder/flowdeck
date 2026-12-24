import {Solar} from 'lunar-typescript';
import {MonthGrid,useMonthDays} from './WorkbenchMonth';
import {useState,useRef,useLayoutEffect,useEffect} from 'react';
import type {Choice,DateProps,TaskTimeProps,TaskTimeValue} from './WorkbenchFields';
import {ArrowRight,Check,ChevronDown,ChevronLeft,ChevronRight,Moon,Sun,X} from 'lucide-react';
import {Button,Calendar,CalendarCell,CalendarGrid,DateInput,DateSegment,Heading,I18nProvider,ListBox,ListBoxItem,TimeField} from 'react-aria-components';
import {getLocalTimeZone,parseDate,parseTime,today,type Time} from '@internationalized/date';

export function Options({label,options,value,change,close}:{
  label:string;options:readonly Choice[];value:string;change:(key:string)=>void;close:()=>void
}){
  return <ListBox aria-label={label} autoFocus selectionMode="single" disallowEmptySelection
    selectedKeys={['v:'+value]} onSelectionChange={keys=>{
      if(keys==='all'||!keys.size)return;
      const id=[...keys][0];
      const key=String(id).slice(2);
      close();
      if(key!==value)change(key);
    }}>
    {options.map(([key,title])=><ListBoxItem key={key} id={'v:'+key} textValue={title} onPress={key===value?close:undefined}>
      {title}{key===value&&<Check size={16}/>}
    </ListBoxItem>)}
  </ListBox>;
}

function lunarOf(day:string){
  const [y,m,d]=day.split('-').map(Number);
  return Solar.fromYmd(y,m,d).getLunar();
}

function TaskMonth({value,rangeEnd,select,calToggle}:{value:string;rangeEnd?:string;select:(day:string)=>void;calToggle?:React.ReactNode}){
  const [cursor,move]=useState(()=>parseDate(value));
  const days=useMonthDays(cursor.year,cursor.month-1);
  const root=useRef<HTMLDivElement>(null);
  const focus=useRef(false);
  useLayoutEffect(()=>{
    if(focus.current)root.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus({preventScroll:true});
    focus.current=false;
  },[cursor]);
  const hasRange=!!rangeEnd&&rangeEnd>value;
  return <div ref={root}>
    <div className="desk-month-nav ttp-month-nav">
      <div className="ttp-month-controls">
        <button type="button" aria-label="上个月" onClick={()=>move(cursor.subtract({months:1}))}><ChevronLeft size={16}/></button>
        <h2 aria-live="polite">{cursor.year} 年 {cursor.month} 月</h2>
        <button type="button" aria-label="下个月" onClick={()=>move(cursor.add({months:1}))}><ChevronRight size={16}/></button>
      </div>
      {calToggle}
    </div>
    <MonthGrid days={days} cell={date=>{
      const isStart=date===value;
      const isEnd=hasRange&&date===rangeEnd;
      const inRange=hasRange&&date>value&&date<rangeEnd!;
      return {
        'aria-pressed':isStart||isEnd,
        'data-range-start':hasRange&&isStart||undefined,
        'data-range-end':isEnd||undefined,
        'data-in-range':inRange||undefined,
        tabIndex:date===cursor.toString()?0:-1,
        onClick:()=>{move(parseDate(date));select(date);},
        onKeyDown:e=>{
          const delta:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
          if(!delta[e.key]&&e.key!=='PageDown'&&e.key!=='PageUp')return;
          e.preventDefault();
          focus.current=true;
          move(cursor.add(delta[e.key]?{days:delta[e.key]}:{months:e.key==='PageUp'?-1:1}));
        }
      };
    }}/>
  </div>;
}

export function DatePanel({lunar=false,onCalendar,onClear,onDay,onEnd,shortcuts,value,fixedDay,allDay,onChange,close,label,zone=getLocalTimeZone()}:DateProps&{close:()=>void}){
  const [day,clock]=(value||fixedDay||'').split('T');
  const [date,pick]=useState(()=>day?parseDate(day):today(zone));
  const [time,setTime]=useState<Time|null>(()=>parseTime(clock||'09:00'));
  const [revision,reset]=useState(0);
  const [useLunar,switchTo]=useState(lunar);
  const selected=onCalendar?lunarOf(date.toString()):null;
  function commit(){if(useLunar!==lunar)onCalendar?.(useLunar);close();}
  return <I18nProvider locale="zh-CN">
    {selected&&<div className="calendar-mode cycle-buttons" role="group" aria-label="历法">
      <button type="button" aria-pressed={!useLunar} onClick={()=>switchTo(false)}><Sun aria-hidden="true" size={16}/>公历</button>
      <button type="button" aria-pressed={useLunar} onClick={()=>switchTo(true)}><Moon aria-hidden="true" size={16}/>农历</button>
    </div>}
    {fixedDay?(!selected&&<strong>{fixedDay}</strong>):selected?<TaskMonth key={revision} value={date.toString()} select={v=>pick(parseDate(v))}/>:<Calendar aria-label={label} autoFocus value={date} onChange={pick}>
      <div className="desk-month-nav">
        <Button slot="previous" aria-label="上个月"><ChevronLeft size={17}/></Button>
        <Heading/>
        <Button slot="next" aria-label="下个月"><ChevronRight size={17}/></Button>
      </div>
      <CalendarGrid>{day=><CalendarCell date={day}/>}</CalendarGrid>
    </Calendar>}
    {selected&&<div className="calendar-match"><span data-primary={!useLunar}>公历 {date.toString()}</span> · <span data-primary={useLunar}>农历 {selected.getYear()}年{selected.getMonthInChinese()}月{selected.getDayInChinese()}</span></div>}
    {shortcuts&&<div className="planner-shortcuts">{shortcuts.map(([name,v])=><button type="button" key={name} onClick={()=>{onChange(v);commit();}}>{name}</button>)}</div>}
    {(onDay||onClear)&&<div className="planner-shortcuts planner-actions">
      {onDay&&<>
      <button type="button" onClick={()=>{onDay(date.toString(),false);commit();}}>仅日期</button>
      <button type="button" onClick={()=>{onDay(date.toString(),true);commit();}}>全天</button>
      {onEnd&&<button type="button" disabled={!time} onClick={()=>{onEnd(date.toString()+'T'+time!.toString().slice(0,5));commit();}}>＋ 结束时间</button>}
      </>}
      {onClear&&<button type="button" onClick={()=>{onClear();close();}}>{onDay?'清除时间':'清除结束时间'}</button>}
    </div>}
    <div className="desk-date-actions">
      {!fixedDay&&<button type="button" onClick={()=>{pick(today(zone));reset(n=>n+1)}}>今天</button>}
      {!allDay&&<TimeField aria-label="时间" hourCycle={24} value={time} onChange={setTime}>
        <DateInput>{segment=><DateSegment segment={segment}/>}</DateInput>
      </TimeField>}
      <button type="button" disabled={!allDay&&!time} onClick={()=>{
        onChange(date.toString()+(allDay?'':'T'+time!.toString().slice(0,5)));
        commit();
      }}>确定</button>
    </div>
  </I18nProvider>;
}

const TIME_SLOTS=Array.from({length:48},(_,i)=>{
  const h=String(Math.floor(i/2)).padStart(2,'0');
  const m=i%2?'30':'00';
  return `${h}:${m}`;
});

function pad2(n:number){return String(n).padStart(2,'0');}
function localWall(ms:number){
  const d=new Date(ms);
  return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function parseClockInput(raw:string):string|null{
  const s=raw.trim().replace(/[：.．]/g,':');
  if(!s)return '';
  let h=-1,m=-1;
  const colon=/^(\d{1,2}):(\d{1,2})$/.exec(s);
  if(colon){h=Number(colon[1]);m=Number(colon[2]);}
  else if(/^\d{3,4}$/.test(s)){
    const padded=s.length===3?'0'+s:s;
    h=Number(padded.slice(0,2));m=Number(padded.slice(2,4));
  }else if(/^\d{1,2}$/.test(s)){
    h=Number(s);m=0;
  }
  if(h>=0&&h<=23&&m>=0&&m<=59)return `${pad2(h)}:${pad2(m)}`;
  return null;
}
function shiftDateTime(day:string,clock:string,deltaMinutes:number){
  const ms=+new Date(`${day}T${clock}`);
  const next=localWall(ms+deltaMinutes*60000);
  return {day:next.slice(0,10),clock:next.slice(11,16)};
}
function formatDuration(minutes:number){
  if(minutes<=0)return '';
  const days=Math.floor(minutes/1440),rem=minutes%1440;
  const hrs=Math.floor(rem/60),mins=rem%60;
  return [days?days+' 天':'',hrs?hrs+' 小时':'',mins?mins+' 分':''].filter(Boolean).join(' ');
}

function TimeSelectBox({title,dayLabel,value,scrollHint,open,onOpenChange,onChange}:{
  title:string;dayLabel:string;value:string;scrollHint?:string;open:boolean;onOpenChange:(v:boolean)=>void;onChange:(clock:string)=>void;
}){
  const [text,setText]=useState(value);
  const [drop,setDrop]=useState<{dir:'up'|'down';maxH:number}>({dir:'up',maxH:208});
  const wrap=useRef<HTMLDivElement>(null);
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{setText(value);},[value]);
  useEffect(()=>{
    if(!open)return;
    const onDown=(e:MouseEvent)=>{
      const t=e.target as Node;
      if(!wrap.current?.contains(t)&&!list.current?.contains(t))onOpenChange(false);
    };
    document.addEventListener('mousedown',onDown);
    return ()=>document.removeEventListener('mousedown',onDown);
  },[open,onOpenChange]);
  useLayoutEffect(()=>{
    if(!open||!wrap.current)return;
    const boxRect=wrap.current.getBoundingClientRect();
    const above=Math.floor(boxRect.top-14);
    const below=Math.floor(window.innerHeight-boxRect.bottom-14);
    if(above>=140||above>=below)setDrop({dir:'up',maxH:Math.min(208,Math.max(120,above))});
    else setDrop({dir:'down',maxH:Math.min(208,Math.max(120,below))});
  },[open]);
  useLayoutEffect(()=>{
    if(!open||!list.current)return;
    const target=value||scrollHint||'09:00';
    const match=list.current.querySelector<HTMLElement>(`[data-slot="${target}"]`)
      ??list.current.querySelector<HTMLElement>(`[data-slot="${target.slice(0,2)}:00"]`);
    if(match)list.current.scrollTop=Math.max(0,match.offsetTop-list.current.clientHeight/2+match.clientHeight/2);
  },[open,value,scrollHint,drop.dir]);

  return <div className="ttp-time-box" ref={wrap}>
    <span className="ttp-box-caption">{title}<em>{dayLabel}</em></span>
    <div className="ttp-clock-pill" data-open={open||undefined} data-dir={open?drop.dir:undefined} data-filled={!!value||undefined}>
      <input
        type="text"
        inputMode="numeric"
        aria-label={title}
        className="ttp-clock-input"
        value={text}
        maxLength={5}
        placeholder="--:--"
        onFocus={e=>{e.currentTarget.select();onOpenChange(true);}}
        onClick={()=>onOpenChange(true)}
        onChange={e=>{
          const v=e.target.value;
          setText(v);
          if(!v.trim()){onChange('');return;}
          const parsed=/^(\d{1,2})[:：.．](\d{2})$/.test(v)||/^\d{4}$/.test(v)?parseClockInput(v):null;
          if(parsed)onChange(parsed);
        }}
        onBlur={()=>{
          const parsed=parseClockInput(text);
          if(parsed!==null){setText(parsed);onChange(parsed);}
          else setText(value);
        }}
        onKeyDown={e=>{
          if(e.key==='Enter'){
            e.preventDefault();
            const parsed=parseClockInput(text);
            if(parsed!==null){setText(parsed);onChange(parsed);}
            onOpenChange(false);
          }else if(e.key==='Escape'){
            e.stopPropagation();
            onOpenChange(false);
          }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
            e.preventDefault();
            const [h,m]=(value||'09:00').split(':').map(Number);
            const total=((h*60+m)+(e.key==='ArrowUp'?15:-15)+1440)%1440;
            const next=`${pad2(Math.floor(total/60))}:${pad2(total%60)}`;
            setText(next);onChange(next);
          }
        }}
      />
      {value
        ?<button type="button" className="ttp-clock-clear" aria-label={'清除'+title} onMouseDown={e=>e.preventDefault()} onClick={()=>{setText('');onChange('');onOpenChange(false);}}><X size={12}/></button>
        :<button type="button" className="ttp-clock-caret" aria-label={'选择'+title} onMouseDown={e=>e.preventDefault()} onClick={()=>onOpenChange(!open)}><ChevronDown size={14}/></button>}
    </div>
    {open&&<div className="ttp-slot-menu" data-drop={drop.dir} style={{maxHeight:drop.maxH}} ref={list} role="listbox" aria-label={title+'列表'}>
      {TIME_SLOTS.map(slot=><button key={slot} type="button" role="option" data-slot={slot} aria-selected={slot===value}
        onMouseDown={e=>e.preventDefault()}
        onClick={()=>{setText(slot);onChange(slot);onOpenChange(false);}}>
        <span>{slot}</span>{slot===value&&<Check size={15} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>;
}

export function TaskTimePanel({value,fixedDay,onChange,close}:TaskTimeProps&{close:()=>void}){
  const zone=getLocalTimeZone();
  const todayStr=today(zone).toString();
  const initStartDay=fixedDay||(value.start?value.start.slice(0,10):value.date)||todayStr;
  const initEndDay=fixedDay||(value.end?value.end.slice(0,10):value.endDate)||initStartDay;
  const initStartClock=value.mode==='single'||value.mode==='range'?value.start.slice(11,16):'';
  const initEndClock=value.mode==='range'?value.end.slice(11,16):'';

  const [useLunar,setLunar]=useState(value.lunar);
  const [startDay,setStartDay]=useState(initStartDay);
  const [endDay,setEndDay]=useState(initEndDay>=initStartDay?initEndDay:initStartDay);
  const [rangeStep,setRangeStep]=useState<'idle'|'pickingEnd'>('idle');
  const [startClock,setStartClock]=useState(initStartClock);
  const [endClock,setEndClock]=useState(initEndClock);
  const [openMenu,setOpenMenu]=useState<null|'start'|'end'>(null);
  const [revision,reset]=useState(0);

  const hasStart=!!startClock;
  const hasEnd=!!endClock;
  const derivedMode=hasStart&&hasEnd?'range':hasStart?'single':'allDay';
  const rangeMinutes=hasStart&&hasEnd?Math.round((+new Date(`${endDay}T${endClock}`)- +new Date(`${startDay}T${startClock}`))/60000):0;
  const missingStart=!hasStart&&hasEnd;
  const invalidRange=hasStart&&hasEnd&&(rangeMinutes<=0||rangeMinutes>525600);
  const activeLunar=lunarOf(startDay);

  function selectCalendarDay(nextDay:string){
    setOpenMenu(null);
    if(rangeStep==='idle'){
      setStartDay(nextDay);
      setEndDay(nextDay);
      setRangeStep('pickingEnd');
    }else if(nextDay===startDay){
      setEndDay(nextDay);
      setRangeStep('idle');
    }else if(nextDay>startDay){
      setEndDay(nextDay);
      setRangeStep('idle');
    }else{
      setEndDay(startDay);
      setStartDay(nextDay);
      setRangeStep('idle');
    }
  }

  function updateStartClock(next:string){
    if(!next){
      setStartClock('');
      setEndClock('');
      return;
    }
    if(startClock&&endClock){
      const prevDur=Math.round((+new Date(`${endDay}T${endClock}`)- +new Date(`${startDay}T${startClock}`))/60000);
      if(prevDur>0){
        const shifted=shiftDateTime(startDay,next,prevDur);
        if(!fixedDay)setEndDay(shifted.day);
        setEndClock(shifted.clock);
      }
    }
    setStartClock(next);
  }

  function commit(clearAll=false){
    if(clearAll){
      onChange({mode:'none',date:'',endDate:'',start:'',end:'',lunar:useLunar});
      close();
      return;
    }
    if(missingStart||invalidRange)return;
    if(derivedMode==='allDay'){
      onChange({mode:'allDay',date:startDay,endDate:endDay>startDay?endDay:'',start:'',end:'',lunar:useLunar});
    }else if(derivedMode==='single'){
      onChange({mode:'single',date:startDay,endDate:'',start:`${startDay}T${startClock}`,end:'',lunar:useLunar});
    }else{
      onChange({mode:'range',date:startDay,endDate:endDay,start:`${startDay}T${startClock}`,end:`${endDay}T${endClock}`,lunar:useLunar});
    }
    close();
  }

  const calToggle=<div className="ttp-cal-toggle" role="group" aria-label="历法">
    <button type="button" aria-pressed={!useLunar} title="公历" onClick={()=>setLunar(false)}><Sun size={13}/>公历</button>
    <button type="button" aria-pressed={useLunar} title="农历" onClick={()=>setLunar(true)}><Moon size={13}/>农历</button>
  </div>;

  const statusText=missingStart?'请填开始时间'
    :invalidRange?'结束须晚于开始'
    :derivedMode==='range'?formatDuration(rangeMinutes)
    :'';

  return <I18nProvider locale="zh-CN">
    <div className="ttp-shell">
      {fixedDay
        ?<div className="ttp-fixed-head"><strong>{fixedDay}</strong>{calToggle}</div>
        :<div className="ttp-month-wrap">
          <TaskMonth key={revision} value={startDay} rangeEnd={endDay>startDay?endDay:undefined} select={selectCalendarDay} calToggle={calToggle}/>
        </div>}

      <div className="ttp-lunar-line">
        {endDay>startDay
          ?<span data-primary="true">{startDay.slice(5)} 至 {endDay.slice(5)}</span>
          :<><span data-primary={!useLunar}>{startDay}</span> · <span data-primary={useLunar}>农历 {activeLunar.getMonthInChinese()}月{activeLunar.getDayInChinese()}</span></>}
      </div>

      <div className="ttp-range-bar">
        <TimeSelectBox title="开始时间" dayLabel={startDay.slice(5)} value={startClock} open={openMenu==='start'} onOpenChange={v=>setOpenMenu(cur=>v?'start':cur==='start'?null:cur)} onChange={updateStartClock}/>
        <ArrowRight size={14} className="ttp-range-arrow" aria-hidden="true"/>
        <TimeSelectBox title="结束时间" dayLabel={endDay.slice(5)} value={endClock} scrollHint={startClock?shiftDateTime(startDay,startClock,60).clock:undefined} open={openMenu==='end'} onOpenChange={v=>setOpenMenu(cur=>v?'end':cur==='end'?null:cur)} onChange={setEndClock}/>
      </div>

      <div className="ttp-footer">
        <div className="ttp-footer-left">
          {!fixedDay&&<button type="button" className="ttp-today-btn" onClick={()=>{
            setStartDay(todayStr);setEndDay(todayStr);setRangeStep('idle');reset(n=>n+1);
          }}>今天</button>}
          {!fixedDay&&value.mode!=='none'&&<button type="button" className="ttp-clear-btn" onClick={()=>commit(true)}>清除</button>}
        </div>
        <span className={missingStart||invalidRange?'ttp-error':'ttp-duration-hint'} role={missingStart||invalidRange?'alert':undefined}>{statusText}</span>
        <button type="button" className="ttp-confirm-btn" disabled={missingStart||invalidRange} onClick={()=>commit(false)}>确定</button>
      </div>
    </div>
  </I18nProvider>;
}
