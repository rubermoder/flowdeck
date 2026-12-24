import {leaveDialog} from './dialogMotion';
import {followWorkbenchViewport} from './workbenchViewport';
import {useReflow} from './workbenchMotion';
import {Organizer,useCardSelection,SelectIcon} from './WorkbenchOrganize';
import {useAppearance} from './Appearance';
import {ChoiceField} from './WorkbenchFields';
import Bookmarks,{BookmarkEditor,bookmarkDropTypes,bookmarkTitle,checkBookmarkCapacity,dropped,droppedChromeTitle} from './WorkbenchBookmarks';
import Calendar from './WorkbenchCalendar';
import {createPortal,flushSync} from 'react-dom';
import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import SectionIcon from './SectionIcon';
import {BookMarked,Trash2,Pencil,Plus,Image,Shuffle,ThumbsDown,Settings,FolderPlus,Folder as FolderIcon,Star,Tag,LayoutGrid,RefreshCw} from 'lucide-react';
import WorkbenchToolActions, {ToolIcon,WorkbenchToolEditor,type WorkbenchChanges, type WorkbenchTool as Tool} from './WorkbenchToolActions';
import WorkbenchEditor, {showWorkbenchMenu,useWorkbenchLongPress} from './WorkbenchEditor';
import {externalLinkTarget} from './externalLinks';
import {useAccount} from './WorkspaceProvider';
import useWorkbenchDrag, {gridSlots,type WorkbenchDrop} from './useWorkbenchDrag';
import {showSiteToast} from './SiteToast';
import {TaskEditor} from './WorkbenchTasks';
import {DeskLauncher,Status,useStudio,WidgetBody,WidgetCard,widgetIcons} from './WorkbenchStudio';
import {todoRoot,deskId,saveBookmarkIcon,savedBookmarkIconUrl,refreshBookmarkIcons,saveSettings,widgets,DEFAULT_NAS_HOSTS,nasHostAccent,type Bookmark,type Widget,type Folder,type Layout} from './workbenchPreferences';
import {clearBookmarkIconFail,useBookmarkIconSync} from './workbenchBookmarkIcons';
import {FolderCard,folderId} from './WorkbenchFolder';
import {useDeskPages} from './workbenchSlide';
import DeskSearch,{useSearchSettings} from './WorkbenchSearch';
import {Clock,PageDots,DeskSettings,type PagePreview} from './WorkbenchStart';
import {useWallpaper} from './WorkbenchWallpaper';
import ResourceEmptyState from './ResourceEmptyState';
import {clearWorkbenchView,workbenchView,type WorkbenchCatalog,type WorkbenchView} from './workbenchView';
import {useGrid,useSurface} from './workbenchSurface';
import './workbench.css';

const storageKey = 'deskflow-groups';
const orderKey = 'deskflow-group-order';
const toolOrderKey = 'deskflow-tool-order';
const workbenchApi = '/api/workbench';
type SaveTool = (tool: Tool, changes?: WorkbenchChanges) => Promise<void>;
type SaveGroup = (name: string, previous: string | null) => Promise<void>;
type CreateTool = (id: string, changes: WorkbenchChanges) => Promise<void>;

function readGroups(tools: Tool[]): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(tools.flatMap(({id, group}) => {
      const name = typeof saved?.[id] === 'string' ? saved[id].trim().slice(0, 32) : '';
      return name && name !== group ? [[id, name]] : [];
    }));
  } catch {
    return {};
  }
}

function readOrder(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(saved) ? [...new Set(saved.filter(name => typeof name === 'string'))] : [];
  } catch {
    return [];
  }
}

const widgetHints:Record<Widget,string>={
  消息:'最近通知',收藏:'常用入口',待办:'清单与看板',日历:'日程与节假日',
  服务:'服务可用性',设备状态:'资源占用',天气:'城市天气',便签:'随手记录',
};

export default function WorkbenchPage() {
  const {status, workbenchAllowed, workbenchUnavailable, refresh} = useAccount();
  const accountId = status?.account?.id;
  return <main id="main" tabIndex={-1} aria-label="工作台" className="workbench-page">
    {workbenchAllowed === null && !workbenchUnavailable ? <p className="pending-status wrap" role="status" data-desk-pending="">正在核验工作台权限…</p>
      : workbenchAllowed && accountId ? <WorkbenchAccess key={accountId} view={workbenchView(accountId)}/>
      : workbenchUnavailable && accountId ? <p className="wrap" role="status">工作台服务暂时不可用，正在自动重试… <button type="button" className="text-button" onClick={() => void refresh().catch(() => {})}>立即重试</button></p>
      : <p className="wrap">当前账号没有工作台访问权限。</p>}
  </main>;
}

function WorkbenchAccess({view}:{view:WorkbenchView}) {
  const [openingSeed]=useState(()=>Math.random());
  const [settingsRevision,refreshSettings]=useState(0);
  const [catalog,setCatalog]=useState<WorkbenchCatalog|'loading'|'restricted'|'unavailable'>(()=>view.catalog??'loading');
  useEffect(()=>{
    const request=new AbortController(),initial=view.catalog;
    void fetch(workbenchApi,{signal:request.signal,cache:'no-store'}).then(async response=>{
      if([401,403].includes(response.status)){
        if(!request.signal.aborted){
          clearWorkbenchView();
          setCatalog('restricted');
        }
        return;
      }
      if(!response.ok)throw Error('Workbench unavailable');
      const {tools,groups,canManage,preferences,devices,integrations,openTodoApp,taskService,preferencesToken,preferencesOwner}=await response.json();
      if(!request.signal.aborted&&view.accountId===preferencesOwner)view.grant={preferencesToken,preferencesOwner,at:Date.now()};
      if(!request.signal.aborted){
        if(view.catalog===initial){
          view.catalog={tools,groups,canManage,preferences,devices,integrations,openTodoApp,taskService};
          // On a return visit the cached directory can predate a save on another device.
          if(initial&&JSON.stringify(initial.preferences)!==JSON.stringify(preferences)&&
            !document.querySelector('.workbench-tool-editor[open],.workbench-directory[data-dragging=true],.desk-search:focus-within'))
            refreshSettings(value=>value+1);
        }
        setCatalog(view.catalog??'restricted');
      }
    }).catch(()=>{
      if(!request.signal.aborted&&!view.catalog)setCatalog('unavailable');
    });
    return ()=>request.abort();
  },[view]);

  function updateCatalog(update:(current:WorkbenchCatalog)=>WorkbenchCatalog){
    if(!view.catalog)return;
    view.catalog=update(view.catalog);
    setCatalog(view.catalog);
  }

  if (catalog === 'loading') return <p className="pending-status wrap" role="status" data-desk-pending="">正在读取工作台…</p>;
  if (catalog === 'restricted') return <p className="wrap">当前账号没有工作台访问权限。</p>;
  if (catalog === 'unavailable') return <p className="wrap" role="status">暂时无法读取工作台，请刷新后重试。</p>;
  async function write<T>(path: string, method: string, body?: unknown, revision?: string): Promise<T> {
    // Refresh the short-lived management token before a write.
    const auth = await fetch(workbenchApi, {cache: 'no-store'}).then(response => response.json()) as {token?:string};
    if (!auth.token) throw Error('当前账号没有工作台管理权限。');
    const response = await fetch(workbenchApi + path, {
      method,
      headers: {'content-type': 'application/json', 'x-resource-token': auth.token, ...(revision && {'if-match': revision})},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '工作台暂时无法保存，请稍后重试。');
    return result;
  }
  const save: SaveTool = async (tool, changes) => {
    const {tool: updated} = await write<{tool: Tool | null}>(`/${tool.id}`, changes ? 'PUT' : 'DELETE', changes, tool.revision);
    updateCatalog(current=>({
      ...current,
      tools: current.tools.flatMap(item => item.id === tool.id ? updated ? [updated] : [] : [item]),
    }));
  };
  const saveGroup: SaveGroup = async (name, previous) => {
    const updated = await write<Pick<WorkbenchCatalog, 'groups' | 'tools'>>('/groups', previous === null ? 'POST' : 'PUT', {name, previous});
    updateCatalog(current=>({...current,...updated}));
  };
  const createTool: CreateTool = async (id, changes) => {
    const {tool} = await write<{tool: Tool}>('', 'POST', {id,...changes});
    updateCatalog(current=>current.tools.some(item=>item.id===tool.id)?current:{...current,tools:[...current.tools,tool]});
  };
  const tools: Tool[] = [...catalog.tools];
  return <WorkbenchDirectory openingSeed={openingSeed} key={settingsRevision} view={view} tools={tools} groups={catalog.groups ?? [...new Set(catalog.tools.map(tool => tool.group))]}
    save={catalog.canManage ? save : undefined} saveGroup={catalog.canManage ? saveGroup : undefined}
    createTool={catalog.canManage ? createTool : undefined}/>;
}

// Older layouts can include nested folders. Preserve leaf order and outer
// folders on load, undo and space changes without writing just by opening.
function singleLevel(folders:Folder[]){
  const byId=new Map(folders.map(f=>[f.id,f]));
  const inner=new Set(folders.flatMap(f=>f.items.filter(id=>byId.has(id))));
  if(!inner.size)return folders;
  const expand=(id:string):string[]=>byId.get(id)?.items.flatMap(expand)??[id];
  return folders.filter(f=>!inner.has(f.id)).map(f=>({...f,items:expand(f.id)}));
}

function folderPreviewLayout(size?:string){
  const [c=1,r=1]=(size||'1x1').split('x').map(Number);
  const cols=Math.max(1,c),rows=Math.max(1,r);
  if(cols===1&&rows===1)return {mode:'compact' as const,limit:4};
  if(rows===1)return {mode:'row' as const,limit:Math.min(16,cols*4)};
  return {mode:'grid' as const,limit:Math.min(48,(cols*3)*(rows*2))};
}

function fitFolderGrid(mode:'row'|'grid',innerW:number,innerH:number,mobile:boolean){
  const gap=mobile?(mode==='row'?5:6):8;
  if(mode==='row'){
    const minS=mobile?26:34;
    const maxS=mobile?36:Math.min(46,Math.max(36,Math.floor(innerH||44)));
    const target=mobile?31:40;
    const minC=Math.max(1,Math.floor((innerW+gap)/(maxS+gap)));
    const maxC=Math.max(minC,Math.floor((innerW+gap)/(minS+gap)));
    let best={cols:minC,icon:Math.min(maxS,(innerW-(minC-1)*gap)/minC),score:-Infinity};
    for(let cols=minC;cols<=maxC;cols++){
      const icon=Math.min(maxS,(innerW-(cols-1)*gap)/cols);
      if(icon<minS)continue;
      const used=cols*icon+(cols-1)*gap;
      const score=(used/innerW)-Math.abs(icon-target)*0.003;
      if(score>best.score)best={cols,icon,score};
    }
    return {cols:best.cols,rows:1,icon:Math.max(minS,Math.min(maxS,best.icon)),gap,limit:best.cols};
  }
  const minS=mobile?26:32;
  const maxS=mobile?46:54;
  const ideal=mobile?36:44;
  const maxC=Math.max(2,Math.floor((innerW+gap)/(minS+gap)));
  const maxR=Math.max(2,Math.floor((innerH+gap)/(minS+gap)));
  let best:{cols:number;rows:number;icon:number;score:number}|undefined;
  for(let cols=2;cols<=maxC;cols++){
    const sW=(innerW-(cols-1)*gap)/cols;
    for(let rows=2;rows<=maxR;rows++){
      const sH=(innerH-(rows-1)*gap)/rows;
      const icon=Math.min(maxS,sW,sH);
      if(icon<minS)continue;
      const usedW=cols*icon+(cols-1)*gap;
      const usedH=rows*icon+(rows-1)*gap;
      const fill=(usedW/innerW)*(usedH/innerH);
      const score=fill-Math.abs(icon-ideal)*0.004;
      if(!best||score>best.score)best={cols,rows,icon,score};
    }
  }
  if(!best){
    const cols=Math.max(1,Math.floor((innerW+gap)/(minS+gap)));
    const rows=Math.max(1,Math.floor((innerH+gap)/(minS+gap)));
    const icon=Math.max(20,Math.min(maxS,(innerW-(cols-1)*gap)/cols,(innerH-(rows-1)*gap)/rows));
    return {cols,rows,icon,gap,limit:cols*rows};
  }
  return {cols:best.cols,rows:best.rows,icon:best.icon,gap,limit:best.cols*best.rows};
}

function FolderIcons({items,folderSize,onCaptureIcon}:{items:Tool[];folderSize?:string;onCaptureIcon?:(toolId:string,png:string)=>void}){
  const layout=folderPreviewLayout(folderSize);
  const ref=useRef<HTMLSpanElement>(null);
  const [fit,setFit]=useState<{cols:number;icon?:number;gap?:number;limit:number}>({cols:3,limit:layout.limit});
  useLayoutEffect(()=>{
    if(layout.mode==='compact'){setFit({cols:2,limit:4});return;}
    const el=ref.current;
    if(!el)return;
    const measure=()=>{
      const cs=getComputedStyle(el);
      const innerW=el.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
      const innerH=el.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);
      if(innerW<=0)return;
      const mobile=matchMedia('(max-width: 600px)').matches;
      const next=fitFolderGrid(layout.mode,innerW,innerH>0?innerH:44,mobile);
      setFit(prev=>prev.cols===next.cols&&prev.limit===next.limit&&prev.gap===next.gap&&Math.abs((prev.icon??0)-next.icon)<0.2?prev:{
        cols:next.cols,icon:next.icon,gap:next.gap,limit:next.limit,
      });
    };
    measure();
    const ro=new ResizeObserver(measure);
    ro.observe(el);
    return ()=>ro.disconnect();
  },[layout.mode,folderSize]);
  const shown=items.slice(0,layout.mode==='compact'?4:fit.limit);
  const style=layout.mode!=='compact'&&fit.icon?{
    '--folder-icon':fit.icon.toFixed(2)+'px',
    '--folder-gap':(fit.gap??8)+'px',
    '--folder-cols':fit.cols,
  } as React.CSSProperties:undefined;
  return <span ref={ref} className="desk-folder-icons" data-layout={layout.mode} style={style}>
    {shown.length?shown.map(item=><span key={item.id}>{item.id.startsWith('folder-')?<FolderIcon size={14}/>:<ToolIcon src={item.icon} title={item.title} bookmarkUrl={item.revision==='bookmark'?item.url:undefined} onCaptureIcon={item.revision==='bookmark'&&onCaptureIcon?png=>onCaptureIcon(item.id,png):undefined}/>}</span>):<FolderPlus size={23}/>}
  </span>;
}

