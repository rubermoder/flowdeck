import {useEffect,useRef,useState} from 'react';
import {X,Info,CheckCircle2,TriangleAlert,CircleX} from 'lucide-react';
import './site-toast.css';
import {noticeActionTone} from './noticeAction';
type Notice={id?:string;actions?:{label:string;run:()=>void}[];type?:'info'|'success'|'warning'|'error';kind?:'completion';text:string;title?:string;holdMs?:number;action?:{label:string;run:()=>void}};
export function showSiteToast(notice:Notice){window.dispatchEvent(new CustomEvent('site-toast',{detail:notice}));}
export function clearSiteToast(kind:string){window.dispatchEvent(new CustomEvent('site-toast-clear',{detail:kind}));}
export { SiteToast as SiteToastHost };
export default function SiteToast(){
 const surface=useRef<HTMLDivElement>(null),serial=useRef(0);
 const [closing,setClosing]=useState(false);
 const [notice,setNotice]=useState<Notice|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const pause=()=>clearTimeout(timer.current);
 const dismiss=()=>{pause();if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)setClosing(true);else setNotice(null);};
 const expire=()=>{pause();if(!closing&&!surface.current?.matches(':hover,:focus-within'))timer.current=setTimeout(dismiss,notice?.holdMs??4000);};
 useEffect(()=>{const show=(event:Event)=>{const value=(event as CustomEvent<Notice>).detail;if(value?.text){pause();serial.current++;setClosing(false);setNotice({...value});}};const clear=(event:Event)=>setNotice(value=>value?.kind===(event as CustomEvent).detail||value?.id===(event as CustomEvent).detail?null:value);window.addEventListener('site-toast',show);window.addEventListener('site-toast-clear',clear);return()=>{pause();window.removeEventListener('site-toast',show);window.removeEventListener('site-toast-clear',clear);};},[]);
 useEffect(()=>{if(notice){surface.current?.showPopover();expire();}return pause;},[notice]);
 useEffect(()=>{if(!closing)return;const motion=window.matchMedia('(prefers-reduced-motion: reduce)'),finish=()=>{if(motion.matches)setNotice(null);};finish();motion.addEventListener('change',finish);return()=>motion.removeEventListener('change',finish);},[closing]);
 const type=notice?.type&&['success','warning','error'].includes(notice.type)?notice.type:'info';
 const Icon={info:Info,success:CheckCircle2,warning:TriangleAlert,error:CircleX}[type];
 return notice&&<div key={serial.current} ref={surface} data-notice-type={notice.kind==='completion'?undefined:type} data-closing={closing||undefined} onAnimationEnd={event=>{if(closing&&event.target===event.currentTarget)setNotice(null);}} popover="manual" className={`site-toast${notice.kind==='completion'?' site-toast-completion':''}`} role={notice.kind!=='completion'&&type==='error'?'alert':'status'} onMouseEnter={pause} onMouseLeave={expire} onFocus={pause} onBlur={expire}>{notice.kind==='completion'?<><button className="site-toast-preview" aria-label={notice.action?.label||'打开'} onClick={()=>{pause();setNotice(null);notice.action?.run();}}><img src="/favicon.svg" alt="FlowDeck" width={32} height={32} loading="lazy" decoding="async"/><span className="site-toast-copy"><strong>{notice.title||'回复已完成'}</strong><span>{notice.text}</span></span></button><button className="site-toast-close" aria-label="关闭结果提示" onClick={dismiss}><X size={16}/></button></>:<><Icon className="site-toast-icon" size={16} aria-hidden="true"/><span className="site-toast-message">{notice.text}</span>{(notice.actions??(notice.action?[notice.action]:[])).map((action,index)=><button key={index} data-notice-action={noticeActionTone(action.label)} onClick={()=>{pause();setNotice(null);action.run();}}>{action.label}</button>)}</>}</div>;
}
