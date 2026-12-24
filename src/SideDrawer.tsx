import {keyboardViewportTop,observeKeyboardViewport} from './viewer/viewer-contract.mjs';
import {trapDialogTab} from './dialogFocus';
import {acquireBodyScrollLock,acquireMobilePageLock,mobilePageQuery} from './bodyScrollLock';
import {useLayoutEffect,useRef,type ReactNode,type CSSProperties} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {ArrowLeft,X} from 'lucide-react';
import './side-drawer.css';
import useDialogBackdrop from './useDialogBackdrop';
export default function SideDrawer({title,titleIcon,closeLabel='关闭',onClose,onBack,onEscape,backLabel='返回',children,className='',bodyClassName='',width=420,footer,mobilePage=false,mobileRootBackLabel=closeLabel,onMobileRootBack}:{title:string;titleIcon?:ReactNode;closeLabel?:string;onClose:()=>void;onBack?:()=>void;onEscape?:()=>void;backLabel?:string;children:(dismiss:(action?:()=>void)=>void)=>ReactNode;className?:string;bodyClassName?:string;width?:number;footer?:ReactNode;mobilePage?:boolean;mobileRootBackLabel?:string;onMobileRootBack?:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),closing=useRef(false);
 const dismiss=(action?:()=>void)=>{if(closing.current)return;closing.current=true;const finish=()=>{flushSync(onClose);action?.();},node=dialog.current!;if((mobilePage&&matchMedia(mobilePageQuery).matches)||matchMedia('(prefers-reduced-motion:reduce)').matches){finish();return;}const from=getComputedStyle(node).transform,opacity=getComputedStyle(node,'::backdrop').opacity;node.getAnimations().forEach(animation=>animation.cancel());node.style.setProperty('--drawer-backdrop-opacity',opacity);node.dataset.closing='true';node.animate([{transform:from},{transform:'translateX(-100%)'}],{duration:200,easing:'ease-in',fill:'forwards'}).onfinish=finish;};
 const backdrop=useDialogBackdrop(()=>dismiss());
 useLayoutEffect(()=>{
  const node=dialog.current!,focused=document.activeElement as HTMLElement;
  const phone=matchMedia(mobilePageQuery);
  const releaseScroll=acquireBodyScrollLock();
  let releasePage:(()=>void)|undefined;
  let pageScroll=0,lockedScroll=0;
  const widths=['width','height','left','top'];
  const leavePage=()=>{
   if(!releasePage)return;
   releasePage();releasePage=undefined;
   for(const key of widths)node.style.removeProperty('--drawer-viewport-'+key);
   window.scrollTo({top:pageScroll,behavior:'instant'});
  };
  const releaseViewport=mobilePage?observeKeyboardViewport(window,viewport=>{
   if(!phone.matches){leavePage();return;}
   if(!releasePage){
    pageScroll=scrollY;
    releasePage=acquireMobilePageLock();
    lockedScroll=scrollY;
   }
   const top=keyboardViewportTop(viewport.top,viewport.scrollY,lockedScroll,viewport.nativePan);
   for(const [key,value] of Object.entries({width:viewport.width,height:viewport.height,left:viewport.left,top})){
    const property='--drawer-viewport-'+key,valuePx=value+'px';
    if(node.style.getPropertyValue(property)!==valuePx)node.style.setProperty(property,valuePx);
   }
  }):undefined;
  const navigate=(event:Event)=>{
   const action=(event as CustomEvent).detail;
   if(typeof action!=='function')return;
   event.preventDefault();
   dismiss(action);
  };
  node.addEventListener('site-before-navigate',navigate);
  node.showModal();
  return()=>{
   node.removeEventListener('site-before-navigate',navigate);
   node.getAnimations().forEach(animation=>animation.cancel());
   node.close();
   releaseViewport?.();
   leavePage();
   releaseScroll();
   if(focused?.isConnected)focused.focus({preventScroll:true});
  };
 },[]);
 const heading=<h2 className={titleIcon?"side-drawer-icon-title":undefined} tabIndex={onBack||mobilePage?-1:undefined}>{titleIcon}{titleIcon?<span>{title}</span>:title}</h2>;
 return createPortal(<dialog ref={dialog} data-mobile-page={mobilePage?true:undefined} className={`side-drawer ${className}`} style={{'--drawer-width':`${width}px`} as CSSProperties} aria-label={title} onKeyDown={event=>{trapDialogTab(event);if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(onEscape)onEscape();else dismiss();}}} onCancel={event=>{event.preventDefault();if(onEscape)onEscape();else dismiss();}} {...backdrop}><header>{mobilePage&&!onBack&&<button type="button" className="side-drawer-close side-drawer-mobile-back" aria-label={mobileRootBackLabel} onClick={onMobileRootBack??(()=>dismiss())}><ArrowLeft size={22} aria-hidden="true"/></button>}{onBack?<div className="side-drawer-header-leading"><button type="button" className="side-drawer-close" aria-label={backLabel} onClick={onBack}><ArrowLeft size={22} aria-hidden="true"/></button>{heading}</div>:heading}<button type="button" className="side-drawer-close resource-dialog-close" aria-label={closeLabel} onClick={()=>dismiss()}><X size={22} aria-hidden="true"/></button></header><div className={`side-drawer-body ${bodyClassName}`}>{children(dismiss)}</div>{footer}</dialog>,document.body);
}