function ToolCardContent({tool,recent,items,folderSize,onCaptureIcon,host}:{tool:Tool;recent:boolean;items?:Tool[];folderSize?:string;onCaptureIcon?:(toolId:string,png:string)=>void;host?:string}){
  const device=tool.device&&(tool.device);
  const autoUrl=tool.revision==='bookmark'&&URL.canParse(tool.url)&&tool.description===new URL(tool.url).hostname;
  return <>
    <span className="workbench-drag-icon" data-nas-host={host&&!items?host:undefined}>{items?<FolderIcons items={items} folderSize={folderSize} onCaptureIcon={onCaptureIcon}/>:<ToolIcon key={tool.icon} src={tool.icon} title={tool.title} bookmarkUrl={tool.revision==='bookmark'?tool.url:undefined} onCaptureIcon={tool.revision==='bookmark'&&onCaptureIcon?png=>onCaptureIcon(tool.id,png):undefined}/>}{host&&!items&&<span className="desk-nas-host-dot" title={'来自 '+host} aria-label={'来自 '+host}/>}</span>
    <strong>{tool.title}{recent&&<span className="workbench-recent">上次打开</span>}</strong>
    <p data-auto-url={autoUrl||undefined}>{device&&!tool.description?.includes(device)&&!tool.title.includes(device)&&<span aria-hidden="true" className="desk-device" data-label={device}/>}{tool.description}</p>
  </>;
}

function bookmarkIcon(url:string,known:Map<string,string>){
  const {origin}=new URL(url);
  return known.get(origin) ?? origin+'/favicon.ico';
}

// NAS 应用来源主机：新导入的书签直接带 host，旧书签按 URL 主机名回溯匹配，
// 无需重新导入也能自动获得对应主机的细色边与角标。
const NAS_HOSTS_KEY='deskflow-nas-hosts';
function nasHosts(){
  try{return (JSON.parse(localStorage.getItem(NAS_HOSTS_KEY)||'{}')||{}) as Record<string,string>;}catch{return {};}
}
function nasHostOf(tool:Tool){
  if(tool.nasHost)return tool.nasHost;
  if(tool.revision!=='bookmark'||!URL.canParse(tool.url))return undefined;
  const {hostname}=new URL(tool.url);
  return nasHosts()[hostname]??DEFAULT_NAS_HOSTS[hostname];
}

// Keep visited cards mounted without rebuilding inactive grids on every desk update.
const DeskGrid=memo(({render}:{parked:boolean;layout:Layout;render:()=>React.ReactNode})=>render(),
  (before,after)=>before.parked&&after.parked&&before.layout===after.layout);

