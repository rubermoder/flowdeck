import type {DeskTask} from './workbenchPreferences';
import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check,AlarmClock, Bell, ChevronRight, Download, File, FileBarChart2, FileText, Folder, MessageSquare, Newspaper, ShieldAlert, Sun, Trash2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import ResourceEmptyState from './ResourceEmptyState';
import SideDrawer from './SideDrawer';
import { showSiteToast } from './SiteToast';
import {leaveDialog} from './dialogMotion';
import MessageBody from './MessageBody';
import { mobilePageQuery } from './bodyScrollLock';
import { showWorkbenchMenu, useWorkbenchLongPress } from './WorkbenchEditor';
import type { WorkbenchView } from './workbenchView';
import { workbenchMessagesEndpoint as endpoint } from './workbenchMessageSummary';
import { useAccount } from './WorkspaceProvider';
import './workbench-messages.css';

const time = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
type Attachment = { name: string; url: string; type: 'image' | 'video' | 'audio' | 'file' };
type MessageGroup = { type: 'task' | 'project' | 'session' | 'topic'; key?: string; title?: string; count?: number };
type Message = {
  reminderTaskId?: string;
  id: string;
  title: string;
  source: string;
  text: string;
  createdAt: string;
  attachments: Attachment[];
  unread: boolean;
  group?: MessageGroup;
  kind?: 'notice' | 'report' | 'alert' | 'file';
  icon?: string;
};

function ReminderActions({message,tasks}:{message:Message;tasks?:DeskTask[]}){
  const {id,text}=message;
  const [status,set]=useState('');
  const [retry,setRetry]=useState('');
  const [expanded,expand]=useState(false);
  const at=Number(id.split('-')[0]);
  const match=tasks?.find(task=>task.remindAt&&(task.snoozeAt===at||(task.reminderOffsets??[0]).some(n=>task.remindAt!-n*60000===at))&&task.text===text&&at<=Date.now()&&
    task.id===message.reminderTaskId);
  async function apply(action:string){
    if(status&&!retry)return;
    setRetry('');set('同步中…');
    try{
      const api='/api/workbench';
      const {preferencesToken}=await fetch(api,{cache:'no-store'}).then(r=>r.json());
      const res=await fetch(api+'/preferences/reminder',{method:'PUT',headers:{'content-type':'application/json','x-resource-token':preferencesToken},body:JSON.stringify({message:id,action})});
      if(res.ok){set(action==='complete'?'已完成':'提醒已更新');window.dispatchEvent(new Event('desk-task-changed'));return;}
      if([409,404].includes(res.status)){set('任务已更新，这条提醒已失效');return;}
      throw Error();
    }catch{setRetry(action);set('同步失败，重试');}
  }
  return <div className="desk-reminder-actions" role="status">
    {status&&!retry?status:!match?'历史提醒':match.done?'已完成':
      retry?<button type="button" onClick={()=>void apply(retry)}>{status}</button>:<>
        <button type="button" onClick={()=>void apply('complete')}><Check size={16}/>标记完成</button>
        <button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}><Bell size={15}/>稍后提醒<ChevronRight size={14}/></button>
        {expanded&&<div className="desk-snooze" role="group" aria-label="选择再次提醒的时间">
          {[['later','10 分钟后'],['hour','1 小时后'],['tomorrow','明早 9 点']].map(([action,label])=>
            <button type="button" key={action} aria-label={label+'提醒我'} onClick={()=>void apply(action)}>{label}</button>)}
        </div>}
      </>}
  </div>;
}
const groupTitle = (message: Message) => message.group?.title ?? message.title;

type MessagePage = { messages: Message[]; next: string | null; unreadCount: number };
const listCache = { messages: null as Message[] | null, next: null as string | null };
const groupHistoryCache = new Map<string, { messages: Message[]; next: string | null }>();

function sameMessageList(a: Message[], b: Message[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x.id !== y.id || x.unread !== y.unread || x.text !== y.text || x.title !== y.title || x.attachments.length !== y.attachments.length) return false;
  }
  return true;
}

