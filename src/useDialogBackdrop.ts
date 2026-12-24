import {useRef,type MouseEvent,type PointerEvent} from 'react';

function outside(event:{currentTarget:HTMLElement;clientX:number;clientY:number}){
 if(!(event.currentTarget instanceof HTMLDialogElement))return true;
 const box=event.currentTarget.getBoundingClientRect();
 return event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom;
}
/** A selection or drag ending on the backdrop is not a request to dismiss. */
export default function useDialogBackdrop(dismiss:()=>void){
 const press=useRef<{x:number;y:number}|null>(null);
 return {
  onPointerDown:(event:PointerEvent<HTMLElement>)=>{
   press.current=event.isPrimary&&event.button===0&&event.target===event.currentTarget&&outside(event)?{x:event.clientX,y:event.clientY}:null;
  },
  onPointerCancel:()=>{press.current=null;},
  onClick:(event:MouseEvent<HTMLElement>)=>{
   const start=press.current;press.current=null;
   if(start&&event.target===event.currentTarget&&outside(event)&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<=8)dismiss();
  },
 };
}
