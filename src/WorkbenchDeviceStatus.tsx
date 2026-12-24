import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Layers,TriangleAlert,ArrowUpRight,HardDrive,LaptopMinimal,Monitor,RefreshCw,Server} from 'lucide-react';
import WorkbenchEditor from './WorkbenchEditor';
import {settingsPath} from './workbenchPreferences';
import type {WorkbenchTool as Tool} from './WorkbenchToolActions';

export type DevicePanel='logs'|'metrics'|null;
type Capacity=[used:number,total:number];
type Device={id:string;name:string;cpu?:number;memory?:number;disk?:number;memoryBytes?:Capacity;diskBytes?:Capacity;memoryTotal?:number;diskTotal?:number};
type Incident={name:string;reason:string;detail?:string;at:number;end?:number};
type Sample={devices:Device[];events?:Incident[]};
const stamp=(at:number)=>new Date(at).toLocaleString('zh-CN',{hour12:false});
function incidentTime({at,end}:Incident){
  if(!end)return stamp(at)+' · 未确认恢复';
  if(end===at)return stamp(at);
  const sameDay=new Date(at).toDateString()===new Date(end).toDateString();
  return stamp(at)+' 至 '+(sameDay?new Date(end).toLocaleTimeString('zh-CN',{hour12:false}):stamp(end));
}
const columns=[['cpu','CPU'],['memory','内存'],['disk','硬盘']] as const;
function deviceIcon(id:string,name:string){
  const hay=(id+' '+name).toLowerCase();
  if(/nas|server|node|vps|cloud|linux/.test(hay))return Server;
  if(/macbook|laptop|book/.test(hay))return LaptopMinimal;
  if(/mini|studio|box/.test(hay))return HardDrive;
  return Monitor;
}
const capacityNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1,useGrouping:false});
function capacityLabel(total:number,used?:number){
  const divisor=total>=1e12?1e12:1e9;
  const amount=capacityNumber.format(total/divisor);
  const unit=divisor===1e12?'TB':'GB';
  return used===undefined?'-/'+amount+unit:capacityNumber.format(used/divisor)+' / '+amount+' '+unit;
}


