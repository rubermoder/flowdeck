import type {WorkbenchView} from './workbenchView';
import type {Preferences} from './workbench-scenes/preferences';

export type SearchSettings={name:string;custom:{name:string;url:string}[];suggest:boolean;history:boolean;directAppEnter?:boolean};
export type Folder={id:string;name:string;group:string;items:string[]};
// randomUUID is not available on the legacy HTTP entry.
export function deskId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
}
export const widgets=['消息','收藏','待办','日历','服务','设备状态','天气','便签'] as const;
export type Widget=typeof widgets[number];
export type WidgetPosition={column:number;row:number;columns:number};
export type Bookmark={id:string;title:string;url:string;group:string;icon?:string;description?:string;host?:string};
// NAS 多主机来源色：低饱和色板，仅用于卡片细边与图标角标，保持原有玻璃质感。
export const DEFAULT_NAS_HOSTS:Record<string,string>={'192.168.5.19':'NAS19','192.168.5.22':'NAS22'};
const NAS_HOST_ACCENTS:Record<string,string>={NAS19:'#5fb8ff',NAS22:'#f0b45c'};
const NAS_HOST_PALETTE=['#84d6a5','#c8a2ff','#f28fa0','#69d1cf','#8fb4ff','#e5c979'];
export function nasHostAccent(host:string){
  if(NAS_HOST_ACCENTS[host])return NAS_HOST_ACCENTS[host];
  let h=0;for(let i=0;i<host.length;i++)h=(h*31+host.charCodeAt(i))>>>0;
  return NAS_HOST_PALETTE[h%NAS_HOST_PALETTE.length];
}
export const bookmarkIconPattern=/^[a-f0-9]{32}\.(png|jpg|webp|ico|svg)$/;
export function savedBookmarkIconUrl(icon?:string){
  return icon&&bookmarkIconPattern.test(icon)?settingsPath+'/bookmark-icons/'+icon:undefined;
}
export type Layout={removedGroups?:string[];positions?:Record<string,WidgetPosition>;bookmarks?:Bookmark[];widgets?:{id:string;kind:Widget;group:string;position?:WidgetPosition}[];pins?:string[];aliases?:Record<string,string>;groups:string[];tools:string[];assignments:Record<string,string>;sizes:Record<string,string>;folders:Folder[]};
export type DeskTask={cycle?:import("../server/task-cycle.mjs").Cycle;duration?:number;allDay?:boolean;memo?:boolean;id:string;text:string;description?:string;done:boolean;completedAt?:number;doing?:boolean;paused?:boolean;remindAt?:number;reminderOffsets?:number[];snoozeAt?:number;habit?:boolean;priority?:number;recurrence?:string;date?:string};
export const taskLanes=['待办','进行中','暂停中','已完成'] as const;
export const laneOf=(task:DeskTask)=>task.done?'已完成':task.paused?'暂停中':task.doing?'进行中':'待办';
export type DeskData={note?:string;digest?:boolean;alerts?:boolean;tasks?:DeskTask[];city?:string;used?:Record<string,number>};
export type AccountSettings={layoutHistory?:{at:number;layout:Layout}[];desk?:DeskData;appearance?:Partial<Preferences>;search?:Partial<SearchSettings>;layout?:Partial<Layout>;wallpaper?:string};
export const todoRoot='/api/workbench/opentodo/';
export const settingsPath='/api/workbench/preferences';
const tasks=new WeakMap<WorkbenchView,Promise<AccountSettings>>();

