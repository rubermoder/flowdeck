import {lazy,Suspense,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {CalendarDays,ChevronDown} from 'lucide-react';
import {lunarLabel} from '../server/task-cycle.mjs';
import {useFieldMenu} from './useFieldMenu';

const loadPanels=()=>import('./WorkbenchFieldPanels');
const Options=lazy(()=>loadPanels().then(m=>({default:m.Options})));
const DatePanel=lazy(()=>loadPanels().then(m=>({default:m.DatePanel})));
const TaskTimePanel=lazy(()=>loadPanels().then(m=>({default:m.TaskTimePanel})));

const ColorPanel=lazy(()=>import('./WorkbenchColorPanel'));

export function ColorChoice({label,value,onChange,mini=false}:{label:string;value:string;onChange:(hex:string)=>void;mini?:boolean}){
  return <Field label={label} text={value} color compact={mini}>
    {close=><ColorPanel {...{label,value,onChange,close}}/>}
  </Field>;
}

export function Field({label,text,content,date,panelWidth,compact,color,disabled,labelIcon,labelHint,labelClass,children}:{
  label:string;text:string;content?:ReactNode;disabled?:boolean;labelIcon?:ReactNode;labelHint?:string;labelClass?:string;color?:boolean;date?:boolean;panelWidth?:number;compact?:boolean;children:(close:()=>void)=>ReactNode
}){
  const {trigger,panel,menu}=useFieldMenu();
  const anchor=useRef<HTMLButtonElement>(null);
  const [parent,setParent]=useState<Element|null>(null);
  const open=trigger['aria-expanded'];
  useLayoutEffect(()=>setParent(anchor.current!.closest('.desk-field-popup,dialog')),[]);
  useLayoutEffect(()=>{
    if(!open)return;
    const button=anchor.current!,popup=menu.current!;
    function place(){
      const rect=button.getBoundingClientRect();
      const targetWidth=panelWidth??(color?276:date?Math.max(310,rect.width):Math.max(144,rect.width));
      popup.style.width=Math.min(targetWidth,innerWidth-16)+'px';
      const {offsetWidth:w,offsetHeight:h}=popup;
      const below=innerHeight-rect.bottom-14;
      const top=h<=below||below>=rect.top-14?rect.bottom+6:rect.top-h-6;
      popup.style.left=Math.max(8,Math.min(color?rect.right-w:rect.left,innerWidth-w-8))+'px';
      popup.style.top=Math.max(8,Math.min(top,innerHeight-h-8))+'px';
    }
    place();
    const observer=new ResizeObserver(place);
    observer.observe(popup);
    // A scroll event queued while revealing the trigger can arrive after opening.
    const start=button.getBoundingClientRect();
    const scroll=(event:Event)=>{
      if(popup.contains(event.target as Node))return;
      const rect=button.getBoundingClientRect();
      if(date&&rect.top>=0&&rect.bottom<=innerHeight){place();return;}
      if(Math.abs(rect.top-start.top)>1||Math.abs(rect.left-start.left)>1)popup.hidePopover();
    };
    window.addEventListener('resize',place);
    parent?.addEventListener('scroll',scroll,true);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',place);
      parent?.removeEventListener('scroll',scroll,true);
    };
  },[open,parent,date,color,menu,panelWidth]);
  function close(){
    menu.current?.hidePopover();
    anchor.current?.focus({preventScroll:true});
  }
  const button=<button type="button" ref={anchor} disabled={disabled} {...trigger}
    onPointerEnter={e=>{if(!color&&!disabled&&e.pointerType==='mouse')void loadPanels().catch(()=>{});}}
    popoverTarget={panel.id}
    className={color?'desk-color-button':compact?'desk-compact-choice':'desk-choice'} aria-label={label}
    aria-haspopup={date||color||panelWidth?'dialog':'listbox'}>
    {color?<><span className="desk-spectrum"><span style={{background:text}}/></span>
      {!compact&&<>{text.toUpperCase()}<ChevronDown size={14}/></>}</>:<>
      {content??<span data-placeholder={!text||undefined}>{text||(label==='事项时间'?'不选时间':'选择日期和时间')}</span>}
      {date?<CalendarDays size={16}/>:<ChevronDown size={15}/>}
    </>}
  </button>;
  return <>
    {color&&!compact?<div className="desk-check">{label}{button}</div>:compact?button:<label className={labelClass}>{labelIcon||labelHint?<span className="desk-choice-heading">{labelIcon}{label}{labelHint&&<small>{labelHint}</small>}</span>:label}{button}</label>}
    {parent&&createPortal(<div {...panel} popover="auto" className="desk-field-popup" role={date||color||panelWidth?'dialog':undefined}
      aria-label={date||color||panelWidth?label:undefined} onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
      }}>{open&&<Suspense fallback={<span className="pending-status" role="status">加载中…</span>}>{children(close)}</Suspense>}</div>,parent)}
  </>;
}