function deviceEntry(deviceId:string,tools:Tool[]){
  const matches=tools.filter(t=>t.device===deviceId&&t.revision!=='bookmark'&&/^https?:\/\//i.test(t.url));
  if(!matches.length)return undefined;
  return matches.find(t=>t.id===deviceId||/dsm|nas|panel|netdata|monitor|系统/i.test(t.id+' '+t.title))??matches[0];
}
export default function DeviceStatus({active,tools=[],details,setDetails}:{active:boolean;tools?:Tool[];details:DevicePanel;setDetails:(panel:DevicePanel)=>void}){
  const [history,record]=useState<Sample[]>([]);
  const sample=history[history.length-1];
  const devices=sample?.devices??[];
  const [error,setError]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [retry,setRetry]=useState(0);
  const last=useRef({at:0,retry:0});
  const links=useMemo(()=>new Map(sample?.devices.map(d=>[d.id,deviceEntry(d.id,tools)])??[]),[sample,tools]);
  useEffect(()=>{
    if(!active)return;
    const timeoutMs=15_000;
    let stopped=false;
    let pending:{controller:AbortController;started:number}|undefined;
    async function refresh(force=false){
      if(!force&&(document.hidden||stopped||(pending&&Date.now()-pending.started<timeoutMs)))return;
      if(stopped)return;
      pending?.controller.abort();
      const attempt={controller:new AbortController(),started:Date.now()};
      pending=attempt;
      if(force)setRefreshing(true);
      const timeout=window.setTimeout(()=>attempt.controller.abort(),timeoutMs);
      try{
        const res=await fetch(settingsPath+'/device-health'+(force?'?fresh=1':''),{cache:'no-store',signal:attempt.controller.signal});
        if(!res.ok)throw Error();
        const data:Sample=await res.json();
        if(!Array.isArray(data.devices))throw Error();
        if(!stopped&&pending===attempt){last.current.at=Date.now();record(h=>[...h.slice(-9),data]);setError(false);}
      }catch{
        if(!stopped&&pending===attempt)setError(true);
      }finally{
        window.clearTimeout(timeout);
        if(pending===attempt){pending=undefined;if(!stopped)setRefreshing(false);}
      }
    }
    const force=last.current.retry!==retry;
    last.current.retry=retry;
    if(force||Date.now()-last.current.at>=60_000)void refresh(force);
    else setRefreshing(false);
    const timer=window.setInterval(()=>void refresh(false),60_000);
    const onVisible=()=>void refresh(false);
    document.addEventListener('visibilitychange',onVisible);
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)void refresh(false);};
    window.addEventListener('pageshow',restore);
    window.addEventListener('online',onVisible);
    return ()=>{
      stopped=true;
      pending?.controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('online',onVisible);
    };
  },[active,retry]);

  const state=!sample?.devices.length?<div className="desk-device-state">
    <span className={!error&&!sample?'pending-status':undefined} role="status">{error?'设备数据暂不可用':sample?'设备采集尚未启用':'正在读取设备状态…'}</span>
    {error&&<button type="button" onClick={()=>{setError(false);setRetry(count=>count+1);}}>重试</button>}
  </div>:null;
  const refreshNow=()=>setRetry(count=>count+1);
  const table=state??<table className="desk-device-table" aria-label="设备使用率">
      <thead><tr><th scope="col"><span className="desk-device-th-head"><span>设备</span><button type="button" className="desk-device-refresh" data-spinning={refreshing||undefined} disabled={refreshing} aria-label="立即刷新设备状态" title="立即刷新设备状态" onClick={refreshNow}><RefreshCw size={12} strokeWidth={2.1}/></button></span></th>{columns.map(([key,label])=><th key={key} scope="col">{label}</th>)}</tr></thead>
      <tbody>{devices.map(device=>{
        const Icon=deviceIcon(device.id,device.name);
        const entry=links.get(device.id);
        return <tr key={device.id} data-unavailable={device.cpu===undefined||undefined} title={device.cpu===undefined?'设备离线或暂无法读取数据':undefined}>
          <th scope="row"><span className="desk-device-identity">
            <span className="desk-device-icon" aria-hidden="true"><Icon size={15} strokeWidth={1.75}/></span>
            <span className="desk-device-name" data-offline={device.cpu===undefined||undefined}>
              {entry?<a className="desk-device-link" href={entry.url} target="_blank" rel="noopener noreferrer" title={'打开 '+entry.title}><span>{device.name}</span><ArrowUpRight size={12} aria-hidden="true"/></a>:<span className="desk-device-label">{device.name}</span>}
              {device.cpu===undefined&&<span className="desk-device-offline-dot" role="img" aria-label="未读到" title="未读到"/>}
            </span>
          </span></th>
          {columns.map(([key,label])=>{
            const value=device.cpu===undefined?undefined:device[key];
            const bytes=key==='memory'?device.memoryBytes:key==='disk'?device.diskBytes:undefined;
            const total=bytes?.[1]??(key==='memory'?device.memoryTotal:key==='disk'?device.diskTotal:undefined);
            const capacity=total?capacityLabel(total,value===undefined?undefined:bytes?.[0]):undefined;
            const tone=value===undefined?'offline':value>=95?'danger':value>=(key==='disk'?85:80)?'warning':'normal';
            const status=tone==='danger'?'告警':tone==='warning'?'偏高':'正常';
            const series=history.map(s=>s.devices.find(d=>d.id===device.id)?.[key]);
            const recent=series.slice(series.lastIndexOf(undefined)+1) as number[];
            const trend=value!==undefined&&recent.length>1?'最近 '+recent.length+' 次采样，'+recent[0]+'% → '+value+'%':'';
            return <td key={key} data-tone={tone} title={trend||undefined}>
              <span className="desk-device-metric-label" aria-hidden="true">{label}</span>
              <span className="desk-device-value" aria-hidden={value!==undefined}>
                {value===undefined?<span role="img" aria-label="暂无数据">-%</span>:<span>{value}%</span>}
                {capacity&&<small className="desk-device-capacity" title={(value===undefined?'总容量 ':'已用 / 总容量 ')+capacity}>{capacity.replace(' / ','/')}</small>}
              </span>
              <span className="desk-device-gauge">
                <span className="desk-device-track" style={{'--usage':(value??0)+'%'} as CSSProperties}>
                  {value!==undefined&&<meter aria-label={device.name+' '+label} aria-valuetext={[value+'%',status,capacity,trend].filter(Boolean).join('，')}
                    min={0} max={100} value={value}/>}
                </span>
                {value!==undefined&&tone!=='normal'&&<span className="desk-device-alert" aria-hidden="true">{status}</span>}
              </span>
            </td>;
          })}
        </tr>;
      })}</tbody>
    </table>;
  const online=devices.filter(d=>d.cpu!==undefined);
  const missing=devices.length-online.length;
  const peaks=columns.map(([key,label])=>({label,value:Math.max(-1,...online.map(d=>d[key]??-1))}));
  const stale=!state&&error&&<small className="desk-device-stale" role="status">更新失败 · 显示上次数据</small>;
  return <>
    {stale}
    {!state&&<button type="button" className="desk-health-summary" onClick={()=>setDetails('metrics')}>
      <b className="desk-health-count">{online.length} 台在线{missing>0&&' · '+missing+' 台暂无数据'}　查看用量 ›</b>
      <span>最高用量</span>
      {peaks.map(({label,value})=><span key={label}>{label} <b>{value<0?'—':value+'%'}</b></span>)}
      {devices.map(d=><span className="desk-health-line" key={d.id}>
        <span>{d.name}</span><b>{d.cpu===undefined?'未读到':columns.map(([key])=>d[key]===undefined?'—':d[key]+'%').join(' / ')}</b>
      </span>)}
    </button>}
    {details!=='metrics'&&table}
    {details&&<WorkbenchEditor browse title={details==='logs'?'异常日志':'设备状态'} close={()=>setDetails(null)} save={async()=>{}} done="">
      {stale}
      {details==='metrics'||state?table:<IncidentList sample={sample}/>}
    </WorkbenchEditor>}
  </>;
}

