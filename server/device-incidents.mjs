import {readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const metrics=[
 ['cpu','CPU',95,'%'],['memory','内存',95,'%'],['disk','磁盘',95,'%'],
 ['wait','I/O 等待',20,'%'],['latency','磁盘平均延迟',100,' ms'],['temp','温度',90,' °C'],['errors','网卡新增错误',1,' 次']
];
function snapshot(d){
 return metrics.filter(([key])=>Number.isFinite(d[key])).map(([key,label,,unit])=>label+' '+d[key]+unit).join(' · ');
}

export async function recordIncidents(directory,{devices,at}){
 const path=join(directory,'device-incidents.json');
 const last=await readFile(path,'utf8').then(JSON.parse).catch(error=>{
  if(error.code==='ENOENT')return {events:[],samples:{}};
  throw error;
 });
 const events=last.events;
 const samples={},totals=Object.create(null);
 for(const d of devices){
  // Keep only capacities across outages, never stale usage or percentages.
  if(d.cpu===undefined)Object.assign(d,last.totals?.[d.id]);
  totals[d.id]={memoryTotal:d.memoryBytes?.[1]??d.memoryTotal,diskTotal:d.diskBytes?.[1]??d.diskTotal};
  const before=last.samples[d.id];
  if(last.at && at-last.at>150000 && before){
   events.unshift({name:d.name,at:last.at,end:at,reason:'采样中断 · 中断前读数',detail:before});
  }
  const detail=snapshot(d);
  const reason=d.cpu===undefined?'未读到设备数据':metrics.filter(([key,,limit])=>d[key]>=limit).map(([,label])=>label+'异常').join('、');
  const open=events.find(e=>e.id===d.id&&!e.end);
  if(open && (open.reason!==reason || at-last.at>150000))open.end=at;
  if(reason && (!open||open.end)){
   events.unshift({id:d.id,name:d.name,at,reason,detail:detail||(before?'上次读数 · '+before:'')});
  }
  samples[d.id]=detail||before;
 }
 const recent=events.filter(e=>!e.end||at-e.end<30*86400000)
  .sort((a,b)=>Number(!!a.end)-Number(!!b.end)||b.at-a.at).slice(0,100);
 await writeFile(path+'.new',JSON.stringify({at,samples,totals,events:recent}),{mode:0o600});
 await rename(path+'.new',path);
 return recent;
}
