import {enterDialog,leaveDialog} from './dialogMotion';
import {motionAllowed,folderOrigin} from './workbenchMotion';
import {useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {acquireBodyScrollLock} from './bodyScrollLock';
import {trapDialogTab, useDialogBusyFocus} from './dialogFocus';
import useDialogBackdrop from './useDialogBackdrop';
import useEditorViewport from './media/useEditorViewport';
import {showSiteToast} from './SiteToast';
import './media/page-media.css';

export default function WorkbenchEditor({originId,title, titleAction, container, subject, pending, browse, settings, danger, confirmLabel, style, children, close, save, done}: {
  originId?:string;
  title: string;
  titleAction?: ReactNode;
  container?: Element | null;
  subject?: string;
  settings?: boolean;
  danger?: boolean;
  confirmLabel?: string;
  style?: CSSProperties;
  browse?: boolean;
  pending?: boolean;
  children: ReactNode;
  close: () => void;
  save: (fields: FormData) => Promise<void|string>;
  done: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pull=useRef<number|null>(null);
  const dismiss=(saved=false)=>{
    if(running.current&&!saved)return;
    const node=dialog.current;
    if(!node||node.querySelector('.desk-picker[data-full=true]')){close();return;}
    leaveDialog(node,close,originId?()=>folderOrigin(node,originId):undefined);
  };
  const backdrop = useDialogBackdrop(()=>dismiss());
  useEditorViewport(dialog);
  useLayoutEffect(() => {
    const element = dialog.current!, restore = document.activeElement as HTMLElement | null;
    const release = acquireBodyScrollLock();
    element.showModal();
    enterDialog(element,originId?folderOrigin(element,originId):undefined);
    if (!settings && !browse && matchMedia('(pointer:fine)').matches) element.querySelector<HTMLElement>('input:not([type=hidden]):not(:disabled),textarea:not(:disabled),.desk-choice:not(:disabled)')?.focus({preventScroll: true});
    return () => {
      element.close();
      release();
      if (restore?.isConnected) restore.focus({preventScroll: true});
      else document.querySelector<HTMLElement>('.workbench-page')?.focus({preventScroll: true});
    };
  }, []);
  useDialogBusyFocus(dialog, busy);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (browse || running.current || dialog.current?.dataset.closing || pending) return;
    const fields = new FormData(event.currentTarget);
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await save(fields);
      showSiteToast({type: 'success', text: saved||done});
      dismiss(true);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return createPortal(<dialog ref={dialog} tabIndex={-1} style={style} data-browse={browse} className={"page-media-editor workbench-tool-editor"+(settings?" desk-dialog":"")} aria-labelledby={id}
    onKeyDown={event => {trapDialogTab(event);event.stopPropagation();}} onCancel={event => {event.preventDefault();event.stopPropagation();dismiss();}} {...backdrop}>
    {browse&&<div className="desk-sheet-handle" aria-hidden="true" onPointerDown={e=>{
      if(!e.isPrimary||busy||pending||dialog.current?.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus'))return;
      pull.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{
      if(pull.current===null||!motionAllowed()||!e.isPrimary)return;
      dialog.current!.style.translate='0 '+Math.max(0,(e.clientY-pull.current)*.65)+'px';
    }} onLostPointerCapture={()=>{
      if(pull.current===null)return;
      pull.current=null;dialog.current!.style.removeProperty('translate');
    }} onPointerUp={e=>{
      if(pull.current===null||!e.isPrimary)return;
      const dy=e.clientY-pull.current;
      pull.current=null;
      const node=dialog.current!;
      if(dy>=84)dismiss();
      node.style.removeProperty('translate');
      if(dy<84&&dy>0&&motionAllowed())node.animate([{translate:'0 '+dy*.65+'px'},{translate:'0 0'}],{duration:180,easing:'ease-out'});
    }}/>}
    <header className="page-media-editor-header">
      <div className="workbench-editor-heading">
        <div><h2 id={id}>{title}</h2>{titleAction}{subject && <p>{subject}</p>}</div>
      </div>
      <button type="button" className="page-media-close" aria-label="关闭" onClick={()=>dismiss()} disabled={busy}><X size={20}/></button>
    </header>
    <form aria-busy={busy} onSubmit={event => void submit(event)}>
      <div className="page-media-editor-body">
        <fieldset disabled={busy} onChange={()=>{if(error)setError('');}}>{children}</fieldset>
        {error && <p role="alert">{error}</p>}
      </div>
      {!browse&&<footer className="page-media-editor-footer">
        <button className="btn btn-white" type="button" onClick={()=>dismiss()} disabled={busy}>取消</button>
        <button className={"btn "+(danger?'btn-danger':'btn-primary')} type="submit" disabled={busy || pending}>{busy ? '正在处理' : (confirmLabel||'保存')}</button>
      </footer>}
    </form>
  </dialog>, container??document.body);
}

export {useFieldMenu as useWorkbenchMenu} from './useFieldMenu';

export function showWorkbenchMenu(element: HTMLDivElement, x: number, y: number) {
  const previous=document.querySelector<HTMLElement>('.workbench-tool-menu:popover-open');
  if(previous&&previous!==element)previous.hidePopover();
  if(!element.matches(':popover-open'))element.showPopover();
  element.style.left = `${Math.max(8, Math.min(x, innerWidth - element.offsetWidth - 8))}px`;
  element.style.top = `${Math.max(8, Math.min(y, innerHeight - element.offsetHeight - 8))}px`;
  element.scrollTop=0;
  element.querySelector<HTMLElement>('button:enabled, a[href]')?.focus({preventScroll: true});
}


export function useWorkbenchLongPress(open: (x: number, y: number) => void, accepts: (target: EventTarget) => boolean) {
  const press = useRef<{x: number; y: number; timeout: number} | null>(null);
  const suppressClick = useRef(false);
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timeout);
    press.current = null;
  };
  useEffect(() => cancel, []);
  const finish = () => {
    const start = press.current;
    cancel();
    if (start && suppressClick.current) window.requestAnimationFrame(() => open(start.x, start.y));
  };
  return {
    suppressClick,
    claimContext: () => {
      if (!press.current) return false;
      suppressClick.current = true;
      return true;
    },
    pointerEvents: {
      onPointerDown: (event: PointerEvent) => {
        if (!accepts(event.target)) return;
        suppressClick.current = false;
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        cancel();
        const {clientX: x, clientY: y} = event;
        press.current = {x, y, timeout: window.setTimeout(() => {suppressClick.current = true;}, 500)};
      },
      onPointerMove: (event: PointerEvent) => {
        if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) cancel();
      },
      onPointerCancel: cancel,
      onPointerUp: finish,
      onPointerLeave: cancel,
    },
  };
}