export type Choice=readonly [string,string];
export function ChoiceField({label,name,value,options,compact,onChange,disabled,labelIcon,labelHint,labelClass}:{
  label:string;disabled?:boolean;labelIcon?:ReactNode;labelHint?:string;labelClass?:string;name?:string;value:string;options:readonly Choice[];compact?:boolean;onChange?:(key:string)=>void
}){
  const [local,setLocal]=useState(value);
  const selected=onChange?value:local;
  const current=options.find(([key])=>key===selected)??options[0];
  if(!current)return null;
  return <>
    {name&&<input type="hidden" name={name} value={current[0]}/>}
    <Field label={label} text={current[1]} compact={compact} disabled={disabled} labelIcon={labelIcon} labelHint={labelHint} labelClass={labelClass}>{close=>
      <Options label={label} options={options} value={current[0]} change={onChange??setLocal} close={close}/>}
    </Field>
  </>;
}

export type DateProps={lunar?:boolean;onCalendar?:(lunar:boolean)=>void;onClear?:()=>void;onDay?:(date:string,allDay:boolean)=>void;onEnd?:(start:string)=>void;dayOnly?:boolean;shortcuts?:[string,string][];label:string;value:string;allDay?:boolean;fixedDay?:string;zone?:string;onChange:(value:string)=>void};
export function DateField(props:DateProps){
  const date=props.value.slice(0,10)||props.fixedDay;
  return <Field label={props.label} panelWidth={props.onCalendar&&!props.fixedDay?408:undefined} text={props.lunar&&date?'农历'+lunarLabel(date)+(props.value.slice(11)?' '+props.value.slice(11):props.dayOnly?' 全天':''):props.fixedDay?(props.value.slice(11)|| (props.dayOnly?'全天':'选择事项时间')):props.value.replace('T',' ')+(props.dayOnly?' 全天':'')} date>{close=>
    <DatePanel {...props} close={close}/>}
  </Field>;
}

export type TaskTimeMode='none'|'allDay'|'single'|'range';
export type TaskTimeValue={
  mode:TaskTimeMode;
  date:string;      // YYYY-MM-DD (used by allDay, or fallback date)
  endDate:string;   // YYYY-MM-DD (used by multi-day allDay; empty or === date for single day)
  start:string;     // YYYY-MM-DDTHH:mm (used by single & range)
  end:string;       // YYYY-MM-DDTHH:mm (used by range)
  lunar:boolean;
};
export type TaskTimeProps={
  label?:string;
  value:TaskTimeValue;
  fixedDay?:string;
  shortcuts?:[string,string][];
  onChange:(next:TaskTimeValue)=>void;
};

function shortDate(day:string,lunar:boolean){
  if(!day)return '';
  if(lunar)return '农历'+lunarLabel(day);
  const nowYear=String(new Date().getFullYear());
  return day.startsWith(nowYear+'-')?day.slice(5):day;
}
export function TaskTimeField({label='事项时间',value,fixedDay,shortcuts,onChange}:TaskTimeProps){
  const {mode,date,endDate,start,end,lunar}=value;
  let main='';
  if(mode==='none'){
    main='';
  }else if(mode==='allDay'){
    const d=date||fixedDay||'';
    const e=endDate&&endDate>d?endDate:'';
    main=e?`${shortDate(d,lunar)} – ${shortDate(e,lunar)}`:shortDate(d,lunar);
  }else if(mode==='single'){
    const d=start.slice(0,10)||fixedDay||'';
    const t=start.slice(11,16);
    main=fixedDay?(t||'选择时刻'):`${shortDate(d,lunar)} ${t}`.trim();
  }else{
    const sd=start.slice(0,10),st=start.slice(11,16);
    const ed=end.slice(0,10),et=end.slice(11,16);
    if(sd&&ed&&sd===ed){
      main=fixedDay?`${st} – ${et}`:`${shortDate(sd,lunar)} ${st} – ${et}`;
    }else{
      main=`${shortDate(sd,lunar)} ${st} – ${shortDate(ed,lunar)} ${et}`;
    }
  }
  const content=<span className="desk-time-summary" data-placeholder={!main||undefined}>
    <span>{main||'不选时间'}</span>
  </span>;
  return <Field label={label} text={main} content={content} panelWidth={396}>{close=>
    <TaskTimePanel value={value} fixedDay={fixedDay} shortcuts={shortcuts} onChange={onChange} close={close}/>}
  </Field>;
}