function IncidentList({sample}:{sample:Sample}){
  const [selected,select]=useState('');
  const events=sample.events??[];
  const counts=new Map<string,number>();
  for(const event of events)counts.set(event.name,(counts.get(event.name)??0)+1);
  const active=counts.has(selected)?selected:'';
  const rows=active?events.filter(event=>event.name===active):events;
  return <section className="desk-incidents">
    {!events.length?<p>{sample.events?'最近 30 天暂无异常':'异常记录暂不可用'}</p>:
      <div className="desk-incident-layout" data-long={events.length>6||undefined}>
        {counts.size>1&&<div role="group" aria-label="按设备筛选" className="desk-sections">
          {['',...counts.keys()].map(name=>{
            const device=sample.devices.find(d=>d.name===name);
            const Icon=!name?Layers:deviceIcon(device?.id??'',name);
            return <button key={name} type="button" aria-pressed={name===active} onClick={()=>select(name)}>
              <Icon size={16} aria-hidden="true"/><span>{name||'全部设备'}</span><small>{name?counts.get(name):events.length}</small>
            </button>;
          })}
        </div>}
        <ol key={active} tabIndex={0} aria-label="最近异常记录">{rows.map((event,i)=>
          <li key={i}>
            <TriangleAlert size={15} aria-hidden="true"/>
            <b>{event.name} · {event.reason}</b>
            <small className="desk-incident-time">{incidentTime(event)}</small>
            {event.detail&&<small>{event.detail.replace(/(\d) (?=ms|°C|次)/g,'$1\u00a0')}</small>}
          </li>)}</ol>
      </div>}
  </section>;
}
