import {useEffect,useRef,useState} from 'react';
import ConfirmDialog from './ConfirmDialog';
import {showSiteToast} from './SiteToast';

export default function DeleteConfirmation({item,kind,description,remove,close,title}:{item:{id:string;name:string}|null;kind:'作品'|'资源'|'入口';description:string;remove:(id:string)=>Promise<void>;close:()=>void;title?:string}){
 return item?<DeleteContent key={item.id} item={item} kind={kind} description={description} remove={remove} close={close} title={title}/>:null;
}
function DeleteContent({item,kind,description,remove,close,title}:{item:{id:string;name:string};kind:'作品'|'资源'|'入口';description:string;remove:(id:string)=>Promise<void>;close:()=>void;title?:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),running=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const confirm=async()=>{if(running.current)return;running.current=true;setBusy(true);setError('');try{await remove(item.id);if(mounted.current){showSiteToast({type:'success',text:`${kind}已删除`});close();}}catch(error){if(mounted.current)setError((error as Error).message||'删除失败，请稍后重试');}finally{running.current=false;if(mounted.current)setBusy(false);}};
 return <ConfirmDialog title={title||`删除这个${kind}？`} description={description} danger busy={busy} error={error} confirmLabel="确认删除" busyLabel="正在删除" onCancel={close} onConfirm={()=>void confirm()}/>;
}
