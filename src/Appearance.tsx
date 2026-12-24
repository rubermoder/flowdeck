import {createContext,useContext,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {Sun,Moon,Monitor,Check} from 'lucide-react';
import './appearance.css';
import {prepareAppearanceTransition,transitionAppearance} from './appearanceTransition';
import {HeaderDropdown,HeaderDropdownBackdrop} from './HeaderDropdown';
export type Appearance='system'|'light'|'dark';
const key='deskflow-appearance';
const valid=(value:unknown):value is Appearance=>value==='system'||value==='light'||value==='dark';
function stored():Appearance{try{const value=localStorage.getItem(key);return valid(value)?value:'system';}catch{return 'system';}}
const system=matchMedia('(prefers-color-scheme: dark)');
function apply(mode:Appearance){const resolved=mode==='system'?(system.matches?'dark':'light'):mode;document.documentElement.dataset.appearance=resolved;document.documentElement.dataset.appearancePreference=mode;document.documentElement.style.colorScheme=resolved;document.documentElement.style.backgroundColor=resolved==='dark'?'#151a22':'#fbfaf8';document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content','black-translucent');document.querySelector('meta[name="theme-color"]')?.setAttribute('content',resolved==='dark'?'#151a22':'#fbfaf8');return resolved;}
apply(stored());
const Context=createContext<{mode:Appearance;resolved:'light'|'dark';choose:(mode:Appearance)=>void}>({mode:'system',resolved:'light',choose:()=>{}});
export function AppearanceProvider({children}:{children:ReactNode}){
 useEffect(prepareAppearanceTransition,[]);
 const [mode,setMode]=useState(stored),[resolved,setResolved]=useState(()=>apply(mode));
 useEffect(()=>{const update=()=>setResolved(apply(mode));update();system.addEventListener('change',update);return()=>system.removeEventListener('change',update);},[mode]);
 useEffect(()=>{const sync=(event:StorageEvent)=>{if(event.key===key||event.key===null)setMode(stored());};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
 const choose=(next:Appearance)=>{
  try{localStorage.setItem(key,next);}catch{/* Keep this visit usable without persistent storage. */}
  const nextResolved=next==='system'?(system.matches?'dark':'light'):next;
  transitionAppearance(()=>{setResolved(apply(next));setMode(next);},resolved!==nextResolved);
 };
 return <Context.Provider value={{mode,resolved,choose}}>{children}</Context.Provider>;
}
export const useAppearance=()=>useContext(Context);
export function AppearanceOptions({onChoose}:{onChoose?:(mode:Appearance)=>void}){
 const {mode,choose}=useAppearance();
 return <>{(['system','light','dark'] as const).map(option=><button key={option} aria-pressed={mode===option} onClick={()=>onChoose?onChoose(option):choose(option)}>{option==='system'?<Monitor size={18} aria-hidden="true"/>:option==='light'?<Sun size={18} aria-hidden="true"/>:<Moon size={18} aria-hidden="true"/>}<span>{option==='system'?'系统':option==='light'?'浅色':'深色'}</span><Check className="appearance-selected" size={16} aria-hidden="true" style={{visibility:mode===option?'visible':'hidden'}}/></button>)}</>;
}
export function AppearanceControl(){
 const id=useId();
 const {mode,choose}=useAppearance(),[open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);button.current?.focus({preventScroll:true});}};const resized=()=>{if(!root.current?.getClientRects().length)setOpen(false);};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);window.addEventListener('resize',resized);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);window.removeEventListener('resize',resized);};},[open]);
 const navigate=(event:React.KeyboardEvent<HTMLDivElement>)=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.nativeEvent.isComposing)return;
  const key=event.key;
  if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return;
  if(!open&&(key==='Home'||key==='End'))return;
  event.preventDefault();
  if(!open)flushSync(()=>setOpen(true));
  const options=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.appearance-options button')??[]);
  if(!options.length)return;
  const current=options.indexOf(event.target as HTMLButtonElement);
  const step=key==='ArrowDown'?1:-1;
  const index=key==='Home'?0:key==='End'?options.length-1:
   current<0?Math.max(0,options.findIndex(item=>item.getAttribute('aria-pressed')==='true')):
   (current+step+options.length)%options.length;
  options[index].focus({preventScroll:true});
 };
 return <div className="appearance-control" ref={root} onKeyDown={navigate} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setOpen(false);}}><button ref={button} className="appearance-toggle" aria-label="切换外观" title={`外观：${mode==='system'?'跟随系统':mode==='light'?'浅色':'深色'}`} aria-expanded={open} aria-controls={id} onClick={()=>{setOpen(!open);}}>{mode==='system'?<Monitor size={22}/>:mode==='dark'?<Moon size={22}/>:<Sun size={22}/>}</button>{open&&<HeaderDropdownBackdrop close={()=>{setOpen(false);button.current?.focus({preventScroll:true});}}/>}<HeaderDropdown open={open} id={id} className="appearance-options" role="group" aria-label="外观模式"><AppearanceOptions onChoose={option=>{flushSync(()=>setOpen(false));choose(option);requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));}}/></HeaderDropdown></div>;
}