function WorkbenchDirectory({openingSeed,view,tools:shared,groups,save,saveGroup,createTool}: {openingSeed:number;view:WorkbenchView;tools: Tool[]; groups: string[]; save?: SaveTool; saveGroup?: SaveGroup; createTool?: CreateTool}) {
  const recentKey='deskflow-last:'+view.accountId;
  const [recent,setRecent]=useState(()=>{try{return sessionStorage.getItem(recentKey);}catch{return null;}});
  const search=useSearchSettings(view);
  const studio=useStudio(view,!!saveGroup);
  const [launcher,launch]=useState<string|null>(null);
  const [capture,startCapture]=useState('');

  const [picker,pick]=useState(false);
  const [alias,editAlias]=useState<Tool>();
  const [editingBookmark,editBookmark]=useState<{bookmark:Bookmark;group:string}>();
  function openTool(t:Tool){rememberTool(t.id);window.open(t.url,'_blank','noopener,noreferrer');}
  function rememberTool(id:string){
    setRecent(id);studio.used(id);
    try{sessionStorage.setItem(recentKey,id);}catch{/* Memory-only browsing. */}
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!e.isComposing&&!document.querySelector('dialog[open]')){
        e.preventDefault();launch('');
      }
    }
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  },[]);

  const [moving,setMoving]=useState<Tool>();
  const [addingFolder,setAddingFolder]=useState(false);
  const [selected,select]=useState(view.group??'');

  const [layout,setLayout]=useState<Layout>(()=>{
    const remote=view.catalog?.preferences?.layout;
    let legacy=false;
    try{
      const key='deskflow-layout-owner';
      if(!localStorage.getItem(key))localStorage.setItem(key,view.accountId);
      legacy=localStorage.getItem(key)===view.accountId;
    }catch{/* No local storage. */}
    return {positions:{},bookmarks:[],widgets:[],pins:[],aliases:{},...remote,assignments:remote?.assignments??(legacy?readGroups(shared):{}),groups:remote?.groups??(legacy?readOrder(orderKey):[]),
      tools:remote?.tools??(legacy?readOrder(toolOrderKey):[]),sizes:remote?.sizes??{},folders:singleLevel(remote?.folders??[])};
  });
  const selection=useCardSelection();
  const [importOpen,importLinks]=useState(false);
  const [nasPreset,setNasPreset]=useState<{url:string;title:string;folder?:string;icon?:string;host?:string}[]|null>(null);
  async function importNasApps(){
    try{
      const res=await fetch('/api/workbench/docker/apps');
      const data=await res.json();
      if(!res.ok||!data.apps?.length)throw Error(data.error||'未扫描到带端口映射的容器。');
      const apps:{url:string;title:string;folder?:string;icon?:string;host?:string}[]=
        data.apps.map((a:{url:string;name:string;folder?:string;group?:string;icon?:string;host?:string})=>({
          url:a.url,title:a.name,folder:(a.folder??a.group)?.slice(0,32),
          ...(a.icon?{icon:a.icon}:{}),...(a.host?{host:a.host}:{}),
        }));
      const knownHosts=nasHosts();
      for(const a of apps)if(a.host&&URL.canParse(a.url))knownHosts[new URL(a.url).hostname]=a.host;
      try{localStorage.setItem(NAS_HOSTS_KEY,JSON.stringify(knownHosts));}catch{}
      setNasPreset(apps);
      if(data.warnings?.length)showSiteToast({type:'warning',text:data.warnings.join('；')});
      importLinks(true);
    }catch(e){showSiteToast({type:'error',text:(e as Error).message||'扫描 NAS 应用失败。'});}
  }
  const bookmarks=layout.bookmarks??[];
  const known=new Map<string,string>();
  for(const t of shared)if(t.icon&&URL.canParse(t.url))known.set(new URL(t.url).origin,t.icon);
  const tools:Tool[]=[...shared,...bookmarks.map(b=>({
    ...b,title:bookmarkTitle(b.url,b.title),revision:'bookmark',
    ...(b.host?{nasHost:b.host}:{}),
    icon:savedBookmarkIconUrl(b.icon)??bookmarkIcon(b.url,known),
    description:b.description?.trim()||new URL(b.url).hostname,
  }))];
  const layoutRef=useRef(layout);
  const {captureBookmarkIcon}=useBookmarkIconSync({
    view,bookmarks,layoutRef,setLayout,
    resolveFallback:url=>bookmarkIcon(url,known),
  });
  const taskDrafts=useRef(new Map<string,string>()).current;
  const {assignments,groups:order,tools:toolOrder,sizes,folders}=layout;
  const initialLayout=useRef(layout);
  const history=useRef<Layout[]>([]);
  const [undoStamp,offerUndo]=useState(0);
  useEffect(()=>{
    if(!undoStamp)return;
    const timer=setTimeout(()=>offerUndo(0),6500);
    return ()=>clearTimeout(timer);
  },[undoStamp]);
  function undo(){
    const previous=history.current.pop();
    offerUndo(0);
    if(previous)void commit(previous,false).catch(()=>showSiteToast({type:'error',text:'撤销未同步，请重试。'}));
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(!e.defaultPrevented&&!e.isComposing&&!document.querySelector('dialog[open],.workbench-tool-menu:popover-open')&&
        (e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey&&history.current.length&&
        !(e.target as Element)?.closest?.('input,textarea,dialog,[contenteditable]')){
        e.preventDefault();undo();
      }
    }
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  });
  async function commit(patch:Partial<Layout>,remember=true){
    const before=layoutRef.current;
    if(remember){
      history.current=[...history.current.slice(-11),before];
      offerUndo(performance.now());
    }
    const next={...layoutRef.current,...patch};
    next.folders=singleLevel(next.folders);
    if(next.positions&&patch.folders){
      next.positions={...next.positions};
      for(const folder of next.folders)for(const id of folder.items)delete next.positions[id];
    }
    layoutRef.current=next;setLayout(next);
    try{await saveSettings(view,{layout:next});}
    catch(e){
      if(layoutRef.current===next){
        history.current=[];offerUndo(0);
        const previous={...initialLayout.current,...view.catalog?.preferences?.layout};
        layoutRef.current=previous;setLayout(previous);
      }
      throw e;
    }
  }
  function persist(patch:Partial<Layout>){
    void commit(patch).catch(()=>showSiteToast({type:'error',text:'布局未同步，请刷新后重试。'}));
  }
  const [refreshingIcons,setRefreshingIcons]=useState(false);
  async function refreshCardIcons(group:string){
    if(refreshingIcons)return;
    const list=(layoutRef.current.bookmarks??[]).filter(b=>bookmarkPage(b)===group);
    if(!list.length){showSiteToast({type:'info',text:'本页没有书签'});return;}
    setRefreshingIcons(true);
    try{
      const map=await refreshBookmarkIcons(view,list.map(b=>b.url));
      if(!map.size){showSiteToast({type:'info',text:'暂无可更新的图标'});return;}
      let changed=0;
      const original=new Set(list);
      const next=(layoutRef.current.bookmarks??[]).map(b=>{
        if(!original.has(b)||b.icon)return b;
        const icon=map.get(b.url);
        if(!icon||icon===b.icon)return b;
        changed++;return {...b,icon};
      });
      if(changed)await commit({bookmarks:next});
      showSiteToast({type:'success',text:changed?`已刷新 ${changed} 个应用图标。`:'图标已是最新。'});
    }catch(e){showSiteToast({type:'error',text:(e as Error).message||'刷新图标失败。'});}
    finally{setRefreshingIcons(false);}
  }
  async function saveDroppedBookmarks(data:ReturnType<typeof dropped>,group:string){
    const urls=[...new Set(data.text.split('\n').filter(Boolean))];
    const chromeTitle=urls.length===1?await droppedChromeTitle(urls[0]):undefined;
    const title=chromeTitle?.trim()||data.title;
    const latest=layoutRef.current;
    const existing=new Map([...shared,...latest.bookmarks??[]].filter(tool=>URL.canParse(tool.url))
      .map(tool=>[new URL(tool.url).href,tool]));
    const additions=urls.filter(url=>!existing.has(url)).map(url=>({
      id:'bookmark-'+deskId(),url,title:bookmarkTitle(url,title).slice(0,120),group,
    }));
    if(!additions.length){
      const duplicate=existing.get(urls[0]);
      if(!duplicate)return;
      const destination=latest.assignments[duplicate.id]||duplicate.group;
      showSiteToast({text:`「${duplicate.title}」已在「${destination}」。`,
        action:{label:'查看所在分页',run:()=>{
          choose(destination);
          const container=latest.folders.find(f=>f.items.includes(duplicate.id));
          requestAnimationFrame(()=>{
            const card=directory.current?.querySelector<HTMLElement>('.workbench-group [data-workbench-tool="'+CSS.escape(container?.id??duplicate.id)+'"]');
            card?.scrollIntoView({block:'center'});card?.focus({preventScroll:true});
            if(container)card?.click();
          });
        }}});
      return;
    }
    const next=[...latest.bookmarks??[],...additions];
    checkBookmarkCapacity(next);
    await commit({bookmarks:next,tools:[...additions.map(bookmark=>bookmark.id),...latest.tools]});
  }
  async function saveBookmarkEdit(changes:{title:string;url:string;description:string;group:string;icon?:string|null;titleField:HTMLInputElement|null}){
    const target=editingBookmark?.bookmark;
    if(!target)throw Error('该书签已移除。');
    const latest=layoutRef.current;
    const list=latest.bookmarks??[];
    const currentItem=list.find(b=>b.id===target.id);
    if(!currentItem)throw Error('该书签已移除。');
    if(list.some(b=>b.id!==target.id&&b.url===changes.url))throw Error('工作台已有相同网址的书签。');
    const nextItem:Bookmark={
      id:currentItem.id,
      title:changes.title.slice(0,120),
      url:changes.url,
      group:changes.group,
      ...(currentItem.host?{host:currentItem.host}:undefined),
      ...(changes.description?{description:changes.description.slice(0,160)}:undefined),
      ...(changes.icon===null?undefined:changes.icon?{icon:changes.icon}:currentItem.icon&&changes.url===currentItem.url?{icon:currentItem.icon}:undefined),
    };
    const nextBookmarks=list.map(b=>b.id===target.id?nextItem:b);
    checkBookmarkCapacity(nextBookmarks);
    clearBookmarkIconFail(view.accountId,changes.url);
    const oldGroup=editingBookmark.group;
    const groupChanged=changes.group!==oldGroup;
    const patch:Partial<Layout>={bookmarks:nextBookmarks};
    if(groupChanged){
      const nextAssignments={...latest.assignments};
      delete nextAssignments[target.id];
      const nextPositions={...latest.positions};
      delete nextPositions[target.id];
      patch.assignments=nextAssignments;
      patch.positions=nextPositions;
      patch.folders=latest.folders.map(f=>f.items.includes(target.id)?{...f,items:f.items.filter(id=>id!==target.id)}:f);
    }
    await commit(patch);
    if(groupChanged)choose(changes.group);
    const titleChanged=changes.title!==target.title;
    const urlSame=changes.url===target.url;
    if(!titleChanged||!urlSame)return '书签已保存。';
    const field=changes.titleField;
    if(!field||document.documentElement.dataset.chromeBookmarkSync!=='1')return '工作台书签已保存。';
    const outcome=await new Promise<string>(resolve=>{
      const finish=(state:string)=>{window.clearTimeout(timer);field.removeEventListener('workbench-bookmark-sync-result',receive);resolve(state);};
      const receive=(event:Event)=>finish((event as CustomEvent<string>).detail);
      const timer=window.setTimeout(()=>finish('failed'),3000);
      field.addEventListener('workbench-bookmark-sync-result',receive);
      field.dispatchEvent(new Event('workbench-bookmark-saved'));
    });
    if(outcome==='synced')return '工作台和 Chrome 的书签名称已更新。';
    if(outcome==='multiple')return '工作台已更新。Chrome 里有多条相同网址，未同步。';
    if(outcome==='missing')return '工作台已更新。Chrome 里没有相同网址的书签。';
    return '工作台已更新，Chrome 同步未确认。';
  }
  const persistAssignments=(next:Record<string,string>)=>persist({assignments:next});
  const persistOrder=(next:string[])=>persist({groups:next});
  const directory = useRef<HTMLDivElement>(null);
  useLayoutEffect(followWorkbenchViewport,[]);
  const groupMenu = useRef<HTMLDivElement>(null);
  const groupMenuOrigin=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    // A native auto popover can light-dismiss on the same secondary-button release
    // that opened it. Treat the next outside press as the start of a new gesture.
    const currentMenu=()=>directory.current?.querySelector<HTMLElement>('.workbench-tool-menu:popover-open')
      ??document.querySelector<HTMLElement>('.desk-board .workbench-tool-menu:popover-open');
    function dismiss(event?:Event){
      const menu=currentMenu();
      // Focusing a row can finish an earlier smooth scroll after contextmenu.
      if(event?.type==='scroll'&&menu?.closest('.workbench-tool-shell,.desk-board'))return;
      if(menu?.id&&event?.target instanceof Element&&event.target.closest('[aria-controls]')?.getAttribute('aria-controls')===menu.id)return;
      if(menu&&!(event?.target instanceof Node&&menu.contains(event.target)))menu.hidePopover();
    }
    function menuKey(event:KeyboardEvent){
      const menu=currentMenu();
      if(!menu||event.defaultPrevented||event.isComposing)return;
      if(event.key==='Escape'){
        if(!menu.id&&menu.closest('.workbench-tool-shell'))return;
        event.preventDefault();
        menu.hidePopover();
        if(menu===groupMenu.current)groupMenuOrigin.current?.focus({preventScroll:true});
        else if(menu.id)document.querySelector<HTMLElement>('[aria-controls="'+CSS.escape(menu.id)+'"]')?.focus({preventScroll:true});
      }else if(['ArrowUp','ArrowDown','Home','End'].includes(event.key)&&menu.contains(event.target as Node)){
        const items=Array.from(menu.querySelectorAll<HTMLElement>('button:enabled,a[href]'));
        const i=items.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        items[event.key==='Home'?0:event.key==='End'?items.length-1:(i+(event.key==='ArrowUp'?-1:1)+items.length)%items.length]?.focus();
      }
    }
    function dismissOnBlur(){
      const active=document.activeElement,menu=currentMenu();
      // The chat frame can autofocus during startup while a menu is in use.
      if(menu&&document.hasFocus()&&active instanceof HTMLIFrameElement&&active.matches('.chat-frame:not(:hover)')){
        queueMicrotask(()=>{
          if(document.activeElement===active&&currentMenu()===menu)
            menu.querySelector<HTMLElement>('button:enabled,a[href]')?.focus({preventScroll:true});
        });
        return;
      }
      dismiss();
    }
    document.addEventListener('pointerdown',dismiss,true);
    document.addEventListener('focusin',dismiss,true);
    document.addEventListener('keydown',menuKey,true);
    window.addEventListener('resize',dismiss);
    window.addEventListener('blur',dismissOnBlur);
    window.addEventListener('wheel',dismiss,{passive:true});
    const surface=directory.current?.closest('#site-content');
    const syncHeader=()=>directory.current?.toggleAttribute('data-scrolled',window.scrollY+(surface?.scrollTop??0)>8);
    const onScroll=(event:Event)=>{syncHeader();dismiss(event);};
    syncHeader();
    surface?.addEventListener('scroll',onScroll,{passive:true});
    window.addEventListener('scroll',onScroll,{passive:true});
    return ()=>{
      document.removeEventListener('pointerdown',dismiss,true);
      document.removeEventListener('focusin',dismiss,true);
      document.removeEventListener('keydown',menuKey,true);
      window.removeEventListener('resize',dismiss);
      window.removeEventListener('blur',dismissOnBlur);
      window.removeEventListener('wheel',dismiss);
      surface?.removeEventListener('scroll',onScroll);
      window.removeEventListener('scroll',onScroll);
    };
  },[]);
  const [menuGroup, setMenuGroup] = useState<string | null>(null);
  const [groupEdit, setGroupEdit] = useState<{previous: string | null} | null>(null);
  const [folderEdit,setFolderEdit]=useState<{tool:Tool;group:string}>();
  const [newToolId, setNewToolId] = useState<string | null>(null);
  const availableGroups = [...new Set([...groups.filter(name=>!layout.removedGroups?.includes(name)), ...tools.map(({id, group}) => assignments[id] || group)])];
  const groupNames = [...new Set([...order.filter(name => availableGroups.includes(name)), ...availableGroups])];
  const pins=layout.pins??[],aliases=layout.aliases??{},blocks=layout.widgets??[];
  const foldersById=new Map(folders.map(f=>[f.id,f]));
  const toolsById=new Map(tools.map(tool=>[tool.id,tool]));
  for(const block of blocks)toolsById.set(block.id,{...block,title:block.kind,description:'小组件',url:'#',revision:'widget'});
  for(const folder of folders)toolsById.set(folder.id,{id:folder.id,group:folder.group,title:folder.name,
    description:folder.items.filter(id=>toolsById.has(id)||foldersById.has(id)).length+(folder.items.some(id=>foldersById.has(id))?' 个项目':' 个工具'),url:'#',revision:'folder'});
  const contents=(folder:Folder)=>folder.items.flatMap(id=>toolsById.has(id)?[toolsById.get(id)!]:[]);
  const nested=new Set(folders.filter(f=>groupNames.includes(f.group)).flatMap(f=>f.items));
  const toolIds = [...new Set([...toolOrder.filter(id => toolsById.has(id)), ...toolsById.keys()])];
  const current=groupNames.includes(selected)?selected:groupNames[0];
  function removeBookmarks(ids:Set<string>,folderList=folders){
    return {
      bookmarks:bookmarks.filter(b=>!ids.has(b.id)),
      tools:toolIds.filter(id=>!ids.has(id)),
      pins:pins.filter(id=>!ids.has(id)),
      folders:folderList.map(f=>({...f,items:f.items.filter(id=>!ids.has(id))})),
    };
  }
  async function removeBookmarksBatch(ids:Set<string>){
    const patch=removeBookmarks(ids);
    const clean=<T,>(map:Record<string,T>)=>Object.fromEntries(Object.entries(map).filter(([id])=>!ids.has(id)));
    try{
      await commit({...patch,positions:clean(layout.positions??{}),sizes:clean(sizes),
        assignments:clean(assignments),aliases:clean(aliases)});
    }catch(e){
      showSiteToast({type:'error',text:'书签未删除，请重试。'});
      throw e;
    }
  }
  async function removeFolder(folder:Folder,withBookmarks:boolean){
    const bookmarkIds=new Set(withBookmarks?bookmarks.filter(b=>folder.items.includes(b.id)).map(b=>b.id):[]);
    const next=folders.filter(f=>f.id!==folder.id);
    const patch=bookmarkIds.size?removeBookmarks(bookmarkIds,next):{folders:next,tools:toolIds};
    const removed=new Set([folder.id,...bookmarkIds]);
    const clean=<T,>(map:Record<string,T>)=>Object.fromEntries(Object.entries(map).filter(([id])=>!removed.has(id)));
    try{
      await commit({...patch,tools:patch.tools.filter(id=>id!==folder.id),positions:clean(layout.positions??{}),
        sizes:clean(sizes),assignments:clean(assignments),aliases:clean(aliases)});
    }catch(e){
      showSiteToast({type:'error',text:'文件夹未删除，请重试。'});
      throw e;
    }
  }
  function addWidget(kind:Widget){
    const id='widget-'+deskId();
    const size=kind==='日历'||kind==='设备状态'?'2x4':kind==='待办'?'2x3':kind==='消息'||kind==='收藏'?'1x2':'2x2';
    persist({widgets:[...blocks,{kind,id,group:current}],sizes:{...sizes,[id]:size}});
    pick(false);
  }
  function removeWidget(id:string){
    const next={...sizes};delete next[id];
    const nextGroups={...assignments};delete nextGroups[id];
    persist({widgets:blocks.filter(w=>w.id!==id),sizes:next,assignments:nextGroups,tools:toolIds.filter(t=>t!==id)});
  }
  const visibleTools=toolIds.filter(id=>!nested.has(id)).map(id=>toolsById.get(id)!);
  const forGroup=(name:string)=>visibleTools.filter(({id,group})=>(assignments[id]||group)===name);
  const folderGroups=new Map(folders.flatMap(f=>f.items.map(id=>[id,assignments[f.id]||f.group] as const)));
  const bookmarkPage=({id,group}:{id:string;group:string})=>folderGroups.get(id)||assignments[id]||group;
  const wallpaper=useWallpaper(view,openingSeed,!!saveGroup,search,current,{
    names:groupNames,layout,
    bookmarkCount:name=>bookmarks.filter(b=>bookmarkPage(b)===name).length,
    ordered(names,deleteFrom){
      const removed=groupNames.filter(name=>!names.includes(name));
      if(!removed.length)return {...layout,groups:names};
      // Shared catalog pages stay intact for other accounts. Move only this account's placements.
      const destination=names[0];
      const deleted=new Set(bookmarks.filter(b=>{
        const name=bookmarkPage(b);
        return removed.includes(name)&&deleteFrom.has(name);
      }).map(b=>b.id));
      const kept=deleted.size?removeBookmarks(deleted):{bookmarks,folders,tools:layout.tools,pins};
      const next={...assignments},positions={...layout.positions},nextSizes={...sizes},nextAliases={...aliases};
      for(const id of deleted){
        delete next[id];delete positions[id];delete nextSizes[id];delete nextAliases[id];
      }
      for(const {id,group} of toolsById.values()){
        if(deleted.has(id))continue;
        if(removed.includes(assignments[id]||group)){
          if(foldersById.has(id)||toolsById.get(id)?.revision==='widget')delete next[id];
          else next[id]=destination;
          delete positions[id];
        }
      }
      const transfer=<T extends {group:string},>(item:T)=>removed.includes(item.group)?{...item,group:destination}:item;
      return {...layout,...kept,groups:names,removedGroups:[...new Set([...(layout.removedGroups??[]),...removed])],
        assignments:next,positions,sizes:nextSizes,aliases:nextAliases,
        bookmarks:kept.bookmarks.map(transfer),folders:kept.folders.map(transfer),
        widgets:blocks.map(block=>removed.includes(block.group)?{...block,group:destination,position:undefined}:block)};
    },
    apply(next){
      layoutRef.current=next;
      setLayout(next);
      select(next.groups.includes(current)?current:next.groups[0]);
    },
    preview(name){
      const cards=forGroup(name);
      if(!cards.length)return <small>空白页</small>;
      return <><span className="desk-page-icons" aria-hidden="true">
        {cards.slice(0,4).map(card=>{
          const Icon=card.revision==='folder'?FolderIcon:card.revision==='widget'?widgetIcons[card.title as Widget]:null;
          return <span key={card.id}>{Icon?<Icon size={17}/>:<ToolIcon src={card.icon} title={card.title} bookmarkUrl={card.revision==='bookmark'?card.url:undefined}/>}</span>;
        })}
      </span><span className="desk-page-count">{cards.length} 张</span></>;
    },
    pagePreview(name):PagePreview{
      const groupTools=forGroup(name);
      const cols=7;
      const widgetPos=new Map(blocks.map(b=>[b.id,b.position]));
      const savedPositions=layout.positions??{};
      const items=groupTools.map(tool=>{
        const folder=foldersById.get(tool.id);
        const rawSize=sizes[tool.id]||(tool.revision==='widget'?'2x2':'1x1');
        const [cw=1,ch=1]=rawSize.split('x').map(Number);
        const slot=widgetPos.get(tool.id)??savedPositions[tool.id];
        const validSlot=slot&&slot.columns===cols?slot:undefined;
        if(tool.revision==='widget'){
          return {id:tool.id,kind:'widget' as const,title:tool.title,widgetKind:tool.title,
            col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
        }
        if(folder){
          const fItems=contents(folder);
          return {id:tool.id,kind:'folder' as const,title:tool.title,
            folderIcons:fItems.map(i=>i.icon).filter((x):x is string=>!!x).slice(0,4),
            col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
        }
        return {id:tool.id,kind:'tool' as const,title:tool.title,icon:tool.icon,
          col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
      });
      return {name,count:groupTools.length,columns:cols,items};
    },
    rename:saveGroup?openGroup:undefined,
    organize:()=>selection.set(new Set()),
    importButton:<button type="button" disabled={!current} onClick={()=>importLinks(true)}><BookMarked size={16}/>导入书签</button>,
    nasImport:view.catalog?.integrations?.docker?()=>{if(current)void importNasApps()}:undefined,
  },<dl id="desk-shortcuts" className="desk-shortcuts">
      <div className="desk-desktop-only"><dt>搜索工作台</dt><dd><kbd>⌘ / Ctrl</kbd> <kbd>K</kbd></dd></div>
      <div className="desk-desktop-only"><dt>撤销布局</dt><dd><kbd>⌘ / Ctrl</kbd> <kbd>Z</kbd></dd></div>
      <div className="desk-desktop-only"><dt>搜索网页</dt><dd><kbd>/</kbd></dd></div>
      <div className="desk-desktop-only"><dt>添加书签</dt><dd>从浏览器拖到桌面</dd></div>
      <div className="desk-desktop-only"><dt>批量整理</dt><dd><kbd>Shift</kbd> 点击或框选</dd></div>
      <div className="desk-desktop-only"><dt>预览和排序</dt><dd>鼠标移至底部分页</dd></div>
      <div className="desk-desktop-only"><dt>添加组件或文件夹</dt><dd>右键空白处</dd></div>
      <div className="desk-touch-only"><dt>添加组件或文件夹</dt><dd>长按空白处</dd></div>
      <div className="desk-touch-only"><dt>移动卡片</dt><dd>长按卡片</dd></div>
      <div className="desk-touch-only"><dt>切换分页</dt><dd>左右滑动或点底部圆点</dd></div>
    </dl>);
  const {prefs}=wallpaper;
  const {light,headerLight,cardInk,cardLight}=useSurface(prefs,directory);
  const {resolved}=useAppearance();
  // Status accents belong to the blended card, not the bare wallpaper.
  const cardGlass={'--desk-tint':(100-prefs.transparency)/100,
    '--desk-card-light-ink':cardInk(255),'--desk-card-dark-ink':cardInk(48)};
  // Explicit positions only apply to a matching grid. On desktop laptops, preserve the saved wide-screen
  // column count while cells stay readable (>=168px) instead of collapsing into narrow auto-flow.
  const positions=layout.positions??{};
  const widgetPositions=new Map(blocks.map(b=>[b.id,b.position]));
  const positionFor=(id:string)=>widgetPositions.get(id)??positions[id];
  const preferredCols=useMemo(()=>{
    if(prefs.columns)return 0;
    const counts=new Map<number,number>();
    const record=(slot?:{columns?:number})=>{
      if(slot?.columns&&slot.columns>=2&&slot.columns<=12)counts.set(slot.columns,(counts.get(slot.columns)??0)+1);
    };
    for(const slot of Object.values(positions))record(slot);
    for(const block of blocks)record(block.position);
    let best=0,bestCount=0;
    for(const [cols,count] of counts){
      if(count>bestCount||(count===bestCount&&cols>best)){best=cols;bestCount=count;}
    }
    return best;
  },[prefs.columns,positions,blocks]);
  const {fit,capacity,cellWidth}=useGrid(directory,prefs.columns,prefs.gap,prefs.align,preferredCols);
  const grid=(list:Tool[])=>fit(list.reduce((count,t)=>count+(parseInt(sizes[t.id])||1),0));
  useEffect(()=>{view.group=current;},[view,current]);
  const sizeFor=(id:string)=>sizes[id]||(toolsById.get(id)?.revision==='widget'?'2x2':'1x1');
  function placeCard(id:string,group:string,position?:WorkbenchDrop['slot'],size=sizeFor(id),snapshot?:typeof positions){
    const [w,h]=size.split('x').map(Number);
    const slot=position&&{...position,column:Math.min(position.column,Math.max(1,position.columns-w+1))};
    const next={...positions};
    for(const block of blocks)if(block.position)next[block.id]=block.position;
    Object.assign(next,snapshot);
    const origin=group===(assignments[id]||toolsById.get(id)?.group)?snapshot?.[id]:undefined;
    delete next[id];
    if(slot){
      // Move covered cards into the vacated rectangle when they fit. Leave all unaffected cells pinned.
      for(const tool of forGroup(group)){
        const other=next[tool.id];
        if(!other||other.columns!==slot.columns)continue;
        const [ow,oh]=sizeFor(tool.id).split('x').map(Number);
        if(slot.column<other.column+ow&&other.column<slot.column+w&&slot.row<other.row+oh&&other.row<slot.row+h){
          const inside=other.column>=slot.column&&other.row>=slot.row&&other.column+ow<=slot.column+w&&other.row+oh<=slot.row+h;
          const separate=origin&&(origin.column+w<=slot.column||slot.column+w<=origin.column||origin.row+h<=slot.row||slot.row+h<=origin.row);
          if(origin&&origin.columns===slot.columns&&inside&&separate){
            next[tool.id]={...origin,column:origin.column+other.column-slot.column,row:origin.row+other.row-slot.row};
          }else delete next[tool.id];
        }
      }
      next[id]=slot;
    }
    const widgets=blocks.map(b=>({...b,position:next[b.id]}));
    for(const b of blocks)delete next[b.id];
    return {positions:next,widgets};
  }
  function movePatch(id:string,target:WorkbenchDrop,slots?:typeof positions){
    const tool=toolsById.get(id);
    if(!tool)return;
    if(target.merge&&(foldersById.has(id)||tool.revision==='widget'||toolsById.get(target.card??'')?.revision==='widget'))return;
    const source=assignments[id]||tool.group;
    const family=new Set([id]);
    for(const key of family)foldersById.get(key)?.items.forEach(child=>family.add(child));
    if(target.card&&family.has(target.card))return;
    const snapshot=slots&&source!==target.group?{...slots,...gridSlots(directory.current?.querySelector('.workbench-group'))}:slots;
    const placement=placeCard(id,target.group,target.merge?undefined:target.slot,sizeFor(id),snapshot);
    const changes:Partial<Layout> & Required<Pick<Layout,'positions'|'widgets'>>=placement;
    if(!target.slot&&!target.merge&&target.card){
      delete changes.positions[target.card];
      changes.widgets=changes.widgets.map(b=>b.id===target.card?{...b,position:undefined}:b);
    }
    if(source!==target.group){
      const next={...assignments};
      for(const key of family){
        if(foldersById.has(key)||key===id&&tool.revision==='widget'||target.group===toolsById.get(key)?.group)delete next[key];else next[key]=target.group;
      }
      changes.assignments=next;
      if(tool.revision==='widget')changes.widgets=changes.widgets.map(b=>b.id===id?{...b,group:target.group}:b);
    }
    const moved=folders.map(f=>family.has(f.id)?{...f,group:target.group}:f.items.includes(id)?{...f,items:f.items.filter(k=>k!==id)}:f);
    if(foldersById.has(id)||nested.has(id))changes.folders=moved;
    if(target.merge&&target.card){
      const folder=foldersById.get(target.card);
      if(folder)changes.folders=moved.map(f=>f.id===folder.id?{...f,items:[...f.items,id]}:f);
      else{
        const key=folderId();
        if(changes.positions[target.card])changes.positions[key]=changes.positions[target.card];
        changes.folders=[...moved,{id:key,name:'文件夹',group:target.group,items:[target.card,id]}];
        changes.tools=toolIds.flatMap(t=>t===target.card?[key,t]:[t]);
      }
      return changes;
    }
    if(target.card||source!==target.group){
      const next=toolIds.filter(t=>t!==id);
      const position=target.card?next.indexOf(target.card):-1;
      next.splice(position>=0?position+Number(!target.before):next.length,0,id);
      changes.tools=next;
    }
    return changes;
  }
  function moveTool(id:string,target:WorkbenchDrop,slots?:typeof positions){
    const patch=movePatch(id,target,slots);
    if(patch)persist(patch);
  }
  const loose=tools.filter(t=>!nested.has(t.id));
  const destinations:{key:string;label:string;target:WorkbenchDrop}[]=groupNames.flatMap(group=>[
    ...folders.filter(f=>f.group===group).map(f=>({key:f.id,label:group+' / '+f.name,target:{group,card:f.id,merge:true}})),
    ...(group===current?[]:[{key:'page:'+group,label:group,target:{group}}]),
  ]);
  function moveGroup(name: string, target: string, active=name) {
    if(name===target||!groupNames.includes(name)||!groupNames.includes(target))return;
    const next = groupNames.filter(group => group !== name);
    next.splice(groupNames.indexOf(target),0,name);
    persistOrder(next);
    select(active);
  }
  const {preview,merge,events: dragEvents} = useWorkbenchDrag(directory,current,(item,target) => {
    dragOrigin.current='';
    if (item.kind === 'tool') {moveTool(item.id,target,item.slots);if(item.group!==target.group)choose(target.group);}
    else moveGroup(item.group,target.group);
  });
  useReflow(directory,layout,current+'|'+capacity);
  const {choose,turn,track,slide,pages,events:pageEvents}=useDeskPages(groupNames,current,select,!!preview);
  const edgeTurned=useRef(false);
  const edge=preview?.item.kind==='tool'?(preview.x<32?-1:preview.x>innerWidth-32?1:0):0;
  const dwell=preview?.item.kind==='tool'&&(edge?groupNames[(groupNames.indexOf(current)+edge+groupNames.length)%groupNames.length]:preview.target?.group);
  const dragOrigin=useRef('');
  useEffect(()=>{
    if(!preview){
      edgeTurned.current=false;
      if(dragOrigin.current)select(dragOrigin.current);
      dragOrigin.current='';
      return;
    }
    if(!edge)edgeTurned.current=false;
    if(!dwell||dwell===current||(edge&&edgeTurned.current))return;
    const timer=setTimeout(()=>{dragOrigin.current||=current;edgeTurned.current=!!edge;choose(dwell);},560);
    return ()=>clearTimeout(timer);
  },[dwell,current,edge,!!preview]);
  function pageActions(name:string,inMenu=false){
    return <>
        {inMenu&&<button type="button" onClick={()=>{groupMenu.current?.hidePopover();selection.set(new Set());}}><SelectIcon/>批量整理</button>}
        <button type="button" disabled={!current} onClick={()=>{groupMenu.current?.hidePopover();importLinks(true);}}><BookMarked size={16}/>导入书签</button>
        {inMenu&&view.catalog?.integrations?.lan&&<button type="button" disabled={refreshingIcons} onClick={()=>{groupMenu.current?.hidePopover();void refreshCardIcons(name);}}><RefreshCw size={16} className={refreshingIcons?'desk-spin':undefined}/>刷新图标</button>}
        {createTool&&(inMenu||groups.includes(name))&&<button type="button" disabled={!groups.length} onClick={addTool}><Plus size={16}/>添加标签</button>}
        <button type="button" disabled={!current} onClick={()=>{groupMenu.current?.hidePopover();setAddingFolder(true);}}><FolderPlus size={16}/>新建文件夹</button>
        <button type="button" disabled={!current} onClick={()=>{groupMenu.current?.hidePopover();pick(true);}}><LayoutGrid size={16}/>添加小组件</button>
    </>;
  }
  function addTool(){
    groupMenu.current?.hidePopover();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    setNewToolId('tool-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''));
  }
  function openGroup(previous: string | null) {
    if (groupMenu.current?.matches(':popover-open')) groupMenu.current.hidePopover();
    setGroupEdit({previous});
  }
  const updateGroup = async (fields: FormData) => {
    const previous = groupEdit!.previous;
    const name = String(fields.get('name') ?? '').trim();
    if (!name) throw Error('请输入分组名称。');
    if (name === previous) return;
    if (groupNames.includes(name)) throw Error('已有同名分组。');
    if(previous===null&&groups.includes(name)&&layout.removedGroups?.includes(name)){
      await commit({removedGroups:layout.removedGroups.filter(n=>n!==name),groups:[...groupNames,name]});
      select(name);return;
    }
    if (previous === null || groups.includes(previous)) await saveGroup!(name, previous);
    if (previous !== null && Object.values(assignments).includes(previous)) {
      const next = Object.fromEntries(Object.entries(assignments).map(([id, group]) => [id, group === previous ? name : group]));
      persistAssignments(next);
    }
    if(previous){
      if(folders.some(f=>f.group===previous)||blocks.some(b=>b.group===previous)||bookmarks.some(b=>b.group===previous))persist({
        bookmarks:bookmarks.map(b=>b.group===previous?{...b,group:name}:b),
        folders:folders.map(f=>f.group===previous?{...f,group:name}:f),
        widgets:blocks.map(b=>b.group===previous?{...b,group:name}:b)
      });
      await wallpaper.renamePage(previous,name);
    }
    choose(name);
    if (previous !== null && order.includes(previous)) persistOrder(order.map(group => group === previous ? name : group));
  };
  function openMenu(previous: string | null, x: number, y: number, restore?: HTMLElement) {
    groupMenuOrigin.current=restore??directory.current;
    groupMenuOrigin.current?.focus({preventScroll:true});
    flushSync(()=>setMenuGroup(previous));
    showWorkbenchMenu(groupMenu.current!, x, y);
  }
  const canOpenBlank = true;
  const blankTarget = (target: EventTarget) => canOpenBlank && target instanceof Element &&
    !target.closest('.workbench-group-title, .workbench-card, .workbench-tool-shell, button, select, .workbench-tool-menu, form, dialog');
  const {claimContext,pointerEvents} = useWorkbenchLongPress((x,y) => {
    if (groupMenu.current) openMenu(null,x,y);
  }, blankTarget);
  const lift=preview?.item.lift;
  const liftedTool=lift&&toolsById.get(preview!.item.id);
  const liftedWidget=blocks.find(block=>block.id===liftedTool?.id);
  const LiftedIcon=liftedWidget&&widgetIcons[liftedWidget.kind];
  return <div ref={directory} className="workbench-directory"
    style={{...cardGlass,'--desk-icon':prefs.iconSize+'px',
      '--desk-radius':prefs.radius+'%','--desk-gap':prefs.gap+'px','--desk-color-title':light?'#122843':prefs.clockColor,
      '--desk-color-text':light?'#142b42':prefs.textColor,'--desk-columns':prefs.columns||undefined} as React.CSSProperties}
    data-card-light={cardLight(resolved==='dark'?48:255)} data-light={!!light} data-header-light={!!headerLight} data-immersive-header={prefs.immersiveHeader||undefined} data-columns={prefs.columns||undefined} data-preserve-grid={preferredCols>5||undefined} data-hover={prefs.hover} data-description={prefs.showDescription} data-hide-bookmark-url={prefs.hideBookmarkUrl||undefined} data-dragging={!!preview} tabIndex={0}
    {...dragEvents}
    data-selecting={!!selection.selected||undefined}
    onPointerDownCapture={selection.start}
    onClickCapture={event=>{
      const card=(event.target as Element).closest<HTMLElement>('[data-select-id]');
      if(card&&(selection.selected||event.shiftKey)){
        event.preventDefault();event.stopPropagation();selection.toggle(card.dataset.selectId!);return;
      }
      dragEvents.onClickCapture(event);pageEvents.onClickCapture(event);
    }}
    onDragStart={event => event.preventDefault()}
    onDragOver={e=>{
      if(!current||!e.dataTransfer.types.some(t=>bookmarkDropTypes.includes(t))||
         (e.target as Element).closest('input,textarea,dialog'))return;
      e.preventDefault();e.dataTransfer.dropEffect='copy';
      e.currentTarget.dataset.importing='true';
      e.currentTarget.style.setProperty('--drop-x',Math.min(innerWidth-110,Math.max(110,e.clientX))+'px');
      e.currentTarget.style.setProperty('--drop-y',Math.min(innerHeight-42,e.clientY+38)+'px');
    }}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))delete e.currentTarget.dataset.importing;}}
    onDrop={e=>{
      delete e.currentTarget.dataset.importing;
      if(!current||!e.dataTransfer.types.some(t=>bookmarkDropTypes.includes(t))||e.defaultPrevented||(e.target as Element).closest('input,textarea,dialog'))return;
      e.preventDefault();
      const data=dropped(e.dataTransfer);
      if(data.text)void saveDroppedBookmarks(data,current).catch(error=>showSiteToast({
        type:'error',text:error instanceof Error&&error.message?error.message:'书签未保存，请再拖一次。',
      }));
      else showSiteToast({type:'error',text:'没有读到可保存的网址。'});
    }}
    onMouseDownCapture={event=>{
      // A touch release can synthesize a mouse press after the long-press menu opens.
      // Genuine outside presses already dismissed the menu on pointerdown.
      if(event.button===0&&directory.current?.querySelector('.workbench-tool-menu:popover-open'))event.preventDefault();
    }}
    onPointerDown={event => {
      if((selection.selected||event.shiftKey)&&(event.target as Element).closest('[data-select-id],.desk-batch'))return;
      pointerEvents.onPointerDown(event);dragEvents.onPointerDown(event);pageEvents.onPointerDown(event);}}
    onPointerMove={event => {
      if(!preview&&prefs.hover&&event.pointerType==='mouse'){
        const tile=(event.target as Element).closest<HTMLElement>('.workbench-card');
        if(tile){
          const r=tile.getBoundingClientRect();
          tile.style.setProperty('--desk-light-at',(event.clientX-r.x)+'px '+(event.clientY-r.y)+'px');
        }
      }
      pointerEvents.onPointerMove(event);dragEvents.onPointerMove(event);pageEvents.onPointerMove(event);}}
    onPointerUp={event => {pointerEvents.onPointerUp();dragEvents.onPointerUp(event);pageEvents.onPointerUp(event);}}
    onPointerCancel={event => {pointerEvents.onPointerCancel();dragEvents.onPointerCancel(event);pageEvents.onPointerCancel(event);}}
    onLostPointerCapture={event=>{
      dragEvents.onLostPointerCapture(event);
      if(event.target===event.currentTarget)pageEvents.onPointerCancel(event);
    }}
    onPointerLeave={pointerEvents.onPointerLeave}
    onContextMenu={event => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    if (event.target.closest('.workbench-card, .workbench-tool-shell, button, select, .workbench-tool-menu, form, dialog')) return;
    const title = event.target.closest<HTMLElement>('.workbench-group-title');
    const previous = title?.closest<HTMLElement>('[data-workbench-group]')?.dataset.workbenchGroup ?? null;
    if (previous&&!saveGroup) return;
    event.preventDefault();
    if (previous === null && claimContext()) return;
    openMenu(previous,event.clientX,title?title.getBoundingClientRect().bottom+8:event.clientY,title??undefined);
  }} onKeyDown={event => {
    if(event.defaultPrevented||event.nativeEvent.isComposing||!(event.target instanceof Element)||
      event.target.closest('form,dialog,[popover],input,select,textarea,[contenteditable]'))return;
    const title = event.target.closest<HTMLElement>('.workbench-group-title');
    const card = event.target.closest<HTMLElement>('[data-workbench-tool]');
    const group = (title ?? card)?.closest<HTMLElement>('[data-workbench-group]')?.dataset.workbenchGroup;
    if(!event.altKey&&!event.ctrlKey&&!event.metaKey&&
      (event.key==='ArrowLeft'||event.key==='ArrowRight')){
      event.preventDefault();turn(event.key==='ArrowLeft'?-1:1);return;
    }
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (group && event.altKey && (vertical || card && horizontal)) {
      event.preventDefault();
      const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      const offset = backwards ? -1 : 1;
      if (card && horizontal) {
        const id = card.dataset.workbenchTool!;
        const peers = visibleTools.filter(tool => (assignments[tool.id] || tool.group) === group).map(tool => tool.id);
        const neighbor = peers[peers.indexOf(id) + offset];
        if (!neighbor) return;
        moveTool(id,{group,card:neighbor,before:backwards});
      } else {
        const target = groupNames[groupNames.indexOf(group) + offset];
        if (!target) return;
        if (card) {moveTool(card.dataset.workbenchTool!,{group:target});choose(target);}
        else moveGroup(group,target);
      }
      const selector = card ? `[data-workbench-tool="${CSS.escape(card.dataset.workbenchTool!)}"]`
        : `[data-workbench-group="${CSS.escape(group)}"] .workbench-group-title`;
      requestAnimationFrame(() => directory.current?.querySelector<HTMLElement>(selector)?.focus());
      return;
    }
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    if (title && saveGroup) {
      event.preventDefault();
      const bounds = title.getBoundingClientRect();
      openMenu(title.closest<HTMLElement>('[data-workbench-group]')!.dataset.workbenchGroup!, bounds.left,bounds.bottom+8,title);
    } else if (event.target === event.currentTarget && canOpenBlank) {
      event.preventDefault();
      openMenu(null,16,64,event.currentTarget);
    }
  }}>
    {wallpaper.background}
    {studio.agenda&&<WorkbenchEditor browse title="日历" done="" save={async()=>{}} close={()=>{
      studio.setAgenda(false);
      const url=new URL(location.href);
      if(url.searchParams.has('calendar')){url.searchParams.delete('calendar');window.history.replaceState(window.history.state,'',url);}
    }}><div className="desk-widget desk-calendar-modal" data-widget="日历"><div className="desk-widget-body">
      <Calendar studio={studio} active/>
    </div></div></WorkbenchEditor>}
    {studio.desk.tasks?.filter(t=>t.id===studio.selected).map(task=><TaskEditor view={view} refresh={studio.refreshTasks} key={task.id} draft={{...task,task}} connected={studio.connected}
      close={()=>studio.inspect(undefined)} save={async({task:_,newId:__,...patch})=>studio.saveTasks(studio.desk.tasks!.map(t=>t.id===task.id?{...t,...patch}:t),task.id)}/>)}
    {capture&&<TaskEditor view={view} draft={{text:capture}} connected={studio.connected}
      close={()=>startCapture('')} save={async({task:_,newId,...value})=>{
        const existing=studio.desk.tasks??[];
        if(existing.filter(t=>!studio.connected||!t.done).length>=300)throw Error('待办已满，请先清理');
        const id=newId??deskId();
        return studio.saveTasks([{...value,id,done:false},...existing],id);
      }}/>}
    {launcher!==null&&<DeskLauncher create={text=>{launch(null);startCapture(text);}} initial={launcher} studio={studio} current={current} names={groupNames} close={()=>launch(null)}
      choose={choose} aliases={aliases}
      tools={tools.map(t=>({...t,group:assignments[t.id]||t.group}))}
      openTool={openTool}
      organize={(ids,name)=>{
        const keys=new Set(ids),next={...assignments};
        for(const id of ids)next[id]=current;
        persist({assignments:next,folders:[...folders.map(f=>({...f,items:f.items.filter(i=>!keys.has(i))})),
          {id:folderId(),group:current,name,items:ids}]});
      }}/>}
    {alias&&<WorkbenchEditor title="应用搜索别名" subject={alias.title} done="别名已保存" close={()=>editAlias(undefined)} save={async fields=>{
      const value=String(fields.get('alias')||'').trim(),next={...aliases};
      if(value)next[alias.id]=value;else delete next[alias.id];
      await commit({aliases:next});
    }}><label>别名<input name="alias" defaultValue={aliases[alias.id]} maxLength={32}/></label></WorkbenchEditor>}
    {editingBookmark&&<BookmarkEditor bookmark={editingBookmark.bookmark} groups={groupNames} currentGroup={editingBookmark.group}
      fallbackIcon={bookmarkIcon(editingBookmark.bookmark.url,known)} view={view}
      close={()=>editBookmark(undefined)} save={saveBookmarkEdit}/>}
    {picker&&<WorkbenchEditor browse title="添加小组件" done="" close={()=>pick(false)} save={async()=>{}}>
      <div className="desk-choices">{widgets.filter(k=>!['服务','设备状态'].includes(k)||saveGroup).map(kind=>{
        const Icon=widgetIcons[kind];
        return <button key={kind} type="button" data-kind={kind} aria-label={kind} onClick={e=>leaveDialog(e.currentTarget.closest('dialog')!,()=>addWidget(kind))}>
          <Icon size={19}/><span>{kind}<small>{widgetHints[kind]}</small></span><Plus size={15}/>
        </button>;
      })}</div>
      {studio.connected&&<label className="desk-check"><input type="checkbox" checked={!!studio.desk.digest} onChange={e=>studio.change({digest:e.target.checked})}/>每天 9 点汇总今日与逾期待办</label>}
    </WorkbenchEditor>}
    <Organizer selection={selection} layout={layout} tools={tools} pages={groupNames} current={current} commit={commit} onDelete={removeBookmarksBatch}/>
    {!!undoStamp&&!selection.selected&&<button type="button" className="desk-undo" onClick={undo}>撤销</button>}
    <div className="wrap desk-body">
      <div className="desk-head">
        <div className="desk-category" data-workbench-group={current}>
          {current&&<h1 key={current} className="workbench-group-title" tabIndex={0} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={event=>{if(saveGroup&&event.key==='Enter')openGroup(current);}}
            onClick={()=>{if(saveGroup&&matchMedia('(pointer:coarse)').matches)openGroup(current);}}
            title={current}>{current}</h1>}
        </div>
        <Clock seconds={wallpaper.prefs.seconds}/>
        <DeskSettings open={()=>wallpaper.open()}/>
      </div>
      <DeskSearch tasks={studio.desk.tasks} used={studio.desk.used} key={view.accountId} view={view} settings={search} ask={launch} aliases={aliases}
        tools={tools.map(t=>({...t,group:assignments[t.id]||t.group}))} openTool={openTool} edit={()=>wallpaper.open('搜索引擎')}/>
      <PageDots menu={openMenu} reorder={(from,to)=>moveGroup(from,to,current)} add={saveGroup?()=>openGroup(null):undefined} names={groupNames} current={current} choose={choose} dragging={!!preview} target={preview?.target?.group}
        previews={groupNames.map((name):PagePreview=>{
          const groupTools=forGroup(name);
          const cols=capacity||7;
          const items=groupTools.map(tool=>{
            const folder=foldersById.get(tool.id);
            const [cw=1,ch=1]=sizeFor(tool.id).split('x').map(Number);
            const slot=positionFor(tool.id);
            const validSlot=slot&&slot.columns===cols?slot:undefined;
            if(tool.revision==='widget'){
              return {id:tool.id,kind:'widget' as const,title:tool.title,widgetKind:tool.title,
                col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
            }
            if(folder){
              const fItems=contents(folder);
              return {id:tool.id,kind:'folder' as const,title:tool.title,
                folderIcons:fItems.map(i=>i.icon).filter((x):x is string=>!!x).slice(0,4),
                col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
            }
            return {id:tool.id,kind:'tool' as const,title:tool.title,icon:tool.icon,
              col:validSlot?.column,row:validSlot?.row,colSpan:Math.max(1,cw),rowSpan:Math.max(1,ch)};
          });
          return {name,count:groupTools.length,columns:cols,items};
        })}/>
      <div className="desk-collection">
      <div ref={track} data-sliding={!!slide} className="desk-track">
      {!current&&<ResourceEmptyState title="工作台暂无工具入口"/>}
      {pages.map(name=>{
        const peer=name!==current;
        const parked=peer&&name!==slide?.peer;
        return <DeskGrid key={name} layout={layout} parked={parked} render={()=>{
        const groupTools=forGroup(name);
        // A native client may have placed single-cell cards over a web-only widget.
        // Keep the first valid rectangle and auto-flow any conflicts.
        const occupied=new Map<number,number>();
        const placed=new Set<string>();
        for(const tool of groupTools){
          const slot=positionFor(tool.id);
          if(!slot||slot.columns!==capacity)continue;
          const [w,h]=sizeFor(tool.id).split('x').map(Number);
          const column=Math.min(slot.column,Math.max(1,capacity-w+1));
          const mask=((1<<Math.min(capacity,w))-1)<<(column-1);
          let row=slot.row;
          while(row<slot.row+h&&!((occupied.get(row)??0)&mask))row++;
          if(row<slot.row+h)continue;
          placed.add(tool.id);
          for(row=slot.row;row<slot.row+h;row++)occupied.set(row,(occupied.get(row)??0)|mask);
        }
        const positioned=placed.size>0;
        const renderTools=positioned?groupTools:[...groupTools].sort((a,b)=>{
          const sa=positionFor(a.id),sb=positionFor(b.id);
          if(sa&&sb)return (sa.row-sb.row)||(sa.column-sb.column);
          if(sa)return -1;
          if(sb)return 1;
          return 0;
        });
        // On 2-column narrow/mobile auto-flow, avoid orphan gaps:
        // promote 1-col widgets to full width and stretch a lone bottom 1x1 card across the row.
        const mobileCompact=!positioned&&capacity===2;
        const mobileFullSpanIds=new Set<string>();
        if(mobileCompact){
          let col0=0,col1=0;
          const singles:{id:string;row:number;col:0|1}[]=[];
          for(const tool of renderTools){
            const isWidget=blocks.some(b=>b.id===tool.id);
            const isFolder=foldersById.has(tool.id);
            const [cw=1,ch=1]=sizeFor(tool.id).split('x').map(Number);
            const span=isWidget?2:Math.min(2,Math.max(1,cw));
            if(span>=2){
              const r=Math.max(col0,col1);
              col0=col1=r+ch;
            }else{
              const c:0|1=col0<=col1?0:1;
              const r=c===0?col0:col1;
              if(!isFolder&&ch===1)singles.push({id:tool.id,row:r,col:c});
              if(c===0)col0+=ch;else col1+=ch;
            }
          }
          if(Math.abs(col0-col1)===1){
            const maxRow=Math.max(col0,col1)-1;
            const loneCol:0|1=col0>col1?0:1;
            const lone=singles.find(s=>s.row===maxRow&&s.col===loneCol);
            if(lone)mobileFullSpanIds.add(lone.id);
          }
        }
        const serviceStatus=(id:string)=>studio.manager&&toolsById.get(id)?.revision!=='bookmark'&&<Status check={studio.health?.checks.find(c=>c.id===id)}
          fallback={studio.health?'尚无检测结果':'暂未取得服务状态'}/>;
        const renderCard=(tool:Tool,inside=false,folderSize?:string)=>{
          const folder=foldersById.get(tool.id);
          const folderLayout=folder?folderPreviewLayout(folderSize).mode:undefined;
          const host=nasHostOf(tool);
          const cardStyle=host?{'--nas-host-accent':nasHostAccent(host)} as CSSProperties:undefined;
          return <a data-folder={folder?'true':undefined} data-contains={folder?.items.join(' ')} data-folder-layout={folderLayout&&folderLayout!=='compact'?folderLayout:undefined} data-merge={merge===tool.id||undefined} data-nas-host={host||undefined} key={tool.id} className="workbench-card site-card site-card-neutral" href={tool.url} style={cardStyle}
          target={externalLinkTarget(tool.url)} rel="noopener noreferrer" title={tool.title} data-tooltip-overflow="strong" draggable={false} data-workbench-tool={inside?undefined:tool.id}
          onClick={event=>{if(!folder&&!event.defaultPrevented){rememberTool(tool.id);}}}
          data-select-id={inside||folder?undefined:tool.id}
          data-picked={!inside&&!folder&&selection.selected?.has(tool.id)||undefined}
          aria-pressed={!inside&&!folder&&selection.selected?selection.selected.has(tool.id):undefined}
          role={!inside&&!folder&&selection.selected?'button':undefined}
          data-recent={recent===tool.id||undefined}
          data-drag-source={preview?.item.kind === 'tool' && preview.item.id === tool.id || undefined}
          data-yield={preview?.target?.card===tool.id&&!preview.target.center&&!merge?(preview.target.before?'right':'left'):undefined}
          data-insert={!preview?.target?.slot && preview?.target?.card === tool.id ? preview.target.before ? 'before' : 'after' : undefined}
          aria-keyshortcuts={inside?undefined:"Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"}>
          <ToolCardContent tool={tool} recent={recent===tool.id} items={folder?contents(folder):undefined} folderSize={folderSize} onCaptureIcon={captureBookmarkIcon} host={host}/>
          {!folder&&serviceStatus(tool.id)}
        </a>;
        };
        return <section hidden={parked} inert={peer} aria-hidden={peer||undefined}
          style={!parked&&peer&&slide?{left:slide.direction*(slide.phase==='turn'?-100:100)+'vw'}:undefined}
          className={parked?undefined:peer?'desk-peer':'workbench-group'} data-capacity={capacity} data-positioned={positioned||undefined} data-workbench-group={peer?undefined:name} aria-label={name}>
          {!peer&&!merge&&preview?.target?.group===name&&preview.target.marker&&<div aria-hidden="true" className="desk-widget-slot" style={preview.target.marker}/>}
          <div className="workbench-grid" style={{...(positioned?undefined:grid(renderTools))??(capacity?{gridTemplateColumns:'repeat('+capacity+',minmax(0,1fr))'}:undefined),"--capacity":capacity} as React.CSSProperties & {"--capacity":number}}>
            {renderTools.map(tool => {
              const folder=foldersById.get(tool.id);
              const widget=blocks.find(b=>b.id===tool.id);
              const saved=positionFor(tool.id);
              const position=placed.has(tool.id)?saved:undefined;
              const resize=(size:string)=>persist({sizes:{...sizes,[tool.id]:size},...placeCard(tool.id,name,saved,size)});
              const [w,h]=sizeFor(tool.id).split('x').map(Number);
              if(widget){
                const rawSize=sizes[tool.id]||'2x2';
                const effectiveSize=mobileCompact&&rawSize.startsWith('1x')?'2x'+rawSize.slice(2):rawSize;
                return <WidgetCard capacity={capacity} position={position} key={tool.id} id={tool.id} kind={widget.kind} size={effectiveSize}
                  dragging={preview?.item.id===tool.id} insert={!preview?.target?.slot&&preview?.target?.card===tool.id?preview.target.before?'before':'after':undefined}
                  resize={resize} remove={()=>removeWidget(tool.id)}>
                  <WidgetBody ask={launch} id={tool.id} drafts={taskDrafts} active={!peer} kind={widget.kind} studio={studio} tools={tools} pins={pins}/>
                </WidgetCard>;
              }
              const editBookmarkAction=(bookmarkTool:Tool)=><button type="button" onClick={e=>{
                e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                const found=bookmarks.find(b=>b.id===bookmarkTool.id);
                if(found)editBookmark({bookmark:found,group:name});
              }}><Pencil size={16}/>编辑</button>;
              if(folder)return <FolderCard cellWidth={cellWidth} position={position} capacity={capacity} size={sizes[tool.id]||'1x1'} resize={resize}
                groupNames={groupNames}
                renderPreview={t=><ToolCardContent tool={t} recent={recent===t.id}/>}
                renderItem={t=>
                <WorkbenchToolActions tool={t} groups={groups} currentGroup={name} extra={<>
                  <button type="button" onClick={e=>{
                    e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                    moveTool(t.id,{group:name});
                  }}><FolderIcon size={16}/>移出文件夹</button>
                  {t.revision==='bookmark'?editBookmarkAction(t):save&&!t.id.startsWith('builtin-')&&<button type="button" onClick={e=>{
                    e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                    setFolderEdit({tool:t,group:name});
                  }}><Pencil size={16}/>编辑</button>}
                </>}>{renderCard(t,true)}</WorkbenchToolActions>} key={tool.id} folder={folder} folders={folders} lookup={toolsById}
                update={next=>commit({folders:next})} releaseTo={async (itemId,target)=>{
                  if(target.folderId&&foldersById.has(target.folderId)&&target.folderId!==folder.id){
                    const dest=foldersById.get(target.folderId)!;
                    const nextFolders=folders.map(f=>f.id===folder.id?{...f,items:f.items.filter(k=>k!==itemId)}:
                      f.id===dest.id?{...f,items:[...f.items.filter(k=>k!==itemId),itemId]}:f);
                    const nextPos={...positions};delete nextPos[itemId];
                    await commit({folders:nextFolders,assignments:{...assignments,[itemId]:dest.group},positions:nextPos});
                    return;
                  }
                  if(target.group&&target.group!==folder.group&&groupNames.includes(target.group)){
                    const nextFolders=folders.map(f=>f.id===folder.id?{...f,items:f.items.filter(k=>k!==itemId)}:f);
                    const nextPos={...positions};delete nextPos[itemId];
                    await commit({folders:nextFolders,assignments:{...assignments,[itemId]:target.group},positions:nextPos});
                    showSiteToast({text:'已移至「'+target.group+'」'});
                    return;
                  }
                  const nextFolders=folders.map(f=>f.id===folder.id?{...f,items:f.items.filter(k=>k!==itemId)}:f);
                  let slot:{columns:number;column:number;row:number}|undefined;
                  if(target.point&&capacity){
                    const area=directory.current?.querySelector<HTMLElement>('.workbench-group');
                    const gridEl=area?.querySelector<HTMLElement>(':scope > .workbench-grid');
                    if(area&&gridEl){
                      const rect=area.getBoundingClientRect(),top=gridEl.getBoundingClientRect().top,cs=getComputedStyle(gridEl);
                      const colGap=parseFloat(cs.columnGap)||0,rowGap=parseFloat(cs.rowGap)||0;
                      const pitch=(rect.width+colGap)/capacity,step=(parseFloat(cs.gridAutoRows)||84)+rowGap;
                      if(pitch>0&&step>0&&target.point.x>=rect.left&&target.point.x<=rect.right&&target.point.y>=top-24){
                        const [cw]=sizeFor(itemId).split('x').map(Number);
                        const col=Math.max(1,Math.min(Math.max(1,capacity-cw+1),Math.floor((target.point.x-rect.left)/pitch)+1));
                        const row=Math.min(1999,Math.max(1,Math.floor((target.point.y-top)/step)+1));
                        slot={columns:capacity,column:col,row};
                      }
                    }
                  }
                  if(slot){
                    const snapshot=gridSlots(directory.current?.querySelector('.workbench-group'));
                    await commit({folders:nextFolders,...placeCard(itemId,name,slot,sizeFor(itemId),snapshot)});
                  }else await commit({folders:nextFolders});
                }} remove={withBookmarks=>removeFolder(folder,withBookmarks)}>{display=>renderCard(tool,false,display)}</FolderCard>;
              const card=renderCard(tool);
              const cardPlacement=position
                ?{gridColumn:Math.min(position.column,Math.max(1,capacity-w+1))+' / span '+Math.min(capacity,w),gridRow:position.row+' / span '+h}
                :mobileFullSpanIds.has(tool.id)?{gridColumn:'span 2'}:undefined;
              return <WorkbenchToolActions hdIcons={view.catalog?.integrations?.hdIcons} placement={cardPlacement} extra={<>
                {!!destinations.length&&<button type="button" className="desk-touch-action" onClick={e=>{
                  e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                  setMoving(tool);
                }}><FolderIcon size={16}/>移动到…</button>}
                {tool.revision==='bookmark'&&editBookmarkAction(tool)}
                {tool.revision==='bookmark'&&<button type="button" className="workbench-menu-danger" onClick={e=>{
                  e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                  persist(removeBookmarks(new Set([tool.id])));
                }}><Trash2 size={16}/>移除书签</button>}
                <button type="button" onClick={e=>{
                  e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                  persist({pins:pins.includes(tool.id)?pins.filter(id=>id!==tool.id):[...pins,tool.id]});
                }}><Star size={16} fill={pins.includes(tool.id)?'currentColor':'none'}/>{pins.includes(tool.id)?'取消收藏':'加入收藏'}</button>
                <button type="button" onClick={e=>{e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();editAlias(tool);}}><Tag size={16}/>设置别名</button>
              </>} size={sizes[tool.id]||'1x1'} resize={resize} key={tool.id} tool={tool} groups={groups} currentGroup={name} save={save&&tool.revision!=='bookmark'&&!tool.id.startsWith('builtin-')?async (source, changes) => {
                const groupChanged = changes && changes.group !== name;
                await save(source, changes && !groupChanged ? {...changes,group:source.group} : changes);
                if (groupChanged) choose(changes.group);
                if ((groupChanged||!changes) && (assignments[source.id]||positions[source.id])) {
                  const next = {...assignments};
                  delete next[source.id];
                  persist({assignments:next,...placeCard(source.id,name)});
                }
              }:undefined}>{card}</WorkbenchToolActions>;
            })}
          </div>
          {!groupTools.length&&<div className="workbench-group-empty">
            <LayoutGrid size={30} aria-hidden="true"/>
            <p>这个分组还没有工具</p>
            <div>{pageActions(name)}</div>
          </div>}
        </section>;
        }}/>;
      })}
      </div></div>
    </div>
    {preview && (lift && liftedTool ? createPortal(
      <div aria-hidden="true"
        data-folder-layout={foldersById.has(liftedTool.id)&&folderPreviewLayout(sizeFor(liftedTool.id)).mode!=='compact'?folderPreviewLayout(sizeFor(liftedTool.id)).mode:undefined}
        data-over-page={preview.target?.page||undefined}
        data-widget-placement={liftedWidget&&preview.target?.slot?true:undefined} className="workbench-card site-card site-card-neutral workbench-drag-preview"
        style={{...cardGlass,left:preview.x+lift.dx,top:preview.y+lift.dy,width:lift.width,height:lift.height,
          '--desk-icon':wallpaper.prefs.iconSize+'px'} as React.CSSProperties}>
        {liftedWidget&&LiftedIcon?<><span className="workbench-drag-icon"><LiftedIcon size={24}/></span>
          <strong>{liftedWidget.kind}</strong><p>松开放置</p></>:<ToolCardContent tool={liftedTool} recent={recent===liftedTool.id} items={foldersById.has(liftedTool.id)?contents(foldersById.get(liftedTool.id)!):undefined} folderSize={foldersById.has(liftedTool.id)?sizeFor(liftedTool.id):undefined}/>}
      </div>,document.body
    ) : <div aria-hidden="true" className="workbench-group-preview" style={{left:preview.x,top:preview.y}}>{preview.item.label}</div>)}
    <div ref={groupMenu} popover="manual" className="workbench-tool-menu" role="group"
      aria-label={menuGroup === null ? '工作台空白处操作' : `${menuGroup}的分组操作`}>
      {menuGroup!==null?<><strong>{menuGroup}</strong>
        {saveGroup&&<button type="button" onClick={()=>openGroup(menuGroup)}><Pencil size={16}/>编辑分组</button>}
        <button type="button" className="workbench-menu-danger" disabled={groupNames.length<2} onClick={()=>{
          groupMenu.current?.hidePopover();
          wallpaper.open('分页排序',menuGroup);
        }}><Trash2 size={16}/>删除分页</button></>:<>
        {pageActions(current,true)}
        {saveGroup&&<button type="button" onClick={()=>openGroup(null)}><Plus size={16}/>新增分组</button>}
        <hr/>
        <button type="button" onClick={()=>{groupMenu.current!.hidePopover();wallpaper.open('壁纸设置');}}><Image size={16}/>更换壁纸</button>
        <button type="button" onClick={()=>{groupMenu.current!.hidePopover();void wallpaper.random();}}><Shuffle size={16}/>随机壁纸</button>
        <button type="button" onClick={()=>{groupMenu.current!.hidePopover();void wallpaper.dislike();}}><ThumbsDown size={16}/>不喜欢当前壁纸</button>
        <hr/>
        <button type="button" onClick={()=>{groupMenu.current!.hidePopover();wallpaper.open('基础设置');}}><Settings size={16}/>设置</button>
      </>}
    </div>
    {moving&&<WorkbenchEditor title="移动到"
      subject={moving.title} close={()=>setMoving(undefined)} done="已移动"
      save={async fields=>{
        const key=String(fields.get('choice'));
        const id=moving.id;
        const target=destinations.find(d=>d.key===key)?.target;
        if(!target||!loose.some(t=>t.id===id)||(target.card&&!foldersById.has(target.card)))throw Error('请重新选择。');
        const patch=movePatch(id,target);
        if(!patch)throw Error('无法移动该工具。');
        await commit(patch);
      }}>
      <ChoiceField label="目标位置" name="choice" value=""
        options={destinations.map(d=>[d.key,d.label])}/>
    </WorkbenchEditor>}
    {addingFolder&&<WorkbenchEditor title="新建文件夹" close={()=>setAddingFolder(false)} done="文件夹已创建" save={async fields=>{
      const name=String(fields.get('folder')).trim();
      if(!name)throw Error('请输入文件夹名称。');
      await commit({folders:[...folders,{id:folderId(),name,group:current,items:[]}]});
    }}><label>文件夹名称<input name="folder" maxLength={32} defaultValue="文件夹" required/></label></WorkbenchEditor>}
    {importOpen&&<Bookmarks view={view} group={current} layout={layout} existing={tools.map(t=>({...t,group:assignments[t.id]||t.group}))}
      preset={nasPreset??undefined} title={nasPreset?'导入 NAS 应用':undefined}
      locate={group=>{importLinks(false);setNasPreset(null);choose(group);}} close={()=>{importLinks(false);setNasPreset(null);}} commit={commit}/>}
    {folderEdit&&save&&<WorkbenchToolEditor tool={folderEdit.tool} hdIcons={view.catalog?.integrations?.hdIcons}
      groups={groups} defaultGroup={folderEdit.group} close={()=>setFolderEdit(undefined)} save={async changes=>{
        const moved=changes.group!==folderEdit.group;
        await save(folderEdit.tool,moved?changes:{...changes,group:folderEdit.tool.group});
        if(moved)moveTool(folderEdit.tool.id,{group:changes.group});
      }}/>}
    {newToolId && createTool && <WorkbenchToolEditor hdIcons={view.catalog?.integrations?.hdIcons} groups={groups} defaultGroup={groups.includes(current)?current:groups[0]} close={() => setNewToolId(null)}
      save={async changes => {await createTool(newToolId,changes);choose(changes.group);}}/>}
    {wallpaper.dialog}
    {groupEdit && <WorkbenchEditor title={groupEdit.previous === null ? '新增页面' : '编辑分组'}
      close={() => setGroupEdit(null)} save={updateGroup} done="分组已保存">
      <label>{groupEdit.previous===null?'页面名称':'分组名称'}<input name="name" defaultValue={groupEdit.previous ?? ''} maxLength={32} required/></label>
    </WorkbenchEditor>}
  </div>;
}
