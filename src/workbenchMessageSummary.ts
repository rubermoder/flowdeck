import {useCallback,useEffect,useRef,useState} from 'react';

export const workbenchMessagesEndpoint='/api/workbench/messages';
type Latest={id:string;title:string;createdAt:string};
type Summary={latest:Latest|null;unreadCount:number};
type AccountSummary={accountId:string;summary?:Summary;failed?:boolean};

export function useWorkbenchMessageSummary(accountId?:string){
  const [entry,setEntry]=useState<AccountSummary>();
  const identity=useRef(accountId);
  identity.current=accountId;
  const pending=useRef<AbortController|null>(null);

  const refresh=useCallback(()=>{
    if(!accountId||pending.current)return;
    const request=new AbortController();
    pending.current=request;
    const active=()=>!request.signal.aborted&&identity.current===accountId;
    void fetch(workbenchMessagesEndpoint+'?limit=1',{signal:request.signal,cache:'no-store'})
      .then(async response=>{
        if(response.status===401||response.status===403){
          if(active())setEntry({accountId,failed:true});
          return;
        }
        if(!response.ok)throw Error('暂时无法读取消息。');
        const result=await response.json() as {messages:Latest[];unreadCount:number};
        const latest=result.messages[0];
        if(active())setEntry({accountId,summary:{latest:latest?{id:latest.id,title:latest.title,createdAt:latest.createdAt}:null,unreadCount:result.unreadCount}});
      }).catch(()=>{
        if(active())setEntry(current=>({accountId,summary:current?.accountId===accountId?current.summary:undefined,failed:true}));
      }).finally(()=>{if(pending.current===request)pending.current=null;});
  },[accountId]);

  useEffect(()=>{
    if(!accountId){setEntry(undefined);return;}
    refresh();
    const refreshVisible=()=>{if(document.visibilityState==='visible')refresh();};
    const timer=window.setInterval(refreshVisible,60000);
    document.addEventListener('visibilitychange',refreshVisible);
    window.addEventListener('focus',refresh);
    return ()=>{
      pending.current?.abort();
      pending.current=null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refreshVisible);
      window.removeEventListener('focus',refresh);
    };
  },[accountId,refresh]);

  const acknowledge=useCallback((unreadCount:number)=>{
    if(!accountId||identity.current!==accountId)return;
    pending.current?.abort();
    pending.current=null;
    setEntry(current=>({accountId,summary:{latest:current?.accountId===accountId?current.summary?.latest??null:null,unreadCount}}));
  },[accountId]);
  const current=entry?.accountId===accountId?entry:undefined;
  const unreadCount=current?.summary?.unreadCount;
  useEffect(()=>{
    if(unreadCount===undefined||typeof Notification==='undefined'||Notification.permission!=='granted')return;
    if(unreadCount>0)void navigator.setAppBadge?.(unreadCount).catch(()=>{});
    else void navigator.clearAppBadge?.().catch(()=>{});
  },[unreadCount]);
  return {summary:current?.summary,failed:current?.failed??false,refresh,acknowledge};
}
