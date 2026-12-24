import {useEffect,useState} from 'react';

const endpoint='/api/workbench/push';
const worker='/sw.js';
export function workbenchPushSupported(){
  return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function send(method:string,path:string,data:{accountId:string;endpoint:string;keys?:object}){
  const response=await fetch(endpoint+path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(data),
    cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error('暂时无法更新通知设置，请重试。');
  return response.json() as Promise<{enabled:boolean}>;
}
async function currentSubscription(){
  const registration=await navigator.serviceWorker.getRegistration('/');
  return registration?.pushManager.getSubscription();
}
export async function unsubscribeWorkbenchPush(accountId:string,loggingOut=false){
  if(!workbenchPushSupported())return;
  const subscription=await currentSubscription();
  if(subscription){
    try{await send('DELETE','',{accountId,endpoint:subscription.endpoint});}
    catch(error){if(!loggingOut)throw error;}
    await subscription.unsubscribe();
  }
  await navigator.clearAppBadge?.().catch(()=>{});
}
async function prepare(accountId:string){
  const response=await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error('暂时无法读取通知设置。');
  const {publicKey}=await response.json() as {publicKey:string};
  const raw=atob(publicKey.replace(/-/g,'+').replace(/_/g,'/'));
  const key=Uint8Array.from(raw,c=>c.charCodeAt(0));
  await navigator.serviceWorker.register(worker);
  const registration=await navigator.serviceWorker.ready;
  const subscription=await registration.pushManager.getSubscription();
  const enabled=subscription?await send('POST','/status',{accountId,endpoint:subscription.endpoint}).then(value=>value.enabled):false;
  return {registration,key,enabled};
}

function friendlyPushError(problem:unknown,fallback='暂时无法更新通知设置，请稍后重试。'){
  if(typeof Notification!=='undefined'&&Notification.permission==='denied'){
    return '请在系统通知设置中允许通知后重试。';
  }
  const msg=problem instanceof Error?problem.message:typeof problem==='string'?problem:'';
  if(!msg)return fallback;
  if(/push service|subscribe|registration failed|fcm/i.test(msg)){
    return '当前浏览器推送服务暂不可达，请检查网络或改用其他浏览器重试。';
  }
  if(/service\s*worker/i.test(msg)){
    return '通知组件初始化失败，请刷新页面后重试。';
  }
  if(/failed to fetch|fetch failed|network|load failed|abort|timeout/i.test(msg)){
    return '网络连接异常或超时，暂时无法同步通知设置，请稍后重试。';
  }
  if(/notallowed|permission|denied/i.test(msg)){
    return '请在系统通知设置中允许通知后重试。';
  }
  if(/[\u4e00-\u9fff]/.test(msg)&&!/[A-Za-z]{4,}/.test(msg))return msg;
  return fallback;
}

export default function WorkbenchPushControl({accountId}:{accountId:string}){
  const [settings,setSettings]=useState<Awaited<ReturnType<typeof prepare>>>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!workbenchPushSupported())return;
    let active=true;
    prepare(accountId).then(result=>{if(active)setSettings(result);})
      .catch(error=>{if(active)setError(friendlyPushError(error,'暂时无法读取通知设置，请重试。'));});
    return ()=>{active=false;};
  },[accountId,attempt]);
  if(!workbenchPushSupported())return <p className="account-note">{window.isSecureContext?'此浏览器暂不支持系统通知。使用 iPhone 或 iPad 时，请从主屏幕打开已添加的网页 App。':'请从本站的 HTTPS 域名打开个人中心，开启系统通知。'}</p>;
  const toggle=async()=>{
    if(!settings){
      setError('');setAttempt(value=>value+1);return;
    }
    setBusy(true);setError('');
    try{
      if(settings.enabled)await unsubscribeWorkbenchPush(accountId);
      else{
        const subscription=await settings.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:settings.key});
        await send('POST','',{accountId,endpoint:subscription.endpoint,keys:subscription.toJSON().keys});
      }
      setSettings({...settings,enabled:!settings.enabled});
    }catch(problem){
      setError(friendlyPushError(problem));
    }finally{setBusy(false);}
  };
  return <>
    <p className="account-note">在本设备接收工作台新消息的系统通知。</p>
    <button className="btn btn-primary account-primary" type="button" disabled={busy||(!settings&&!error)} onClick={()=>void toggle()}>
      {settings?.enabled?'关闭系统通知':settings?'开启系统通知':error?'重试通知设置':'正在读取通知设置…'}
    </button>
    {error&&<p className="account-note" role="status">{error}</p>}
  </>;
}