function cleanSummaryMarkdown(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadMessages(params: URLSearchParams, signal: AbortSignal): Promise<MessagePage> {
  const response = await fetch(`${endpoint}?${params}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('暂时无法读取消息。');
  return response.json();
}

export default function WorkbenchMessages({ tasks }: { tasks?:DeskTask[];view: WorkbenchView }) {
  const { workbenchMessages } = useAccount();
  const { summary, acknowledge, refresh } = workbenchMessages;
  const unreadCount = summary?.unreadCount ?? 0;
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const messageEntry = useRef<HTMLButtonElement>(null);

  const closeMessages = useCallback(() => {
    setOpen(false);
    setTarget(null);
  }, []);

  function openMessages(trigger: HTMLButtonElement) {
    refresh();
    trigger.focus({ preventScroll: true });
    setOpen(true);
  }

  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get('messages') !== '1') return;
    setTarget(url.searchParams.get('message'));
    url.searchParams.delete('messages');
    url.searchParams.delete('message');
    window.history.replaceState(window.history.state, '', url);
    messageEntry.current?.click();
  }, []);

  const unreadId = useId();
  return (
    <>
      <button
        ref={messageEntry}
        type="button"
        className="workbench-message-entry"
        aria-label="查看工作台消息"
        aria-describedby={unreadCount > 0 ? unreadId : undefined}
        aria-haspopup="dialog"
        onClick={event => openMessages(event.currentTarget)}
      >
        <span key={unreadCount} className="workbench-message-bell">
          <Bell size={19} aria-hidden="true" />
          {unreadCount > 0 && <span className="workbench-message-dot" aria-hidden="true" />}
        </span>
      </button>
      {unreadCount > 0 && <span className="sr-only" id={unreadId}>{unreadCount} 条未读消息</span>}
      {open && (
        <MessageDialog tasks={tasks}
          target={target}
          close={closeMessages}
          acknowledge={acknowledge}
          refreshSummary={refresh}
          unreadCount={unreadCount}
        />
      )}
    </>
  );
}

function MessageDialog({tasks,
  target,
  close,
  acknowledge,
  refreshSummary,
  unreadCount,
}: {tasks?:DeskTask[];
  target: string | null;
  close: () => void;
  acknowledge: (count: number) => void;
  refreshSummary: () => void;
  unreadCount: number;
}) {
  const request=useRef<AbortController>(null);
  const listNode=useRef<HTMLDivElement>(null);
  function dismissMessages(){
    const drawer=listNode.current?.closest('dialog');
    if(!drawer||!matchMedia(mobilePageQuery).matches){close();return;}
    leaveDialog(drawer,close,()=>({opacity:0,translate:'32px 0'}));
  }
  const historyRequest = useRef<AbortController>(null);
  const [messages, setMessages] = useState<Message[]>(() => listCache.messages ?? []);
  const [next, setNext] = useState<string | null>(() => listCache.next);
  const [pending, setPending] = useState(!listCache.messages);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Message | null>(null);
  const [group, setGroup] = useState<Message | null>(null);
  const [history, setHistory] = useState<Message[]>([]);
  const historyRows = useRef(history);
  historyRows.current = history;
  const [historyNext, setHistoryNext] = useState<string | null>(null);
  const [historyPending, setHistoryPending] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const threadScroll=useRef<{height:number;top:number}|'latest'|null>(null);
  const threadPositioned = useRef(false);
  const [savingAll, setSavingAll] = useState(false);
  const [returning, setReturning] = useState(false);
  const contextMenu = useRef<HTMLDivElement>(null);
  const contextTrigger = useRef<HTMLElement | null>(null);
  const [contextTarget, setContextTarget] = useState<{ message: Message; scope: 'single' | 'group' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ message: Message; scope: 'single' | 'group' } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const detail = useRef<HTMLElement>(null);

  function dismissContextMenu(restoreFocus = false) {
    const menu = contextMenu.current;
    if (menu?.matches(':popover-open')) menu.hidePopover();
    setContextTarget(null);
    if (restoreFocus && contextTrigger.current?.isConnected) contextTrigger.current.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!contextTarget) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 2) return;
      if (contextMenu.current?.contains(event.target as Node)) return;
      dismissContextMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!contextMenu.current?.matches(':popover-open')) return;
      event.preventDefault();
      event.stopPropagation();
      dismissContextMenu(true);
    };
    const pane = listNode.current?.closest('.side-drawer-body') ?? detail.current?.closest('.side-drawer-body');
    const onScroll = () => dismissContextMenu();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    pane?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      pane?.removeEventListener('scroll', onScroll);
    };
  }, [contextTarget]);

  const openContextMenu = useCallback((message: Message, scope: 'single' | 'group', x: number, y: number, trigger: HTMLElement) => {
    contextTrigger.current = trigger;
    flushSync(() => setContextTarget({ message, scope }));
    const menu = contextMenu.current;
    if (!menu) return;
    const bounds = trigger.getBoundingClientRect();
    showWorkbenchMenu(menu, x || bounds.left + 12, y || bounds.bottom);
  }, []);

  async function markRead(id?: string) {
    if (!id) setSavingAll(true);
    try {
      const res = await fetch(`${endpoint}/read`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.unreadCount === 'number') acknowledge(data.unreadCount);
      const mark = (m: Message) => (!id || m.id === id ? { ...m, unread: false } : m);
      setMessages(items => {
        const updated = items.map(mark);
        if (listCache.messages) listCache.messages = listCache.messages.map(mark);
        return updated;
      });
      setHistory(items => {
        const updated = items.map(mark);
        for (const [k, cached] of groupHistoryCache.entries()) {
          groupHistoryCache.set(k, { ...cached, messages: cached.messages.map(mark) });
        }
        return updated;
      });
    } finally {
      if (!id) setSavingAll(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    const { message: targetMessage, scope } = deleteTarget;
    setDeleting(true);
    setDeleteError('');
    try {
      const query = scope === 'group' ? '?scope=group' : '';
      const res = await fetch(`${endpoint}/${encodeURIComponent(targetMessage.id)}${query}`, { method: 'DELETE' });
      if (!res.ok) {
        const payload = await res.json().catch(() => null) as { error?: string } | null;
        throw Error(payload?.error || '删除失败，请稍后重试。');
      }
      const { deletedIds, deletedCount, unreadCount: remaining } = await res.json() as { deletedIds: string[]; deletedCount: number; unreadCount: number };
      const removed = new Set(deletedIds);
      acknowledge(remaining);
      refreshSummary();
      const targetGroupKey = targetMessage.group?.key;
      const gKey = targetMessage.group ? (targetMessage.group.key ?? `${targetMessage.group.type}:${targetMessage.group.title ?? targetMessage.id}`) : '';
      if (gKey) {
        if (scope === 'group') groupHistoryCache.delete(gKey);
        else if (groupHistoryCache.has(gKey)) {
          const cached = groupHistoryCache.get(gKey)!;
          const kept = cached.messages.filter(item => !removed.has(item.id));
          if (kept.length) groupHistoryCache.set(gKey, { ...cached, messages: kept });
          else groupHistoryCache.delete(gKey);
        }
      }
      if (scope === 'group') {
        setMessages(items => {
          const kept = items.filter(item => !(targetGroupKey && item.group?.key === targetGroupKey) && !removed.has(item.id));
          if (listCache.messages) listCache.messages = listCache.messages.filter(item => !(targetGroupKey && item.group?.key === targetGroupKey) && !removed.has(item.id));
          return kept;
        });
        if (group && ((targetGroupKey && group.group?.key === targetGroupKey) || removed.has(group.id))) {
          historyRequest.current?.abort();
          setGroup(null);
          setHistory([]);
          threadPositioned.current = false;
          setReturning(true);
        }
      } else {
        if (group) {
          const keptHistory = historyRows.current.filter(item => !removed.has(item.id));
          setHistory(keptHistory);
          if (!keptHistory.length && !historyNext) {
            historyRequest.current?.abort();
            setGroup(null);
            threadPositioned.current = false;
            setReturning(true);
            setMessages(items => {
              const kept = items.filter(item => !(group.group?.key && item.group?.key === group.group.key) && !removed.has(item.id));
              if (listCache.messages) listCache.messages = listCache.messages.filter(item => !(group.group?.key && item.group?.key === group.group.key) && !removed.has(item.id));
              return kept;
            });
          } else {
            void load();
          }
        } else {
          setMessages(items => {
            const kept = items.filter(item => !removed.has(item.id));
            if (listCache.messages) listCache.messages = listCache.messages.filter(item => !removed.has(item.id));
            return kept;
          });
        }
        if (selected && removed.has(selected.id)) {
          setSelected(null);
          setReturning(true);
        }
      }
      setDeleteTarget(null);
      showSiteToast({ type: 'success', text: deletedCount > 1 ? `已删除 ${deletedCount} 条消息` : '消息已删除' });
    } catch (err) {
      setDeleteError((err as Error).message || '删除失败，请稍后重试。');
    } finally {
      setDeleting(false);
    }
  }

  const listBoundary=useRef<HTMLDivElement>(null);
  const historyBoundary=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const list=!selected&&!group;
    if(!list&&(historyPending||!history.length||!threadPositioned.current))return;
    const boundary=list?listBoundary.current:historyBoundary.current;
    const cursor=list?next:historyNext;
    const activeRequest=list?request:historyRequest;
    if(!boundary||!cursor)return;
    const pane=boundary.closest('.side-drawer-body');
    if(!pane)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry?.isIntersecting||activeRequest.current)return;
      if(list)void load(cursor);
      else if(group)void loadHistory(group,cursor);
    },{root:pane,rootMargin:list?'0px 0px 100px':'100px 0px 0px'});
    observer.observe(boundary);
    return ()=>observer.disconnect();
  },[selected,group,next,historyNext,historyPending,history.length]);

  async function load(before?: string) {
    request.current?.abort();
    const current = (request.current = new AbortController());
    if (before || !listCache.messages) setPending(true);
    setError(false);
    try {
      const result = await loadMessages(new URLSearchParams(before ? { view: 'groups', before } : { view: 'groups' }), current.signal);
      if (current.signal.aborted) return;
      setMessages(items => {
        const merged = before ? appendMessages(items, result.messages,true) : result.messages;
        if (!before) { listCache.messages = merged; listCache.next = result.next; }
        return merged;
      });
      setNext(result.next);
      acknowledge(result.unreadCount);
    } catch {
      if (!current.signal.aborted) setError(true);
    } finally {
      if(request.current===current)request.current=null;
      if (!current.signal.aborted) setPending(false);
    }
  }

  async function loadHistory(entry: Message, before?: string, refresh = false) {
    historyRequest.current?.abort();
    const current = (historyRequest.current = new AbortController());
    const gKey = entry.group?.key??`${entry.group?.type ?? 'm'}:${entry.group?.title ?? entry.id}`;
    if (before || !groupHistoryCache.has(gKey)) setHistoryPending(true);
    setHistoryError(false);
    try {
      const params = new URLSearchParams({ group: entry.id });
      if (before) params.set('before', before);
      const result = await loadMessages(params, current.signal);
      if (current.signal.aborted) return;
      const merged = before ? appendMessages(historyRows.current, result.messages) : result.messages;
      const unchanged = refresh && sameMessageList(historyRows.current, merged);
      if (!unchanged) {
        const pane=detail.current?.closest('.side-drawer-body');
        if (before && pane) threadScroll.current = { height: pane.scrollHeight, top: pane.scrollTop };
        else if (!refresh || !threadPositioned.current || (pane && pane.scrollHeight - pane.scrollTop - pane.clientHeight < 80)) threadScroll.current = 'latest';
        setHistory(merged);
      }
      if (!before) groupHistoryCache.set(gKey, { messages: merged, next: result.next });
      setHistoryNext(result.next);
      for (const m of result.messages) if (m.unread) void markRead(m.id);
    } catch {
      if (!current.signal.aborted) setHistoryError(true);
    } finally {
      if(historyRequest.current===current)historyRequest.current=null;
      if (!current.signal.aborted) setHistoryPending(false);
    }
  }

  useEffect(() => {
    void load();
    if (target) {
      void loadMessages(new URLSearchParams({ id: target }), new AbortController().signal)
        .then(res => {
          const item = res.messages[0];
          if (item) {
            setSelected(item);
            if (item.unread) void markRead(item.id);
          }
        })
        .catch(() => {});
    }
    return () => {
      request.current?.abort();
      historyRequest.current?.abort();
    };
  }, [target]);

  useLayoutEffect(() => {
    if (!selected) return;
    const pane = detail.current?.closest('.side-drawer-body');
    if (pane) pane.scrollTop = 0;
  }, [selected]);

  useLayoutEffect(()=>{
    const position=threadScroll.current, pane=detail.current?.closest('.side-drawer-body');
    if(!group||!position||!pane||!history.length)return;
    threadScroll.current=null;
    pane.scrollTop=position==='latest'?pane.scrollHeight:position.top+pane.scrollHeight-position.height;
    threadPositioned.current=true;
  },[group,history]);

  function goBack() {
    dismissContextMenu();
    if (selected || group) {
      setReturning(true);
      setSelected(null);
      historyRequest.current?.abort();
      setGroup(null);
      setHistory([]);
      threadPositioned.current = false;
      return;
    }
    close();
  }

  function renderAttachments(attachments: Attachment[]) {
    if (!attachments.length) return null;
    return (
      <div className="workbench-message-attachments" aria-label="消息附件">
        {attachments.map(att => {
          if (att.type === 'image') return <img key={att.url} className="df-msg-att-img" src={att.url} alt={att.name} loading="lazy" />;
          if (att.type === 'video') return <video key={att.url} className="df-msg-att-video" src={att.url} controls preload="metadata" />;
          if (att.type === 'audio') return <audio key={att.url} src={att.url} controls preload="metadata" />;
          return (
            <a key={att.url} className="workbench-message-file" href={`${att.url}?download=1`} download={att.name}>
              <AttachmentIcon name={att.name} />
              <span>{att.name}</span>
              <Download size={18} aria-hidden="true" />
            </a>
          );
        })}
      </div>
    );
  }

  function renderMessage(message: Message) {
    return (
      <MessageBody text={message.text || ''} time={Date.parse(message.createdAt)}>
        {renderAttachments(message.attachments)}
        {message.reminderTaskId && <ReminderActions key={message.id} message={message} tasks={tasks} />}
      </MessageBody>
    );
  }

  const headingMessage = selected ?? group;
  const deleteTitle = deleteTarget ? (deleteTarget.scope === 'group' ? groupTitle(deleteTarget.message) : deleteTarget.message.title) : '';
  const deleteGroupCount = deleteTarget?.scope === 'group' ? (deleteTarget.message.group?.count ?? 1) : 1;
  return (
    <>
    <SideDrawer
      mobilePage={matchMedia(mobilePageQuery).matches}
      title={selected?.title ?? (group ? groupTitle(group) : '工作台消息')}
      titleIcon={headingMessage ? <MessageSourceIcon message={headingMessage} heading /> : <Bell size={20} aria-hidden="true" />}
      onBack={selected || group ? goBack : undefined}
      backLabel="返回消息列表"
      closeLabel="关闭工作台消息"
      onClose={dismissMessages}
      width={selected || group ? 520 : 380}
      className="workbench-message-drawer"
      bodyClassName="workbench-message-drawer-body"
    >
      {() => (
        <>
          <div ref={listNode} className="workbench-message-list" data-returning={returning || undefined} onAnimationEnd={() => setReturning(false)} hidden={!!selected || !!group}>
            {unreadCount > 0 && (
              <div className="workbench-message-list-actions">
                <div className="workbench-unread-actions">
                  <span>{unreadCount} 条未读</span>
                  <button type="button" className="text-button" disabled={savingAll || pending} onClick={() => void markRead()}>
                    {savingAll ? '正在标为已读' : '全部标为已读'}
                  </button>
                </div>
              </div>
            )}
            {messages.map(message => (
              <MessageRow
                key={message.group?.key??message.id}
                message={message}
                grouped={!!message.group}
                onContextMenu={openContextMenu}
                onOpen={() => {
                  dismissContextMenu();
                  setReturning(false);
                  if (message.group) {
                    threadPositioned.current = false;
                    threadScroll.current = 'latest';
                    setGroup(message);
                    const gKey = message.group.key??`${message.group.type}:${message.group.title ?? message.id}`;
                    const cached = groupHistoryCache.get(gKey);
                    if (cached && cached.messages.length > 0) {
                      setHistory(cached.messages);
                      setHistoryNext(cached.next);
                      void loadHistory(message, undefined, true);
                    } else {
                      setHistory([]);
                      setHistoryNext(null);
                      void loadHistory(message);
                    }
                  } else {
                    setSelected(message);
                    if (message.unread) void markRead(message.id);
                  }
                }}
              />
            ))}
            {pending && <p className="pending-status workbench-message-loading" role="status">正在读取消息…</p>}
            {error && (
              <div role="alert">
                暂时无法读取消息。{' '}
                <button className="text-button" type="button" onClick={() => void load(next ?? undefined)}>重试</button>
              </div>
            )}
            {!pending && !error && !messages.length && <ResourceEmptyState title="暂无消息" />}
            {!pending&&!error&&!savingAll&&next&&<div ref={listBoundary} className="workbench-message-boundary" aria-hidden="true"/>}
          </div>
          {group && (
            <section className="workbench-message-thread" ref={detail} aria-label="消息历史">
              {historyPending && !history.length && <p className="pending-status workbench-message-loading" role="status">正在读取消息…</p>}
              {historyPending && history.length > 0 && <p className="pending-status workbench-message-thread-more" role="status">正在读取更早消息…</p>}
              {historyError&&<div role="alert">暂时无法读取消息。 <button className="text-button" type="button" onClick={()=>void loadHistory(group,historyNext??undefined)}>重试</button></div>}
              {!historyPending&&!historyError&&historyNext&&<div ref={historyBoundary} className="workbench-message-boundary" aria-hidden="true"/>}
              {[...history].reverse().map(message => (
                <article className="workbench-message-detail" key={message.id}
                  onContextMenu={event => {
                    if ((event.target as Element).closest('a,button,input,textarea')) return;
                    if (window.getSelection()?.toString().trim()) return;
                    event.preventDefault();
                    openContextMenu(message, 'single', event.clientX, event.clientY, event.currentTarget);
                  }}>
                  {renderMessage(message)}
                </article>
              ))}
            </section>
          )}
          {selected && (
            <article className="workbench-message-detail" ref={detail}>
              {renderMessage(selected)}
            </article>
          )}
          <div ref={contextMenu} className="workbench-tool-menu" popover="manual" role="group"
            aria-label={contextTarget ? `${contextTarget.scope === 'group' ? groupTitle(contextTarget.message) : contextTarget.message.title}的操作` : '消息操作'}
            onKeyDown={event => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              dismissContextMenu(true);
            }}>
            {contextTarget && (
              <>
                <strong>{contextTarget.scope === 'group' ? groupTitle(contextTarget.message) : contextTarget.message.title}</strong>
                {contextTarget.message.unread && contextTarget.scope === 'single' && (
                  <button type="button" onClick={() => {
                    const id = contextTarget.message.id;
                    dismissContextMenu();
                    void markRead(id);
                  }}>
                    <Check size={16} aria-hidden="true" />标为已读
                  </button>
                )}
                <button type="button" className="workbench-menu-danger" onClick={() => {
                  const chosen = contextTarget;
                  dismissContextMenu();
                  setDeleteError('');
                  setDeleteTarget(chosen);
                }}>
                  <Trash2 size={16} aria-hidden="true" />
                  {contextTarget.scope === 'group' && (contextTarget.message.group?.count ?? 1) > 1
                    ? `删除这组消息（${contextTarget.message.group?.count} 条）`
                    : '删除消息'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </SideDrawer>
    {deleteTarget && (
      <ConfirmDialog
        title={deleteTarget.scope === 'group' && deleteGroupCount > 1 ? '删除这组消息？' : '删除这条消息？'}
        description={deleteTarget.scope === 'group' && deleteGroupCount > 1
          ? `将永久删除「${deleteTitle}」中的全部 ${deleteGroupCount} 条消息及附件，删除后无法恢复。`
          : `删除「${deleteTitle}」${deleteTarget.message.attachments.length ? '及其附件' : ''}后无法恢复。`}
        danger
        busy={deleting}
        error={deleteError}
        confirmLabel="确认删除"
        busyLabel="正在删除"
        onCancel={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(''); } }}
        onConfirm={() => void confirmDelete()}
      />
    )}
    </>
  );
}

function appendMessages(items:Message[],page:Message[],byGroup=false){
  const key=(item:Message)=>(byGroup?item.group?.key:undefined)??item.id;
  const existing=new Set(items.map(key));
  return [...items,...page.filter(item=>!existing.has(key(item)))];
}

export function AttachmentIcon({name}: {name: string}) {
  const ext = /\.([a-z0-9]{1,4}|markdown)$/i.exec(name)?.[1].toUpperCase().replace('MARKDOWN','MD');
  return <span className="df-file-icon" data-ext={ext} data-long={ext?.length===4||undefined} aria-hidden="true">
    <File size={38} fill="currentColor" strokeWidth={1} />
  </span>;
}

function MessageSourceIcon({ message, heading = false }: { message: Message; heading?: boolean }) {
  const haystack = `${message.source || ''} ${message.title || ''} ${message.group?.title || ''}`;
  const isTodo = message.reminderTaskId || /待办|提醒|日程/.test(haystack);
  const isAlert = message.kind === 'alert' || /告警|异常|故障|监控|离线|失败/.test(haystack);
  const isReport = message.kind === 'report' || /日报|周报|汇总|巡检|简报/.test(haystack);
  const isNews = /资讯|头条|新闻/.test(haystack);

  const tone = isTodo ? 'tone-todo' : isAlert ? 'tone-alert' : isNews ? 'tone-news' : isReport ? 'tone-brief'
    : message.kind === 'file' ? 'tone-file' : message.group?.type === 'session' ? 'tone-session'
    : message.group?.type === 'project' ? 'tone-project' : 'tone-notice';
  const Icon = isTodo ? AlarmClock : isAlert ? ShieldAlert : isNews ? Newspaper : isReport ? Sun
    : message.kind === 'file' ? FileText : message.group?.type === 'session' ? MessageSquare
    : message.group?.type === 'project' ? Folder : message.kind === 'report' ? FileBarChart2 : Bell;
  const cls = heading ? 'workbench-message-heading-icon' : 'workbench-message-source-icon';

  return (
    <span className={`${cls} is-badge ${tone}`} aria-hidden="true">
      <Icon size={heading ? 14 : 20} strokeWidth={2.1} />
    </span>
  );
}

const MessageRow = memo(function MessageRow({ message, grouped, onOpen, onContextMenu }: { message: Message; grouped: boolean; onOpen: () => void; onContextMenu: (message: Message, scope: 'single' | 'group', x: number, y: number, trigger: HTMLElement) => void }) {
  const rowRef = useRef<HTMLButtonElement>(null);
  const scope: 'single' | 'group' = grouped && (message.group?.count ?? 1) > 1 ? 'group' : 'single';
  const showMenu = useCallback((x: number, y: number) => {
    if (rowRef.current) onContextMenu(message, scope, x, y, rowRef.current);
  }, [message, scope, onContextMenu]);
  const { claimContext, suppressClick, pointerEvents } = useWorkbenchLongPress(showMenu, () => true);
  const title = grouped ? groupTitle(message) : message.title;
  const summary = cleanSummaryMarkdown(message.text || '');
  const excerpt=[summary,message.attachments[0]?.name,message.title,message.source]
    .find(value=>value&&value!==title);
  return (
    <button
      ref={rowRef}
      type="button"
      className="workbench-message-row"
      data-unread={message.unread||undefined}
      aria-keyshortcuts="Shift+F10"
      onContextMenu={event => {
        event.preventDefault();
        if (!claimContext()) showMenu(event.clientX, event.clientY);
      }}
      onKeyDown={event => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        showMenu(0, 0);
      }}
      {...pointerEvents}
      onClick={event => {
        if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; }
        onOpen();
      }}
    >
      <MessageSourceIcon message={message} />
      <span className="workbench-message-row-text">
        <strong>{title}</strong>
        {excerpt&&<span className="workbench-message-meta workbench-message-excerpt">{excerpt}</span>}
      </span>
      <span className="workbench-message-row-end">
        {message.unread && <span className="workbench-message-dot" aria-label="未读" />}
        <time className="workbench-message-meta" dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
        <ChevronRight size={17} aria-hidden="true" />
      </span>
    </button>
  );
});
