import {useLayoutEffect,type KeyboardEvent,type RefObject} from 'react';

export function trapDialogTab(event:KeyboardEvent<HTMLElement>){
 if(event.key!=='Tab')return;
 const items=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')).filter(el=>{const inert=el.closest('[inert]');return el.getClientRects().length&&(!inert||event.currentTarget instanceof HTMLDialogElement&&!event.currentTarget.contains(inert));});
 const tabbable=items.filter(el=>!(el instanceof HTMLInputElement&&el.type==='radio'&&el.name&&!el.checked
  &&items.some(other=>other instanceof HTMLInputElement&&other.type==='radio'&&other.name===el.name&&other.form===el.form&&other.checked)));
 const first=tabbable[0],last=tabbable.at(-1),active=event.currentTarget.ownerDocument.activeElement;
 if(!first){event.preventDefault();event.currentTarget.focus({preventScroll:true});return;}
 if(active===event.currentTarget){event.preventDefault();(event.shiftKey?last:first)?.focus({preventScroll:true});}
 else if(event.shiftKey&&active===first){event.preventDefault();last?.focus();}
 else if(!event.shiftKey&&active===last){event.preventDefault();first?.focus();}
}

export function useDialogBusyFocus(ref:RefObject<HTMLElement|null>,busy:boolean){
 useLayoutEffect(()=>{if(busy&&ref.current instanceof HTMLDialogElement&&ref.current.open)ref.current.focus({preventScroll:true});},[busy,ref]);
}