type TaskEdit={previous:DeskTask[];tasks:DeskTask[];changed:string}|{refresh:true};
async function writeToken(view:WorkbenchView){
  const auth=view.grant&&Date.now()-view.grant.at<30000?view.grant:await fetch('/api/workbench',{cache:'no-store'}).then(r=>r.json());
  if(!auth.preferencesToken||auth.preferencesOwner!==view.accountId||!view.catalog)
    throw Error('账号已变化，请刷新工作台后重试。');
  return auth.preferencesToken as string;
}
export async function settingsSender(view:WorkbenchView){
  const token=await writeToken(view);
  async function send(path:string,body:BodyInit,fileName?:string){
    const response=await fetch(settingsPath+path,{method:'PUT',body,keepalive:typeof body==='string'&&new Blob([body]).size<48000,headers:{
      ...(fileName?{'x-file-name':encodeURIComponent(fileName)}:{}),
      'content-type':fileName||path.startsWith('/upload')?'application/octet-stream':'application/json','x-resource-token':token,
    }});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(result.error||'设置保存失败，请稍后重试。');
    return result;
  }
  return send;
}
async function write(view:WorkbenchView,patch:AccountSettings,file?:File,edit?:TaskEdit,silent?:boolean){
  const send=await settingsSender(view);
  let upload;
  if(file){
    const ext=file.type.split('/')[1].replace('jpeg','jpg');
    const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const size=512*1024;
    for(let offset=0;offset<file.size;offset+=size)
      await send('/upload?key='+key+'&ext='+ext+'&offset='+offset,file.slice(offset,offset+size));
    upload={key,size:file.size};
  }
  const {preferences}=await send(edit?'/tasks':'',JSON.stringify(edit??{...patch,upload,...(silent?{silent:true}:undefined)}));
  if(!preferences||!view.catalog)throw Error('无法确认账号设置，请刷新后检查。');
  view.catalog={...view.catalog,preferences};
  return preferences as AccountSettings;
}

export async function saveBookmarkIcon(view:WorkbenchView,payload:{iconPng?:string;url?:string}){
  const send=await settingsSender(view);
  const {icon}=await send('/bookmark-icon',JSON.stringify(payload)) as {icon?:string|null};
  return typeof icon==='string'&&bookmarkIconPattern.test(icon)?icon:null;
}

// 从本地 Docker/内网地址批量刷新书签图标（服务端只接受内网地址，避免 SSRF）。
// 返回 url -> icon id 映射；没抓到的地址不会出现在结果里。
export async function refreshBookmarkIcons(view:WorkbenchView,urls:string[]){
  if(!view.catalog?.integrations?.lan)return new Map<string,string>();
  const unique=[...new Set(urls.filter(u=>/^https?:\/\//i.test(u)))];
  if(!unique.length)return new Map<string,string>();
  const map=new Map<string,string>();
  for(let i=0;i<unique.length;i+=12){
    const res=await fetch('/api/workbench/docker/icons',{method:'POST',headers:{'x-resource-token':await writeToken(view),'content-type':'application/json'},
      body:JSON.stringify({urls:unique.slice(i,i+12)})});
    const data=await res.json().catch(()=>({})) as {icons?:{url:string;icon?:string|null}[];error?:string};
    if(!res.ok)throw Error(data.error||'刷新图标失败。');
    for(const item of data.icons??[])if(item.icon&&bookmarkIconPattern.test(item.icon))map.set(item.url,item.icon);
  }
  return map;
}

export type HdIconItem={name:string;type:string;thumb:string};
// 搜索 HD-Icons 图标库（服务端代理内网的 HD-Icons 服务）。
export async function searchHdIcons(q:string):Promise<HdIconItem[]>{
  const res=await fetch('/api/workbench/hd-icons/search?q='+encodeURIComponent(q));
  const data=await res.json().catch(()=>({})) as {items?:HdIconItem[];error?:string};
  if(!res.ok)throw Error(data.error||'搜索图标库失败。');
  return data.items??[];
}
// 选用图标库里的一个图标：服务端下载并存入当前账号的图标目录，返回 icon id。
export async function pickHdIcon(view:WorkbenchView,{name,type}:HdIconItem):Promise<string|null>{
  const res=await fetch('/api/workbench/hd-icons/pick',{method:'POST',headers:{'x-resource-token':await writeToken(view),'content-type':'application/json'},
    body:JSON.stringify({name,type})});
  const data=await res.json().catch(()=>({})) as {icon?:string;error?:string};
  if(!res.ok)throw Error(data.error||'获取图标失败。');
  return typeof data.icon==='string'&&bookmarkIconPattern.test(data.icon)?data.icon:null;
}

export function saveSettings(view:WorkbenchView,patch:AccountSettings,file?:File,edit?:TaskEdit,silent?:boolean){
  const next=()=>write(view,patch,file,edit,silent);
  const job=tasks.get(view)?.then(next,next)??next();
  tasks.set(view,job);
  return job;
}
