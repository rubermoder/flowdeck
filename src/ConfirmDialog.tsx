import {enterDialog,leaveDialog} from './dialogMotion';
import {trapDialogTab,useDialogBusyFocus} from './dialogFocus';
import {acquireBodyScrollLock} from './bodyScrollLock';
import {ChevronLeft} from 'lucide-react';
import {useLayoutEffect,useRef,useId,type ReactNode} from 'react';
import useDialogBackdrop from './useDialogBackdrop';

export default function ConfirmDialog({title,description,onCancel,onConfirm,danger=false,busy=false,confirmDisabled=false,error='',confirmLabel='确认',cancelLabel='取消',busyLabel='处理中',mobilePageBackLabel,children}:{title:string;description?:ReactNode;onCancel:()=>void;onConfirm:()=>void;danger?:boolean;busy?:boolean;confirmDisabled?:boolean;error?:string;confirmLabel?:ReactNode;cancelLabel?:string;busyLabel?:string;mobilePageBackLabel?:string;children?:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null),descriptionId=useId();
 const cancel=()=>{if(!busy&&dialog.current)leaveDialog(dialog.current,onCancel);};
 const backdrop=useDialogBackdrop(cancel);
 useLayoutEffect(()=>{const element=dialog.current!,focused=document.activeElement as HTMLElement;const releaseScroll=acquireBodyScrollLock();element.showModal();enterDialog(element);(element.querySelector<HTMLElement>('[data-initial-focus]')??element.querySelector<HTMLElement>('[data-action="primary"]'))?.focus({preventScroll:true});return()=>{element.close();releaseScroll();if(focused?.isConnected)focused.focus({preventScroll:true});};},[]);
 useDialogBusyFocus(dialog,busy);
 return <dialog ref={dialog} className="site-confirm account-confirm standard-confirm" data-mobile-page={mobilePageBackLabel?true:undefined} tabIndex={-1} role={children?'dialog':'alertdialog'} aria-label={title} aria-describedby={description?descriptionId:undefined} onKeyDown={event=>{trapDialogTab(event);event.stopPropagation();}} onCancel={event=>{event.preventDefault();event.stopPropagation();cancel();}} {...backdrop}>{mobilePageBackLabel&&<button type="button" className="standard-dialog-page-back" aria-label={mobilePageBackLabel} disabled={busy} onClick={cancel}><ChevronLeft size={26} aria-hidden="true"/></button>}<h3 className="standard-dialog-title">{title}</h3>{children}{description&&<p className="standard-dialog-description" id={descriptionId}>{description}</p>}{error&&<p role="alert">{error}</p>}<div className="account-button-pair standard-dialog-actions">{danger&&<button data-action="primary" type="button" disabled={busy} onClick={cancel}>{cancelLabel}</button>}{(busy||confirmLabel!==null)&&<button data-action={danger?'danger':'primary'} type="button" disabled={busy||confirmDisabled} onClick={()=>{if(!dialog.current?.dataset.closing)onConfirm();}}>{busy?<><span className="chat-loader" aria-hidden="true"/>{busyLabel}</>:confirmLabel}</button>}{!danger&&<button type="button" data-desktop-cancel={mobilePageBackLabel?true:undefined} disabled={busy} onClick={cancel}>{cancelLabel}</button>}</div></dialog>;
}
