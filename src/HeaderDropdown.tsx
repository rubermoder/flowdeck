import {acquireBodyScrollLock} from './bodyScrollLock';
import useDialogBackdrop from './useDialogBackdrop';
import {createElement,useEffect,useLayoutEffect,useId,useState,type ComponentPropsWithRef} from 'react';
import './header-dropdown.css';

export function HeaderDropdown({as='div',open,className='',...props}:ComponentPropsWithRef<'nav'>&{as?:'div'|'nav';open:boolean}){
 const fallbackId=useId(),id=props.id||fallbackId;
 const [mobile,setMobile]=useState(()=>matchMedia('(max-width:1050px)').matches);
 useLayoutEffect(()=>{
  if(!open||!mobile)return;
  const panel=document.getElementById(id),header=panel?.closest<HTMLElement>('header'),host=document.getElementById('site-content');if(!panel||!header||!host)return;
  const measure=()=>{host.style.setProperty('--site-menu-height',`${panel.offsetHeight}px`);host.style.setProperty('--site-menu-top',`${header.getBoundingClientRect().bottom}px`);};
  measure();const observer=new ResizeObserver(measure);observer.observe(panel);return()=>observer.disconnect();
 },[id,open,mobile]);
 useEffect(()=>{const media=matchMedia('(max-width:1050px)'),sync=()=>setMobile(media.matches);media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);},[]);
 useEffect(()=>{if(!open||!mobile)return;const releaseScroll=acquireBodyScrollLock();return()=>{releaseScroll();};},[open,mobile]);
 if(!open&&!mobile&&as!=='nav')return null;
 return createElement(as,{...props,id,inert:mobile&&!open,'aria-hidden':mobile&&!open?true:undefined,className:`header-dropdown-panel ${className}${open?' is-open':''}`});
}
export function HeaderDropdownBackdrop({close}:{close:()=>void}){const backdrop=useDialogBackdrop(close);return <div className="site-menu-backdrop" aria-hidden="true" {...backdrop} onPointerDown={event=>{backdrop.onPointerDown(event);event.preventDefault();}}/>;}
