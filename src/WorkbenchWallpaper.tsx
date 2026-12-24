import {useReflow} from './workbenchMotion';
import SearchField from './SearchField';
import {FileDropzone,formatFileSize} from './components/arc/file-dropzone/file-dropzone';
import {ColorChoice,ChoiceField} from './WorkbenchFields';
import lake from './workbench-lake.webp';
import cloudImage from './workbench-cloud.webp';
import {artPoster} from './workbench-scenes/art';
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react';
import {PagePreviewStage,type PagePreview} from './WorkbenchStart';
import {useAppearance} from './Appearance';
import {Palette,Upload,ChevronLeft,ChevronRight,BookMarked,Keyboard,History,Play,Shuffle,Maximize2,Heart,Eye,EyeOff,Trash2,PanelsTopLeft,Image,SlidersHorizontal,Search,Check,RotateCcw,GripVertical,ChevronUp,ChevronDown,Server} from 'lucide-react';
import WorkbenchEditor from './WorkbenchEditor';
import {colors,colorNames,defaults,dynamicScenes,staticScenes,readPreferences,validMacId,wallpaperFile,type Preferences,type SceneChoice} from './workbench-scenes/preferences';
import {startScene} from './workbench-scenes/runtime';
import './workbench-scenes/scenes.css';
import prismLicense from './workbench-scenes/react-bits-Prism.txt?raw';
import {EngineFields,readEngineFields,type useSearchSettings} from './WorkbenchSearch';
import {saveSettings,settingsPath,type Layout} from './workbenchPreferences';
import type {WorkbenchView} from './workbenchView';
import RangeInput from './RangeInput';
import {showSiteToast} from './SiteToast';

const macBase='/api/workbench/wallpapers/';
const qualities=[['auto','最高'],['8k','8K'],['6k','6K'],['wide','5.6K'],['uhd','4K'],['hd','高清'],['save','省流']] as const;
function qualityOptions(items:MacScene[]=[],motion:boolean){
  const widths=items.filter(i=>!i.pairedDark&&(motion?i.video||i.motion||i.originalVideo:!i.video)).map(item=>motion?item.videoWidth??(item.uhd60?3840:item.width??0):item.width??0);
  return qualities.filter(([id])=>{
    if(id==='8k')return widths.some(w=>w>=7680);
    if(id==='6k')return widths.some(w=>w>=6000&&w<7680);
    if(id==='wide')return widths.includes(5632);
    return true;
  });
}
function fitsQuality(quality:string,width:number){
  if(quality==='uhd')return width<=4096;
  if(quality==='wide')return width<6000;
  if(quality==='6k')return width<7680;
  return quality==='auto'||quality==='8k';
}
function readQuality(key:string){
  // The old 4k preference meant the best available stream.
  try{return qualities.find(([id])=>id===localStorage.getItem(key))?.[0]??'auto';}
  catch{return 'auto';}
}
const smallTouchScreen=()=>matchMedia('(pointer: coarse) and (max-width: 1100px)').matches;
function aerialStreams(quality:string,mobile:boolean){
  if(quality==='save')return ['720'];
  const hd=mobile?['1080','720']:['2k','1080','720'];
  if(quality==='hd')return hd;
  const hevc=document.createElement('video').canPlayType('video/mp4; codecs="hvc1.2.4.L153.B0"');
  return hevc?['4k','4k-avc',...hd]:['4k-avc',...hd];
}
type MacScene={originalVideo?:boolean;originalStill?:boolean;videoWidth?:number;videoHeight?:number;still4k?:boolean;uhd60?:boolean;motion?:boolean;group?:string;mobile?:boolean;width?:number;height?:number;lossless?:boolean;darkId?:string;pairedDark?:boolean;id:string;label:string;video:boolean;portrait:boolean};
const builtInResolution:Record<string,[number,number]>={lake:[3840,2160],cloud:[3840,2160]};
function canonicalMacItem(id:string,items?:MacScene[]){
  if(!items)return undefined;
  const direct=items.find(item=>item.id===id);
  if(direct?.pairedDark)return items.find(item=>item.darkId===id)??direct;
  return direct;
}
function resolveMacId(id:string,dark:boolean,items?:MacScene[]){
  const item=canonicalMacItem(id,items);
  if(dark){
    if(item?.darkId)return item.darkId;
    if(id.startsWith('pair-'))return id+'-night';
    return id;
  }
  return item&&item.darkId===id?item.id:id;
}
const macImage=(id:string,dark:boolean,items?:MacScene[])=>macBase+resolveMacId(id,dark,items);
function resolutionText(item?:{width?:number;height?:number;uhd60?:boolean}){
  if(item?.width&&item?.height)return item.width+' × '+item.height;
  if(item?.uhd60)return '3840 × 2160';
  return '';
}
const reference:MacScene[]=[];
function sceneResolution(s:SceneChoice,items?:MacScene[]){
  if(s.scene==='mac'){
    const hit=reference.find(a=>a.id===s.macId)||canonicalMacItem(s.macId,items);
    return resolutionText(hit);
  }
  const dim=builtInResolution[s.scene];
  return dim?dim[0]+' × '+dim[1]:'';
}
const sections=[
  ['壁纸设置',Image,'外观与壁纸'],['基础设置',SlidersHorizontal,'桌面布局'],['分页排序',PanelsTopLeft,'页面管理'],
  ['搜索引擎',Search,'搜索引擎'],['书签管理',BookMarked,'书签管理'],
  ['快捷操作',Keyboard,'快捷操作'],['NAS 应用导入',Server,'应用导入'],
] as const;
const libraries=[['静态',Image],['动态',Play],['颜色',Palette],['自定义',Upload],['收藏',Heart],['最近',History]] as const;
type Section=typeof sections[number][0];
type Change=(patch:Partial<Preferences>)=>void;
const macPatch=({id,video,portrait}:MacScene)=>({scene:'mac',macId:id,macVideo:!!video,macPortrait:!!portrait});
const gradient=(p:Preferences)=>'linear-gradient('+p.angle+'deg,'+p.color+','+p.endColor+')';

function choice({scene,macId,macVideo,macPortrait,color,endColor,angle}:SceneChoice){
  return {scene,macId,macVideo,macPortrait,color,endColor,angle};
}
function same(a:SceneChoice,b:SceneChoice){
  return a.scene===b.scene&&(a.scene==='mac'?a.macId===b.macId&&!!a.macVideo===!!b.macVideo:a.scene==='color'?a.color===b.color:
    a.scene!=='gradient'||a.color===b.color&&a.endColor===b.endColor&&a.angle===b.angle);
}
function wallpaperKey(s:SceneChoice,custom?:string){
  switch(s.scene){
    case 'mac':return 'mac:'+s.macId;
    case 'custom':return 'custom:'+(custom??'local');
    case 'color':return 'color:'+s.color.toLowerCase();
    case 'gradient':return 'gradient:'+s.color.toLowerCase()+':'+s.endColor.toLowerCase()+':'+s.angle;
    default:return s.scene;
  }
}
function remember(p:Preferences):Preferences{
  return {...p,recent:[choice(p),...p.recent.filter(item=>!same(item,p))].slice(0,12)};
}
function label(s:SceneChoice,items?:MacScene[]){
  return [...staticScenes,...dynamicScenes].find(a=>a.id===s.scene)?.label??
    (s.scene==='mac'?reference.find(a=>a.id===s.macId)?.label||canonicalMacItem(s.macId,items)?.label||'图片壁纸':s.scene==='custom'?'自定义壁纸':s.color);
}
// A stable shuffle per account and round keeps reloads and other tabs in sync.
function wallpaperIndex(key:string,slot:number,count:number){
  if(count===1)return 0;
  const round=Math.floor(slot/count);
  function shuffle(block:number){
    let seed=2166136261;
    for(const ch of key+':'+block)seed=Math.imul(seed^ch.charCodeAt(0),16777619);
    const order=Array.from({length:count},(_,i)=>i);
    for(let i=count-1;i>0;i--){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const j=Math.floor(seed/4294967296*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    return order;
  }
  if(count===2)return shuffle(0)[slot%2];
  const order=shuffle(round);
  if(order[0]===shuffle(round-1)[count-1])[order[0],order[1]]=[order[1],order[0]];
  return order[slot%count];
}
let macCache:{accountId:string;items:MacScene[]}|undefined;
function useMacWallpapers(canManage:boolean,accountId:string){
  const [items,setItems]=useState<MacScene[]|undefined>(()=>canManage&&macCache?.accountId===accountId?macCache.items:undefined);
  useEffect(()=>{
    if(!canManage){
      if(macCache?.accountId===accountId)macCache=undefined;
      setItems(undefined);
      return;
    }
    if(macCache?.accountId===accountId)setItems(macCache.items);
    else setItems(undefined);
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>{controller.abort();setItems(current=>current??[]);},4000);
    fetch(macBase+'index.json',{signal:controller.signal}).then(async res=>{
      if(!res.ok)throw Error();
      const data:MacScene[]=await res.json();
      if(!controller.signal.aborted){
        const valid=data.filter(item=>validMacId(item.id)&&typeof item.label==='string');
        macCache={accountId,items:valid};
        setItems(valid);
      }
    }).catch(()=>{if(!controller.signal.aborted)setItems(current=>current??[]);}).finally(()=>clearTimeout(timeout));
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[canManage,accountId]);
  return canManage?items:undefined;
}
function validStoredScene(s:unknown):s is SceneChoice{
  if(!s||typeof s!=='object')return false;
  const x=s as Partial<SceneChoice>;
  return typeof x.scene==='string'&&(x.scene!=='mac'||validMacId(x.macId));
}
function readStoredPick(storage:Storage,storageKey:string){
  try{
    const parsed=JSON.parse(storage.getItem(storageKey)||'null');
    if(parsed&&typeof parsed.period==='string'&&validStoredScene(parsed.scene))return parsed as {period:string;scene:SceneChoice};
  }catch{/* Ignore unavailable storage. */}
  return undefined;
}
function useCycle(p:Preferences,key:string,openingSeed:number,choices:SceneChoice[],ready:boolean,excluded:ReadonlySet<string>,cloud?:string){
  // A manual pick lasts only for this opening or the current local time slot.
  const storageKey=key+':manual-wallpaper';
  const cycleKey=key+':cycle-wallpaper';
  type Pick={period:string;scene:SceneChoice};
  const [manual,setManual]=useState<Pick|undefined>(()=>readStoredPick(sessionStorage,storageKey));
  const [cached,setCached]=useState<Pick|undefined>(()=>readStoredPick(localStorage,cycleKey));
  const [,tick]=useState(0);
  const n=choices.length;
  useEffect(()=>{
    if(n<2||!['hour','day'].includes(p.cycle))return;
    let timer:number;
    function schedule(){
      clearTimeout(timer);
      const now=new Date(),next=new Date(now);
      if(p.cycle==='day')next.setHours(24,0,0,0);
      else next.setMinutes(60,0,0);
      timer=window.setTimeout(update,next.getTime()-now.getTime());
    }
    function update(){tick(i=>i+1);schedule();}
    schedule();
    document.addEventListener('visibilitychange',update);
    window.addEventListener('pageshow',update);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('pageshow',update);
    };
  },[p.cycle,n]);
  const now=new Date();
  const local=now.getTime()-now.getTimezoneOffset()*60000;
  const slot=Math.floor(local/(p.cycle==='day'?86400000:3600000));
  const period=p.cycle+':'+(p.cycle==='open'?openingSeed:slot);
  const active=n>0&&['open','hour','day'].includes(p.cycle);
  const timed=active&&p.cycle!=='open';
  const manualMatch=active&&manual?.period===period&&!excluded.has(wallpaperKey(manual.scene,cloud))?manual.scene:undefined;
  const manualIndex=manualMatch?choices.findIndex(item=>same(item,manualMatch)):-1;
  const cachedMatch=timed&&cached?.period===period&&!excluded.has(wallpaperKey(cached.scene,cloud))?cached.scene:undefined;
  const cachedIndex=ready&&cachedMatch?choices.findIndex(item=>same(item,cachedMatch)):-1;
  const automatic=!active||!ready?-1:p.cycle==='open'?Math.floor(openingSeed*n):wallpaperIndex(key+':'+p.cycle,slot,n);
  let selected:SceneChoice|undefined;
  if(active){
    if(manualIndex>=0)selected=choices[manualIndex];
    else if(manualMatch)selected=manualMatch;
    else if(cachedIndex>=0)selected=choices[cachedIndex];
    else if(cachedMatch)selected=cachedMatch;
    else if(automatic>=0)selected=choices[automatic];
  }
  const pending=active&&!ready&&!selected;
  useEffect(()=>{
    if(!timed){
      if(cached){
        setCached(undefined);
        try{localStorage.removeItem(cycleKey);}catch{/* Ignore storage restrictions. */}
      }
      return;
    }
    if(!ready||!selected||manualMatch)return;
    const next={period,scene:choice(selected)};
    if(cached?.period===next.period&&same(cached.scene,next.scene))return;
    setCached(next);
    try{localStorage.setItem(cycleKey,JSON.stringify(next));}catch{/* Keep in-memory cache. */}
  },[timed,ready,period,selected,cached,cycleKey]);
  function pick(scene?:SceneChoice){
    const next=scene?{period,scene}:undefined;
    setManual(next);
    try{
      if(next&&p.cycle!=='open'){
        sessionStorage.setItem(storageKey,JSON.stringify(next));
        localStorage.setItem(cycleKey,JSON.stringify(next));
      }else{
        sessionStorage.removeItem(storageKey);
        if(!next)localStorage.removeItem(cycleKey);
      }
    }catch{/* This tab still has the in-memory selection. */}
    if(next&&p.cycle!=='open')setCached(next);
    else if(!next)setCached(undefined);
  }
  return {live:selected?{...p,...selected}:p,pick,active,pending};
}
function combine(p:Preferences,base:Preferences,name:string,scoped:boolean){
  const pages=base.pages.filter(page=>page.name!==name);
  if(!scoped)return {...p,pages};
  const {iconSize,columns,gap,align,brightness,blur}=p;
  return {...p,...choice(base),iconSize:base.iconSize,columns:base.columns,gap:base.gap,align:base.align,
    brightness:base.brightness,blur:base.blur,pages:[...pages,{...choice(p),name,iconSize,columns,gap,align,brightness,blur}]};
}
// Hold the last visible scene while a replacement image decodes. A stale load
// must never replace a newer selection, including when a preview is cancelled.
function observeDisplay(update:()=>void){
  let density=matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  function moved(){
    density=matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    density.addEventListener('change',moved,{once:true});
    update();
  }
  density.addEventListener('change',moved,{once:true});
  window.addEventListener('resize',update);
  return ()=>{
    density.removeEventListener('change',moved);
    window.removeEventListener('resize',update);
  };
}
// Cover must fill both physical axes after cropping.
function wallpaperVariant(item:MacScene|undefined,quality:string){
  if(!item)return '.jpg';
  if(quality==='save'&&item.mobile)return '-mobile.jpg';
  if((quality==='hd'||quality==='save')&&item.lossless)return '-3072.webp';
  if(item.still4k&&!fitsQuality(quality,item.width??0))return '-4k.webp';
  if(item.originalStill)return '-original.webp';
  return item.lossless?'.webp':'.jpg';
}
function useSceneImage(p:Preferences,src:string,video:boolean,items:MacScene[]|undefined,editing:boolean,hold:boolean,quality:string){
  const {resolved}=useAppearance();
  const dark=resolved==='dark';
  const effectiveId=p.scene==='mac'?resolveMacId(p.macId,dark,items):'';
  const item=p.scene==='mac'?items?.find(item=>item.id===effectiveId)||canonicalMacItem(p.macId,items):undefined;
  const variant=wallpaperVariant(item,quality);
  const base=macImage(p.macId,dark,items);
  const candidate=base+variant;
  const [failed,setFailed]=useState('');
  const libraryImage=failed===candidate?base+'.jpg':candidate;
  // Let the video poster load alongside the stream, without waiting for a 4K still.
  const aerial=!hold&&p.scene==='mac'&&p.macVideo;
  const image=hold?'':p.scene==='mac'?libraryImage:
    p.scene==='custom'&&!video?src:p.scene==='cloud'?cloudImage:
    p.scene==='lake'||p.scene==='snow'?lake:'';
  const pendingCatalog=!hold&&p.scene==='mac'&&!items&&!p.macVideo&&!p.macId.startsWith('io-');
  const initial=hold?'':pendingCatalog||image===candidate&&variant!=='.jpg'?base+'-thumb.jpg':image;
  const [ready,setReady]=useState<{url:string;node?:HTMLImageElement}>({url:initial});
  const previous=useRef({prefs:p,src:hold?'':src,video:hold?false:video,image:initial,node:ready.node,empty:hold});
  useEffect(()=>{
    if(!image&&ready.node)setReady({url:''});
    if(hold||aerial||pendingCatalog||!image||image===ready.url)return;
    let stale=false;
    const img=new window.Image();
    img.fetchPriority='high';
    img.src=image;
    img.alt='';
    const finish=()=>{if(!stale)setReady({url:image,node:image.startsWith(macBase)?img:undefined});};
    // The mounted image reports failures through the regular error handler.
    void img.decode().then(finish,()=>{
      if(stale)return;
      if(image===candidate&&variant!=='.jpg')setFailed(image);
      else setReady({url:image});
    });
    return ()=>{stale=true;if(!img.complete)img.removeAttribute('src');};
  },[image,ready,candidate,variant,pendingCatalog,aerial,hold]);
  const waiting=!hold&&!aerial&&(pendingCatalog||!!image&&image!==ready.url);
  // Manual previews use thumbnails. Automatic changes keep the decoded image until the next one is ready.
  const preview=waiting&&p.scene==='mac'&&!p.macVideo&&editing&&previous.current.image!==image;
  const visible=preview?base+'-thumb.jpg':image;
  const node=image===ready.url?ready.node:undefined;
  useLayoutEffect(()=>{
    if(!hold&&(!waiting||preview))previous.current={prefs:p,src,video,image:visible,node,empty:false};
  },[hold,waiting,preview,p,src,video,visible,node]);
  if(hold)return {prefs:p,src:'',video:false,image:'',node:undefined,empty:true};
  return waiting&&!preview?previous.current:{prefs:p,src,video,image:visible,node,empty:false};
}
export function useWallpaper(view:WorkbenchView,openingSeed:number,canManage:boolean,search:ReturnType<typeof useSearchSettings>,group:string,
  pages:{rename?:(name:string|null)=>void;organize:()=>void;importButton:React.ReactNode;nasImport?:()=>void;names:string[];layout:Layout;bookmarkCount:(name:string)=>number;ordered:(names:string[],deleteFrom:ReadonlySet<string>)=>Layout;apply:(next:Layout)=>void;preview:(name:string)=>React.ReactNode;pagePreview?:(name:string)=>PagePreview},
  extras?:React.ReactNode){
  const [order,setOrder]=useState<string[]|null>(null);
  const [deleteFrom,setDeleteFrom]=useState(new Set<string>());
  const visiblePages=order??pages.names;
  const removed=pages.names.filter(name=>!visiblePages.includes(name));
  const key='deskflow-wallpaper:'+view.accountId;
  // Playback quality follows this browser and account, independently of synced wallpaper choices.
  const qualityKey=key+':video-quality';
  const [quality,setQuality]=useState<string>(()=>readQuality(qualityKey));
  const [qualityDraft,setQualityDraft]=useState<string>();
  const selectedQuality=qualityDraft??quality;
  const [saved,setSaved]=useState(()=>readPreferences(key,view.catalog?.preferences?.appearance));
  const [draft,setDraft]=useState<Preferences|null>(null);
  const [section,setSection]=useState<Section>(()=>{
    try{return sections.find(([name])=>(name!=='NAS 应用导入'||view.catalog?.integrations?.docker)&&name===sessionStorage.getItem(key+':section'))?.[0]??'壁纸设置';}
    catch{return '壁纸设置';}
  });
  const [index,showIndex]=useState(true);
  const [wallOpened,setWallOpened]=useState(false);
  const compact=useSyncExternalStore(observeDisplay,()=>matchMedia('(max-width:700px)').matches,()=>false);
  const [engineChanged,markEngine]=useState(false);
  const initial=useRef('');
  const [pending,setPending]=useState<File>();
  const dirty=!!draft&&(JSON.stringify(draft)!==initial.current||!!pending||quality!==selectedQuality||engineChanged||!!order&&order.some((name,i)=>pages.names[i]!==name)||!!removed.length);
  const [error,setError]=useState('');
  const [url,setUrl]=useState('');
  const [localVideo,setLocalVideo]=useState(false);
  const [full,preview]=useState(false);
  const gallery=useRef<SceneChoice[]>([]);
  const swipe=useRef<{x:number;y:number}|undefined>(undefined);
  function step(delta:number){
    const list=gallery.current;
    if(!list.length)return;
    const i=list.findIndex(item=>same(item,prefs));
    change(list[i<0?(delta>0?0:list.length-1):(i+delta+list.length)%list.length]);
  }
  const previewButton=useRef<HTMLButtonElement|null>(null);
  function showPreview(button:HTMLButtonElement){previewButton.current=button;preview(true);}
  function exitPreview(){
    preview(false);
    requestAnimationFrame(()=>previewButton.current?.focus({preventScroll:true}));
  }
  const randomizing=useRef(false);
  const cloud=view.catalog?.preferences?.wallpaper;
  const macItems=useMacWallpapers(canManage,view.accountId);
  const base=choice(saved);
  const library=[
    ...[...staticScenes,...dynamicScenes].map(({id})=>({...base,scene:id})),
    ...(canManage?[...reference,...(macItems??[]).filter(item=>!item.pairedDark&&!reference.some(ref=>ref.id===item.id))].flatMap(item=>{
      const still={...base,...macPatch(item)};
      return !item.video&&('motion' in item&&item.motion||'originalVideo' in item&&item.originalVideo)?[{...still,macVideo:true}]:[still];
    }):[]),
    ...Array.from(new Set([...colors,base.color]),color=>({...base,scene:'color',color})),
    {...base,scene:'gradient'},
    ...(cloud?[{...base,scene:'custom'}]:[]),
  ];
  const excluded=new Set(saved.dislikedWallpapers);
  const allChoices=library.filter(scene=>!excluded.has(wallpaperKey(scene,cloud)));
  const dynamicIds=new Set(dynamicScenes.map(d=>d.id));
  const staticIds=new Set(staticScenes.map(s=>s.id));
  const cyclePool=saved.cycleScope||'all';
  const scopedPool=cyclePool==='favorites'?saved.favorites.filter(s=>!excluded.has(wallpaperKey(s,cloud))):
    cyclePool==='dynamic'?allChoices.filter(s=>(s.scene==='mac'&&s.macVideo)||dynamicIds.has(s.scene)):
    cyclePool==='static'?allChoices.filter(s=>(s.scene==='mac'&&!s.macVideo)||staticIds.has(s.scene)||s.scene==='custom'):
    cyclePool==='color'?allChoices.filter(s=>s.scene==='color'||s.scene==='gradient'):
    allChoices;
  const choices=scopedPool.length?scopedPool:allChoices;
  const {live:cycled,pick,active,pending:cyclePending}=useCycle(saved,key,openingSeed,choices,!canManage||!!macItems,excluded,cloud);
  const live={...cycled};
  const selected=draft??live;
  const prefs=selected.scene==='mac'&&!canManage?{...selected,scene:defaults.scene}:selected;
  const scene=prefs.scene;
  useEffect(()=>{
    if(scene!=='custom'||(!pending&&cloud))return;
    let live=true,src='';
    void (pending?Promise.resolve(pending):wallpaperFile(key)).then(value=>{
      if(!live)return;
      if(!value){setError('请从本机选择图片或视频。');return;}
      src=URL.createObjectURL(value);setUrl(src);setLocalVideo(value.type.startsWith('video/'));
    }).catch(()=>{if(live)setError('无法读取本机壁纸，请重新选择。');});
    return ()=>{live=false;if(src)URL.revokeObjectURL(src);};
  },[key,scene,pending,cloud]);
  function close(){setQualityDraft(undefined);preview(false);setPending(undefined);setDraft(null);setError('');setUrl('');}
  async function save(fields:FormData){
    if(error)throw Error(error);
    if(scene==='custom'&&!cloud&&!pending)throw Error('请重新选择这张本机壁纸后保存，才能同步到其他设备。');
    let engine;
    try{engine=readEngineFields(fields,search.prefs);}catch(e){showIndex(false);setSection('搜索引擎');throw e;}
    const next=combine(remember(prefs),{...saved,pages:[]},group,false);
    next.pages=[];
    const layout=order&&(removed.length||order.some((name,i)=>pages.names[i]!==name))?pages.ordered(order,deleteFrom):undefined;
    await saveSettings(view,{appearance:next,search:engine,...(layout?{layout}:{})},scene==='custom'?pending:undefined);
    if(layout)pages.apply(layout);
    if(next.cycle!==saved.cycle||(next.cycleScope||'all')!==(saved.cycleScope||'all')){
      if(next.cycle!=='off'&&!same(prefs,live))pick(choice(prefs));
      else pick();
    }else if(active&&!same(prefs,live))pick(choice(prefs));
    if(qualityDraft!==undefined){
      setQuality(qualityDraft);
      try{localStorage.setItem(qualityKey,qualityDraft);}catch{/* Keep this session's setting. */}
    }
    search.apply(engine);setSaved(next);
  }
  async function random(dislike?:SceneChoice){
    if(randomizing.current)return;
    const current=dislike??prefs;
    const dislikedWallpapers=dislike?[...new Set([...saved.dislikedWallpapers,wallpaperKey(dislike,cloud)])]:saved.dislikedWallpapers;
    if(dislikedWallpapers.length>1000){showSiteToast({type:'error',text:'已达到壁纸排除上限。'});return;}
    const available=choices.filter(x=>!same(x,current));
    const selected=available[Math.floor(Math.random()*available.length)];
    if(!selected&&!dislike){showSiteToast({type:'info',text:'暂无其他可用壁纸'});return;}
    if(!dislike&&active){
      pick(selected);
      setError('');
      return;
    }
    const next=selected&&!active?combine(remember({...prefs,...selected}),{...saved,pages:[]},group,false):{...saved,pages:[]};
    next.dislikedWallpapers=dislikedWallpapers;
    randomizing.current=true;
    try{
      await saveSettings(view,{appearance:next});
      if(active)pick(selected);
      setSaved(next);setError('');
      if(dislike&&!selected)showSiteToast({text:'已排除当前壁纸，暂无其他可用壁纸。'});
    }
    catch{showSiteToast({type:'error',text:dislike?'未能保存壁纸偏好，请重试。':'随机壁纸未保存，请重试。'});}
    finally{randomizing.current=false;}
  }
  const open=(tab?:Section,remove?:string)=>{
    const menu=!tab&&compact;
    initial.current=JSON.stringify(prefs);markEngine(false);showIndex(menu);
    setWallOpened(!menu&&(tab??section)==='壁纸设置');
    setOrder(remove&&pages.names.length>1?pages.names.filter(n=>n!==remove):null);setDeleteFrom(new Set());setSection(tab??section);setDraft(prefs);setError('');};
  const change:Change=patch=>{if(patch.scene||patch.macId!==undefined||patch.macVideo!==undefined||patch.color!==undefined)setError('');setDraft({...prefs,...patch});};
  const remote=cloud&&!pending?settingsPath+'/'+cloud:'';
  const starred=prefs.favorites.some(s=>same(s,prefs));
  async function renamePage(previous:string,name:string){
    if(!saved.pages.some(p=>p.name===previous))return;
    const next={...saved,pages:saved.pages.map(p=>p.name===previous?{...p,name}:p)};
    await saveSettings(view,{appearance:next});setSaved(next);
  }
  const {resolved}=useAppearance();
  const pendingCycle=!draft&&cyclePending;
  const effectiveQuality=qualityOptions(macItems,!!prefs.macVideo).some(([id])=>id===selectedQuality)?selectedQuality:'auto';
  const shown=useSceneImage(prefs,remote||url,remote?/\.(mp4|webm)$/.test(remote):localVideo,macItems,!!draft,pendingCycle,effectiveQuality);
  const playing=!shown.empty&&shown.prefs.scene==='mac'&&shown.prefs.macVideo;
  const effectiveMacId=shown.prefs.scene==='mac'?resolveMacId(shown.prefs.macId,resolved==='dark',macItems):'';
  const activeMacItem=shown.prefs.scene==='mac'?macItems?.find(i=>i.id===effectiveMacId)||canonicalMacItem(shown.prefs.macId,macItems):undefined;
  const upgraded=playing&&!!activeMacItem?.uhd60;
  const sourceWidth=activeMacItem?.videoWidth??activeMacItem?.width??0;
  const original=playing&&activeMacItem?.originalVideo&&(!upgraded||fitsQuality(effectiveQuality,sourceWidth));
  const stream=!playing?'':!macItems?'pending':upgraded?effectiveQuality:original?'source':activeMacItem?.motion||effectiveMacId.startsWith('air-')?'legacy-'+effectiveQuality:'';
  return {prefs:shown.prefs,open,random,dislike:()=>random(shown.prefs),renamePage,
    background:<>
      <Wallpaper key={(shown.empty?'pending:':'')+shown.prefs.scene+(shown.prefs.scene==='mac'?(shown.prefs.macVideo?effectiveMacId+':video':shown.prefs.macId):shown.src)+stream+(original?':original':'')} {...shown} original={!!original} macId={effectiveMacId} stream={stream} fail={()=>setError('当前设备无法显示该背景，请换一张壁纸。')}/>
      {!draft&&error&&<p className="desk-warning" role="status">{error}</p>}
    </>,
    dialog:draft&&<WorkbenchEditor settings title="工作台设置" titleAction={dirty&&<small className="desk-unsaved" role="status">未保存</small>} done="设置已同步" save={save} close={full?exitPreview:close}>
      <div className="desk-picker" data-index={index} onKeyDown={e=>{
        if(full&&section==='壁纸设置'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?-1:1);}
      }} data-full={full} data-preview-desktop={full&&section==='基础设置'||undefined}>
        {(shown.empty||shown.prefs.scene!==prefs.scene||prefs.scene==='mac'&&shown.prefs.macId!==prefs.macId)&&!error&&<output className="desk-loading-wall">正在载入壁纸…</output>}
        {full&&section==='壁纸设置'&&gallery.current.length>1&&<div className="desk-wall-step"
          onTouchStart={e=>{const t=e.touches[0];swipe.current=e.touches.length===1?{x:t.clientX,y:t.clientY}:undefined;}}
          onTouchCancel={()=>{swipe.current=undefined;}}
          onTouchEnd={e=>{
            const t=e.changedTouches[0],start=swipe.current;swipe.current=undefined;
            if(start&&Math.abs(t.clientX-start.x)>Math.max(45,Math.abs(t.clientY-start.y)*1.4))step(t.clientX>start.x?-1:1);
          }}>
          <button type="button" aria-label="上一张壁纸" onClick={()=>step(-1)}><ChevronLeft/></button>
          <button type="button" aria-label="下一张壁纸" onClick={()=>step(1)}><ChevronRight/></button>
        </div>}
        {full&&<button className="desk-return" type="button" autoFocus onClick={exitPreview}>退出预览</button>}
        <nav className="desk-sections" aria-label="设置分类">{sections.map(([name,Icon,text])=>(name!=='NAS 应用导入'||pages.nasImport)&&
          <button key={name} type="button" aria-pressed={name===section} onClick={()=>{
            setSection(name);showIndex(false);
            if(name==='壁纸设置')setWallOpened(true);
            try{sessionStorage.setItem(key+':section',name);}catch{/* Keep the current visit. */}
          }}><Icon size={18} aria-hidden="true"/>{text}<ChevronRight size={16}/></button>)}
        </nav>
        {!full&&<button className="desk-settings-back" type="button" aria-label="返回设置" onClick={()=>showIndex(true)}><ChevronLeft size={18}/>{sections.find(([name])=>name===section)?.[2]}</button>}
        {section==='书签管理'&&<div className="desk-pane desk-fields">
          <strong>书签管理</strong>
          <div className="desk-settings-actions">{pages.importButton}
            <button type="button" disabled={dirty} onClick={()=>{close();pages.organize();}}>批量整理</button>
          </div>
          <p className="desk-desktop-only">从浏览器书签栏拖到桌面，或导入浏览器导出的 HTML 文件。</p>
          {dirty&&<small>请先保存设置，再批量整理。</small>}
        </div>}
        {section==='快捷操作'&&<div className="desk-pane desk-fields"><strong>快捷操作</strong>{extras}</div>}
        {section==='NAS 应用导入'&&<div className="desk-pane desk-fields">
          <strong>NAS 应用导入</strong>
          <p>选择运行中的 Docker 应用，重复地址会跳过。</p>
          <div className="desk-settings-actions">
            <button type="button" disabled={dirty||!pages.nasImport} onClick={()=>{close();pages.nasImport?.();}}><Server size={16} aria-hidden="true"/>扫描应用</button>
          </div>
          {dirty&&<p role="status">请先保存设置</p>}
        </div>}
        <div className="desk-pane desk-pane-wallpaper" hidden={section!=='壁纸设置'}>
          <div className="desk-scene-tools">
            <button type="button" onClick={e=>showPreview(e.currentTarget)}><Maximize2 size={15}/>全屏预览</button>
            <button type="button" aria-label={starred?'取消收藏壁纸':'收藏壁纸'} aria-pressed={starred} disabled={scene==='custom'&&!pending&&!cloud} onClick={()=>{
              if(!starred&&prefs.favorites.length>=80){setError('最多收藏 80 张壁纸。');return;}
              change({favorites:starred?prefs.favorites.filter(s=>!same(s,prefs)):[choice(prefs),...prefs.favorites]});
            }}><Heart size={15} fill={starred?'currentColor':'none'}/>{starred?'已收藏':'收藏'}</button>
            <ChoiceField compact label="壁纸自动轮换" value={prefs.cycle} onChange={cycle=>change({cycle})}
              options={[['off','不轮换'],['open','打开时随机'],['day','每日随机'],['hour','每小时随机']]}/>
            {prefs.cycle!=='off'&&<ChoiceField compact label="轮换范围" value={prefs.cycleScope&&!prefs.cycleScope.startsWith('group:')?prefs.cycleScope:'all'} onChange={cycleScope=>change({cycleScope})}
              options={[
                ['all','全部'],
                ['static','静态'],
                ['dynamic','动态'],
                ['color','颜色'],
                ['favorites','收藏'],
              ]}/>}
          </div>
          {prefs.cycle!=='off'&&prefs.cycleScope==='favorites'&&!prefs.favorites.length&&<small className="desk-cycle-note">
            还没有收藏，暂时轮换全部壁纸。
          </small>}
          {(wallOpened||!compact&&section==='壁纸设置')&&<WallpaperPicker list={gallery} quality={selectedQuality} setQuality={setQualityDraft} {...{prefs,change,canManage,pending}} items={macItems} selectFile={setPending} report={setError} src={remote||url} cloud={cloud}/>}
        </div>
        {section==='分页排序'&&<div className="desk-pane desk-page-order arc-ui" data-order-scroll>
          <div className="desk-order-help"><span className="desk-order-instruction">拖动或用方向键排序</span><span className="desk-order-touch-hint">长按手柄拖动</span>{pages.rename&&<button type="button" disabled={dirty} onClick={()=>{close();pages.rename?.(null);}}>新增分页</button>}<span>{visiblePages.length} 页</span></div>
          {removed.length>0&&<div className="desk-delete-note">
            <div className="desk-delete-summary">
              <span role="status"><strong>删除「{removed.join('」「')}」</strong><span>保留内容移至「{visiblePages[0]}」</span></span>
              <button type="button" onClick={()=>{setOrder(null);setDeleteFrom(new Set());}}>撤销</button>
            </div>
            {removed.map(name=>{
              const count=pages.bookmarkCount(name);
              return count>0&&<label key={name} className="desk-check desk-delete-bookmarks">
                <input type="checkbox" aria-label={'同时删除书签 · '+name+' · '+count+' 个'} checked={deleteFrom.has(name)} onChange={e=>{
                  const checked=e.target.checked;
                  setDeleteFrom(current=>{
                    const next=new Set(current);
                    if(checked)next.add(name);else next.delete(name);
                    return next;
                  });
                }}/>同时删除书签{removed.length>1&&<span className="desk-delete-page-name">{name}</span>}
                <span className="desk-delete-count">{count} 个</span>
              </label>;
            })}
          </div>}
          {dirty&&pages.rename&&<small>保存后可新增或重命名分页</small>}
          <PageOrderGrid rename={pages.rename&&!dirty?name=>{close();pages.rename?.(name);}:undefined} pages={visiblePages} current={group}
            backdrop={scene==='gradient'?gradient(prefs):scene==='color'?prefs.color:scene==='mac'?`center/cover url(${macImage(prefs.macId,resolved==='dark',macItems)}-thumb.jpg)`:scene==='custom'&&(remote||url)?`center/cover url(${remote||url})`:undefined}
            getPreview={name=>pages.pagePreview?.(name)}
            onReorder={next=>setOrder(next)}
            onRemove={name=>setOrder(visiblePages.filter(n=>n!==name))}/>
        </div>}
        <div className="desk-pane desk-fields desk-basics" hidden={section!=='基础设置'}>
          <div className="desk-section-head">
            <strong>桌面布局</strong>
            <button type="button" className="desk-section-reset" onClick={e=>showPreview(e.currentTarget)}>
              <Maximize2 size={14}/>预览桌面
            </button>
          </div>
          <label className="desk-check"><input type="checkbox" checked={prefs.align==='center'} onChange={e=>change({align:e.target.checked?'center':'start'})}/>卡片不足一行时居中</label>
          <label className="desk-check desk-desktop-only"><input type="checkbox" checked={!!prefs.immersiveHeader} onChange={e=>change({immersiveHeader:e.target.checked})}/><span>沉浸顶栏<em>指针移到顶部时显示导航</em></span></label>
          <strong>标题与时钟</strong>
          <label className="desk-check"><input type="checkbox" checked={prefs.autoContrast} onChange={e=>change({autoContrast:e.target.checked})}/>自动文字对比度</label>
          <label className="desk-check"><input type="checkbox" checked={prefs.seconds} onChange={e=>change({seconds:e.target.checked})}/>显示秒数</label>
          <ColorChoice label="标题颜色" value={prefs.clockColor} onChange={hex=>change({autoContrast:false,clockColor:hex})}/>
          <div className="desk-section-head">
            <strong>卡片与图标</strong>
            <button type="button" className="desk-section-reset" title="重置卡片与图标" onClick={()=>change({
              transparency:defaults.transparency,iconSize:defaults.iconSize,radius:defaults.radius,
              gap:defaults.gap,columns:defaults.columns,textColor:defaults.textColor,
              showDescription:defaults.showDescription,hideBookmarkUrl:defaults.hideBookmarkUrl,hover:defaults.hover,
            })}><RotateCcw size={13}/>重置</button>
          </div>
          <Sliders {...{prefs,change}} options={cardOptions}/>
          <ColorChoice label="文字颜色" value={prefs.textColor} onChange={hex=>change({autoContrast:false,textColor:hex})}/>
          <label className="desk-check"><input type="checkbox" checked={prefs.showDescription} onChange={e=>change({showDescription:e.target.checked})}/>显示卡片描述</label>
          {prefs.showDescription&&<label className="desk-check"><input type="checkbox" checked={!!prefs.hideBookmarkUrl} onChange={e=>change({hideBookmarkUrl:e.target.checked})}/>书签无描述时隐藏网址</label>}
          <label className="desk-check desk-desktop-only"><input type="checkbox" checked={prefs.hover} onChange={e=>change({hover:e.target.checked})}/>悬停时浮起卡片</label>
        </div>
        <div className="desk-pane desk-fields desk-engine-fields" onChange={()=>markEngine(true)} onClick={e=>{if((e.target as Element).closest('[role=option]'))markEngine(true);}} hidden={section!=='搜索引擎'}><EngineFields prefs={search.prefs}/></div>
      </div>
      {error&&<p role="alert">{error}</p>}
    </WorkbenchEditor>,
  };
}
function PageOrderGrid({pages,current,backdrop,getPreview,onReorder,onRemove,rename}:{
  rename?:(name:string)=>void;
  pages:string[];
  current:string;
  backdrop?:string;
  getPreview:(name:string)=>PagePreview|undefined;
  onReorder:(next:string[])=>void;
  onRemove:(name:string)=>void;
}){
  const gridRef=useRef<HTMLDivElement>(null);
  useReflow(gridRef,pages,'order',true);
  const pagesRef=useRef(pages);
  pagesRef.current=pages;
  const [dragging,setDragging]=useState<{name:string;x:number;y:number;w:number;h:number;ox:number;oy:number}|null>(null);

  const moveByName=(from:string,to:string)=>{
    const list=[...pagesRef.current];
    const fi=list.indexOf(from),ti=list.indexOf(to);
    if(fi<0||ti<0||fi===ti)return;
    list.splice(fi,1);
    list.splice(ti,0,from);
    pagesRef.current=list;
    onReorder(list);
  };

  function beginDrag(name:string,event:React.PointerEvent<HTMLDivElement>){
    const touch=event.pointerType==='touch';
    if(pages.length<2||event.button!==0||!event.isPrimary||touch&&!(event.target as Element).closest('.desk-order-grip'))return;
    if((event.target as HTMLElement).closest('button'))return;
    const card=event.currentTarget;
    const rect=card.getBoundingClientRect();
    const startX=event.clientX,startY=event.clientY;
    const ox=startX-rect.left,oy=startY-rect.top;
    let active=false;
    const hold=touch?window.setTimeout(()=>{
      active=true;setDragging({name,x:rect.left,y:rect.top,w:rect.width,h:rect.height,ox,oy});
    },310):undefined;
    const area=card.closest<HTMLElement>('[data-order-scroll]');
    let frame=0,pointerY=startY,pointerX=startX;
    function scroll(){
      if(!area||!active)return;
      const bounds=area.getBoundingClientRect();
      const before=area.scrollTop;
      area.scrollTop+=pointerY<bounds.top+40?-7:pointerY>bounds.bottom-40?7:0;
      if(before!==area.scrollTop)target();
      frame=requestAnimationFrame(scroll);
    }
    const onMove=(e:PointerEvent)=>{
      if(e.pointerId!==event.pointerId)return;
      if(!active){
        if(touch)return;
        if(Math.hypot(e.clientX-startX,e.clientY-startY)<5)return;
        active=true;
      }
      pointerY=e.clientY;pointerX=e.clientX;if(!frame)scroll();
      e.preventDefault();
      setDragging({name,x:e.clientX-ox,y:e.clientY-oy,w:rect.width,h:rect.height,ox,oy});
      target();
    };
    function target(){
      const container=gridRef.current;
      if(!container)return;
      const cards=Array.from(container.querySelectorAll<HTMLElement>('[data-page-name]'));
      for(const el of cards){
        const targetName=el.dataset.pageName;
        if(!targetName||targetName===name)continue;
        const box=container.getBoundingClientRect();
        const left=box.left+el.offsetLeft,top=box.top+el.offsetTop;
        if(pointerX>=left&&pointerX<=left+el.offsetWidth&&pointerY>=top&&pointerY<=top+el.offsetHeight){
          moveByName(name,targetName);
          break;
        }
      }
    };
    const original=pagesRef.current;
    const onEscape=(e:KeyboardEvent)=>{
      if((active||touch)&&e.key==='Escape'){e.preventDefault();e.stopPropagation();onUp(e);}
    };
    const onUp=(event:Event)=>{
      clearTimeout(hold);cancelAnimationFrame(frame);
      if(active&&event.type!=='pointerup')onReorder(original);
      window.removeEventListener('keydown',onEscape,true);
      window.removeEventListener('blur',onUp);
      window.removeEventListener('pointermove',onMove);
      window.removeEventListener('pointerup',onUp);
      window.removeEventListener('pointercancel',onUp);
      setDragging(null);
    };
    window.addEventListener('keydown',onEscape,true);
    window.addEventListener('blur',onUp);
    window.addEventListener('pointermove',onMove,{passive:false});
    window.addEventListener('pointerup',onUp);
    window.addEventListener('pointercancel',onUp);
  }

  return <>
    <div ref={gridRef} className="desk-order-grid" role="list" aria-label="分页排序">
      {pages.map((name,i)=>{
        const pv=getPreview(name);
        const isCurrent=name===current;
        const isGhost=dragging?.name===name;
        return <div key={name} data-motion-key={name} data-page-name={name} role="listitem" tabIndex={0} className="desk-order-card"
          data-current={isCurrent||undefined}
          data-ghost={isGhost||undefined}
          onPointerDown={e=>beginDrag(name,e)}
          onKeyDown={e=>{
            if(e.target!==e.currentTarget)return;
            if((e.key==='ArrowLeft'||e.key==='ArrowUp')&&i>0){e.preventDefault();moveByName(name,pages[i-1]);}
            else if((e.key==='ArrowRight'||e.key==='ArrowDown')&&i<pages.length-1){e.preventDefault();moveByName(name,pages[i+1]);}
          }}>
          <div className="desk-order-stage-wrap">
            <PagePreviewStage preview={pv} backdrop={backdrop}/>
            <button type="button" className="desk-remove-page" aria-label={'删除分页 '+name}
              title={pages.length===1?'至少保留一页':'删除分页'} disabled={pages.length===1}
              onClick={e=>{e.stopPropagation();onRemove(name);}}><Trash2 size={13}/></button>
          </div>
          <div className="desk-order-card-foot">
            <span className="desk-order-index">{i+1}</span>
            <GripVertical size={13} className="desk-order-grip" aria-hidden="true"/>
            <strong aria-current={isCurrent?'page':undefined}>{rename?<button type="button" aria-label={'重命名分页 '+name} onClick={()=>rename(name)}>{name}</button>:name}</strong>
            {isCurrent&&<span className="desk-order-current-dot" title="当前页" aria-label="当前页"/>}
            {pv&&<span className="desk-order-card-count">{pv.count?pv.count+' 项':'空白页'}</span>}
            {pages.length>1&&<span className="desk-order-moves">
              <button type="button" aria-label={'上移分页 '+name} disabled={i===0}
                onClick={e=>{e.stopPropagation();if(i>0)moveByName(name,pages[i-1]);}}><ChevronUp size={15}/></button>
              <button type="button" aria-label={'下移分页 '+name} disabled={i===pages.length-1}
                onClick={e=>{e.stopPropagation();if(i<pages.length-1)moveByName(name,pages[i+1]);}}><ChevronDown size={15}/></button>
            </span>}
          </div>
        </div>;
      })}
    </div>
    {dragging&&<div className="desk-order-card desk-order-floating" aria-hidden="true"
      style={{left:dragging.x,top:dragging.y,width:dragging.w}}>
      <div className="desk-order-stage-wrap">
        <PagePreviewStage preview={getPreview(dragging.name)} backdrop={backdrop}/>
      </div>
      <div className="desk-order-card-foot">
        <span className="desk-order-index">{pages.indexOf(dragging.name)+1}</span>
        <GripVertical size={13} className="desk-order-grip" aria-hidden="true"/>
        <strong>{dragging.name}</strong>
        {getPreview(dragging.name)&&<span className="desk-order-card-count">{getPreview(dragging.name)!.count} 项</span>}
      </div>
    </div>}
  </>;
}

function Wallpaper({prefs,original,macId,src,video,image,node,fail,stream,empty}:{empty?:boolean;original:boolean;macId?:string;stream:string;node?:HTMLImageElement;prefs:Preferences;image:string;src:string;video:boolean;fail:()=>void}) {
  const ref=useRef<HTMLDivElement>(null), failure=useRef(fail);
  failure.current=fail;
  const id=prefs.scene;
  const mac=macBase+(macId||prefs.macId);
  // Keep the stream across rotation. Only a new selection or quality choice remounts it.
  const [sources]=useState(()=>{
    if(empty||!stream||stream==='pending')return [];
    if(stream.startsWith('legacy-'))return stream==='legacy-save'||stream==='legacy-hd'?
      [mac+'-mobile.mp4',mac+'.mp4']:[mac+'.mp4',mac+'-mobile.mp4'];
    const fallback=stream==='source'?[mac+'.mp4']:aerialStreams(stream,smallTouchScreen()).map(tag=>mac+'-'+tag+'.mp4');
    return original?[mac+'-original.mp4',...fallback]:fallback;
  });
  const [attempt,setAttempt]=useState(0);
  function videoError(){
    if(stream)setAttempt(attempt+1);
    else failure.current();
  }
  const hasPortrait=!empty&&(!stream||smallTouchScreen()&&stream==='hd')&&id==='mac'&&prefs.macVideo&&prefs.macPortrait;
  const [portrait,setPortrait]=useState(()=>hasPortrait&&matchMedia('(orientation:portrait)').matches);
  const clip=portrait?(attempt===0?mac+'-portrait.mp4':sources[attempt-1]):sources[attempt];
  useEffect(()=>{
    if(!clip||!stream)return;
    const video=ref.current?.querySelector('video');
    if(!video)return;
    let timer:number|undefined;
    const clear=()=>window.clearTimeout(timer);
    const watch=()=>{
      clear();
      if(!document.hidden&&!video.paused&&video.readyState<3)
        timer=window.setTimeout(()=>{if(!document.hidden&&!video.paused&&video.readyState<3)setAttempt(attempt+1);},12000);
    };
    video.addEventListener('waiting',watch);
    video.addEventListener('playing',clear);
    document.addEventListener('visibilitychange',watch);
    watch();
    return ()=>{clear();video.removeEventListener('waiting',watch);video.removeEventListener('playing',clear);document.removeEventListener('visibilitychange',watch);};
  },[clip,stream,attempt]);
  useEffect(()=>{
    if(!hasPortrait)return;
    const media=matchMedia('(orientation:portrait)');
    const update=()=>{setPortrait(media.matches);setAttempt(0);};
    update();
    media.addEventListener('change',update);
    return ()=>media.removeEventListener('change',update);
  },[hasPortrait]);
  // Keep just the outgoing surface for the dissolve, never a second media player.
  useLayoutEffect(()=>{
    const host=ref.current;
    if(!host||empty)return;
    return ()=>{
      if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden)return;
      const scene=host.closest<HTMLElement>('.desk-scene');
      if(!scene||!scene.closest('.workbench-directory')?.isConnected)return;
      const frame=scene.cloneNode(false) as HTMLElement;
      frame.className='desk-outgoing';
      const inner=host.parentElement!.cloneNode(false) as HTMLElement;
      const renderer=host.cloneNode(false) as HTMLElement;
      inner.append(renderer);frame.append(inner);
      const src=host.querySelector('video, img, canvas') as HTMLVideoElement|HTMLImageElement|HTMLCanvasElement|null;
      if(src){
        const w=src instanceof HTMLVideoElement?src.videoWidth:src instanceof HTMLImageElement?src.naturalWidth:src.width;
        const h=src instanceof HTMLVideoElement?src.videoHeight:src instanceof HTMLImageElement?src.naturalHeight:src.height;
        if(!w||!h)return;
        const copy=document.createElement('canvas'),factor=Math.min(1,1920/Math.max(w,h));
        copy.width=w*factor;copy.height=h*factor;copy.style.cssText='width:100%;height:100%;object-fit:cover';
        try{copy.getContext('2d')!.drawImage(src,0,0,copy.width,copy.height);}catch{return;}
        renderer.append(copy);
      }
      scene.parentElement?.querySelector('.desk-outgoing')?.remove();
      scene.after(frame);
      const clear=()=>frame.remove();
      frame.animate([{opacity:1},{opacity:0}],{duration:370,easing:'ease-in-out'}).finished.then(clear,clear);
    };
  },[empty]);
  // WebKit may download a private no-store image again if mounted as a second img.
  useLayoutEffect(()=>{
    if(empty||!node||id!=='mac'||prefs.macVideo)return;
    ref.current!.append(node);
    return ()=>node.remove();
  },[empty,node,id,prefs.macVideo]);
  useEffect(()=>{
    if(empty)return;
    return startScene(ref.current!,id,()=>stream?setAttempt(attempt+1):failure.current());
  },[empty,id,src,portrait,stream,attempt]);
  if(empty)return <div className="desk-scene" aria-hidden="true"/>;
  return <div className="desk-scene" aria-hidden="true" style={{'--desk-color':id==='gradient'?gradient(prefs):prefs.color,
    '--desk-blur':prefs.blur+'px','--desk-bright':prefs.brightness+'%'} as CSSProperties}>
    <div className={'xh-canvas-scene xh-canvas-scene--'+id}>
      <div ref={ref} className="xh-canvas-scene-renderer">
        {id.startsWith('art-')&&<img alt="" src={artPoster(id)} onError={fail}/>}
        {(id==='aurora'||id==='side-rays')&&<div className="xh-canvas-aurora-layer"/>}
        {id==='mac'&&(prefs.macVideo?
          stream&&!clip?<img alt="" src={image} onError={fail}/>:
          <video key={attempt} muted playsInline loop preload="none" poster={image} onError={videoError}
            src={clip??mac+'.mp4'}/>:!node&&<img alt="" fetchPriority="high" src={image} onError={image.endsWith('-thumb.jpg')?undefined:fail}/>)}
        {id==='custom'&&src&&(video?<video muted playsInline loop src={src} onError={fail}/>:<img alt="" src={src} onError={fail}/>)}
      </div>
    </div>
  </div>;
}

const cardOptions=[['transparency','卡片透明度',35,95,'%'],['iconSize','图标大小',32,56,'px'],['radius','图标圆角',0,50,'%'],
  ['gap','卡片间距',6,28,'px'],['columns','最大列数',0,10,'']] as const;
const imageOptions=[['blur','模糊度',0,24,'px'],['brightness','亮度',30,120,'%']] as const;
function Sliders({prefs,change,options}:{prefs:Preferences;change:Change;options:typeof cardOptions|typeof imageOptions}){
  return options.map(([key,label,min,max,unit])=>
    <div className="desk-option" key={key}>{label}
      <RangeInput min={min} max={max} value={prefs[key]} aria-label={label} onChange={e=>change({[key]:e.target.valueAsNumber})}/>
      <output>{key==='columns'&&!prefs[key]?'自动':prefs[key]+unit}</output>
      <button type="button" aria-label={'重置'+label} disabled={prefs[key]===defaults[key]} onClick={()=>change({[key]:defaults[key]})}><RotateCcw size={14}/></button>
    </div>);
}

function Thumbnail({src}:{src:string}){
  const [failed,setFailed]=useState('');
  if(failed===src)return <span className="desk-preview-failed" aria-hidden="true">暂无预览</span>;
  return <span className="desk-thumbnail"><img alt="" loading="lazy" decoding="async" src={src} onError={()=>setFailed(src)}/></span>;
}
function MotionPreview({id,clip}:{id:string;clip?:string}){
  const host=useRef<HTMLSpanElement>(null);
  const [on,play]=useState(false);
  useEffect(()=>{
    const button=host.current!.closest('button')!;
    let timer:number;
    const stop=()=>{clearTimeout(timer);play(false);};
    const start=()=>{
      if(!matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches)return;
      timer=window.setTimeout(()=>play(true),280);
    };
    button.addEventListener('pointerenter',start);
    button.addEventListener('pointerleave',stop);
    button.addEventListener('click',stop);
    return ()=>{clearTimeout(timer);button.removeEventListener('pointerenter',start);button.removeEventListener('pointerleave',stop);button.removeEventListener('click',stop);};
  },[]);
  useEffect(()=>{
    if(on)return startScene(host.current!,id,()=>play(false));
  },[on,id,clip]);
  return <span ref={host} className={'desk-live xh-canvas-scene--'+id} data-on={on||undefined} aria-hidden="true">
    {on&&clip&&<video muted playsInline loop src={clip} onError={()=>play(false)}/>}
    {on&&(id==='aurora'||id==='side-rays')&&<span className="xh-canvas-aurora-layer"/>}
  </span>;
}

function ScenePreview({id}:{id:string}){
  return id.startsWith('art-')?<Thumbnail src={artPoster(id)}/>:<span className={'xh-canvas-scene-preview--'+id}/>;
}

function WallpaperPicker({list,pending,prefs,change,selectFile,report,canManage,src,cloud,items,quality,setQuality}:{list:{current:SceneChoice[]};quality:string;setQuality:(value:string)=>void;canManage:boolean;items?:MacScene[];
  prefs:Preferences;change:Change;
  pending?:File;selectFile:(file?:File)=>void;report:(text:string)=>void;src:string;cloud?:string}){
  const [tab,setTab]=useState(()=>['color','gradient'].includes(prefs.scene)?'颜色':prefs.scene==='custom'?'自定义':
    (prefs.scene==='mac'?prefs.macVideo:dynamicScenes.some(s=>s.id===prefs.scene))?'动态':'静态');
  const [query,search]=useState('');
  const [wallFilter,setWallFilter]=useState<'visible'|'hidden'>('visible');
  const {resolved}=useAppearance();
  const dark=resolved==='dark';
  const thumb=(id:string)=>macImage(id,dark,items)+'-thumb.jpg';
  const disliked=new Set(prefs.dislikedWallpapers);
  const isDisliked=(candidate:SceneChoice)=>disliked.has(wallpaperKey(candidate,cloud));
  const isFav=(candidate:SceneChoice)=>prefs.favorites.some(s=>same(s,candidate));
  const toggleFav=(candidate:SceneChoice,e:React.MouseEvent)=>{
    e.stopPropagation();
    const already=isFav(candidate);
    if(!already&&prefs.favorites.length>=80){report('最多收藏 80 张壁纸。');return;}
    change({favorites:already?prefs.favorites.filter(s=>!same(s,candidate)):[candidate,...prefs.favorites]});
  };
  const hideWallpaper=(candidate:SceneChoice,e:React.MouseEvent)=>{
    e.stopPropagation();
    const k=wallpaperKey(candidate,cloud);
    if(prefs.dislikedWallpapers.length>=1000){report('已达到壁纸排除上限。');return;}
    change({
      dislikedWallpapers:[...new Set([...prefs.dislikedWallpapers,k])],
      favorites:prefs.favorites.filter(s=>!same(s,candidate)),
    });
  };
  const unhideWallpaper=(candidate:SceneChoice,e?:React.MouseEvent)=>{
    e?.stopPropagation();
    const k=wallpaperKey(candidate,cloud);
    change({dislikedWallpapers:prefs.dislikedWallpapers.filter(x=>x!==k)});
  };
  const pictures:MacScene[]=canManage?[...reference,...(items??[]).filter(item=>!item.video&&!item.pairedDark&&!reference.some(ref=>ref.id===item.id))]:[];
  const clips=items?.filter(item=>(item.video||item.motion||item.originalVideo)&&!item.pairedDark).map(item=>({...item,video:true}))??[];
  const baseChoice=choice(prefs);
  const keyword=query.trim().toLowerCase();
  const matches=(item:{label:string})=>item.label.toLowerCase().includes(keyword);
  const library=tab==='动态'?clips:pictures;
  const options=qualityOptions(items,tab==='动态');
  const presets=tab==='动态'?dynamicScenes:staticScenes;
  const rawGallery=library.filter(matches);
  const rawBuiltIn=presets.filter(matches);
  const visibleGallery=rawGallery.filter(item=>!isDisliked({...baseChoice,...macPatch(item)}));
  const hiddenGallery=rawGallery.filter(item=>isDisliked({...baseChoice,...macPatch(item)}));
  const visibleBuiltIn=rawBuiltIn.filter(item=>!isDisliked({...baseChoice,scene:item.id}));
  const hiddenBuiltIn=rawBuiltIn.filter(item=>isDisliked({...baseChoice,scene:item.id}));
  const gallery=wallFilter==='hidden'?hiddenGallery:visibleGallery;
  const builtIn=wallFilter==='hidden'?hiddenBuiltIn:visibleBuiltIn;
  const [limit,setLimit]=useState(18);
  const more=useRef<HTMLDivElement>(null);
  useEffect(()=>setLimit(18),[tab,keyword,wallFilter]);
  useEffect(()=>{
    const end=more.current;
    if(!end)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)setLimit(n=>n+18);
    },{root:end.closest('.desk-pane'),rootMargin:'360px 0px'});
    observer.observe(end);
    return ()=>observer.disconnect();
  },[tab,limit,gallery.length]);
  const visibleCount=visibleBuiltIn.length+visibleGallery.length;
  const hiddenCount=hiddenBuiltIn.length+hiddenGallery.length;
  const recentVisible=prefs.recent.filter(item=>!isDisliked(item));
  useLayoutEffect(()=>{
    list.current=tab==='收藏'?prefs.favorites:tab==='最近'?recentVisible:
      tab==='颜色'?colors.map(color=>({...baseChoice,scene:'color',color})):
      tab==='自定义'||wallFilter==='hidden'?[]:[
        ...builtIn.map(({id})=>({...baseChoice,scene:id})),
        ...gallery.map(item=>({...baseChoice,...macPatch(item)})),
      ];
  });
  const scene=prefs.scene;
  const background=scene==='gradient'?gradient(prefs):scene==='color'?prefs.color:scene==='mac'?'center/cover url('+thumb(prefs.macId)+')':
    scene==='custom'&&src?'center/cover url('+src+')':undefined;
  return <>
    <div className="desk-sample">
      <div className={'xh-canvas-scene-preview--'+scene} style={{background,filter:'brightness('+prefs.brightness+'%) blur('+prefs.blur/5+'px)'}}>{scene.startsWith('art-')&&<ScenePreview id={scene}/>}</div>
      <div role="group" aria-label="画面调整"><Sliders {...{prefs,change}} options={imageOptions}/></div>
    </div>
    <div className="desk-wall-library">
    <div className="desk-wall-sticky">
      <div className="desk-libraries" role="group" aria-label="壁纸类型">
        {libraries.map(([name,Icon])=><button type="button" key={name} aria-pressed={name===tab}
          onClick={event=>{
             const library=event.currentTarget.closest('.desk-wall-library')!,pane=library.parentElement!;
             const offset=library.getBoundingClientRect().top-pane.getBoundingClientRect().top;
             if(name!==tab&&offset<0)pane.scrollTop+=offset;
             setTab(name);setWallFilter('visible');search('');
           }}><Icon size={16} aria-hidden="true"/>{name}</button>)}
      </div>
    </div>
    {(tab==='静态'||tab==='动态')&&<div className="desk-wall-bar">
      <ChoiceField compact label="画质" value={quality} options={options} onChange={setQuality}/>
      {(query||library.length+presets.length>8)&&<SearchField label="搜索壁纸" placeholder="搜索壁纸" value={query}
        onValueChange={search} autoComplete="off" onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return;
          if(e.key==='Enter')e.preventDefault();
          if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();search('');}
        }}/>}
      <div className="desk-wall-filter" role="group" aria-label="壁纸筛选">
        <button type="button" aria-pressed={wallFilter==='visible'} onClick={()=>setWallFilter('visible')}>全部 <span>{visibleCount}</span></button>
        <button type="button" aria-pressed={wallFilter==='hidden'} onClick={()=>setWallFilter('hidden')}>隐藏 <span>{hiddenCount}</span></button>
      </div>
    </div>}
    <div className="desk-gallery" key={tab}>
    {tab==='收藏'||tab==='最近'?<div className="desk-options">
      {(tab==='收藏'?prefs.favorites:recentVisible).map((s,i)=>{
        const fav=isFav(s),selected=same(s,prefs),res=sceneResolution(s,items);
        return <div key={i} className="desk-wall-card">
          <button type="button" className="desk-wall-select" aria-pressed={selected} onClick={()=>change(s)}>
            {s.scene==='mac'?<Thumbnail src={thumb(s.macId)}/>:
             ['color','gradient','custom'].includes(s.scene)?<span className="desk-wall-swatch" style={{background:s.scene==='gradient'?gradient({...prefs,...s}):s.color}}/>:
             <ScenePreview id={s.scene}/>}
            {res&&<small aria-hidden="true" className="desk-resolution">{res}</small>}
            <span className="desk-wall-name">{label(s,items)}</span><Check size={16}/>
          </button>
          <div className="desk-wall-actions">
            <button type="button" className="desk-wall-act desk-wall-act-fav" data-active={fav||undefined}
              aria-label={fav?'取消收藏':'收藏'} title={fav?'取消收藏':'收藏'} onClick={e=>toggleFav(s,e)}>
              <Heart size={12} fill={fav?'currentColor':'none'}/>
            </button>
            {tab!=='收藏'&&!selected&&<button type="button" className="desk-wall-act desk-wall-act-hide"
              aria-label="不喜欢并隐藏" title="不喜欢并隐藏" onClick={e=>hideWallpaper(s,e)}>
              <EyeOff size={12}/>
            </button>}
          </div>
        </div>;
      })}
      {!(tab==='收藏'?prefs.favorites:recentVisible).length&&<p>{tab==='收藏'?'暂无收藏':'还没有保存过壁纸。'}</p>}
    </div>:tab==='颜色'?<>
      <strong>纯色</strong>
      <div className="desk-colors">
        <button type="button" aria-label="随机颜色" title="随机颜色" onClick={()=>{
          const options=colors.filter(hex=>hex!==prefs.color);
          change({scene:'color',color:options[Math.floor(Math.random()*options.length)]});
        }}><Shuffle size={16}/></button>
        <ColorChoice mini label="自选颜色" value={prefs.color} onChange={hex=>change({scene:'color',color:hex})}/>
        {colors.map(color=><button type="button" aria-label={colorNames[color]||color} title={colorNames[color]||color} aria-pressed={scene==='color'&&prefs.color===color}
          key={color} style={{background:color}} onClick={()=>change({scene:'color',color})}><Check size={15}/></button>)}
      </div>
      <strong>渐变色</strong>
      <button type="button" className="desk-gradient" style={{background:gradient(prefs)}} aria-label="应用渐变色"
        aria-pressed={scene==='gradient'} onClick={()=>change({scene:'gradient'})}><span aria-hidden="true" className="desk-angle"><b style={{transform:'rotate('+prefs.angle+'deg)'}}>↑</b>{prefs.angle}°</span><Check size={18}/></button>
      <div className="desk-stops">
        <ColorChoice mini label="起始颜色" value={prefs.color} onChange={hex=>change({scene:'gradient',color:hex})}/>
        <RangeInput min={0} max={360} aria-label="渐变角度" value={prefs.angle} onChange={e=>change({scene:'gradient',angle:e.target.valueAsNumber})}/>
        <output>{prefs.angle}°</output>
        <ColorChoice mini label="结束颜色" value={prefs.endColor} onChange={hex=>change({scene:'gradient',endColor:hex})}/>
      </div>
    </>:tab==='自定义'?<>
      <div className="arc-ui desk-upload">
        <FileDropzone multiple={false} label={pending?'重新选择壁纸':'上传图片或视频'} dropLabel="松开预览壁纸"
          description="点击选择或拖放一个文件到这里" note="JPG、PNG、WebP、MP4 或 WebM · 最大 80 MB"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" onSelectFiles={files=>{
          if(!files.length)return;
          if(files.length!==1){report('一次只能选择一个壁纸文件。');return;}
          const file=files[0];
          if(!/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(file.type)||!file.size||file.size>80*1024*1024){
            report('请选择 80 MB 以内的 JPG、PNG、WebP、MP4 或 WebM 文件。');return;
          }
          selectFile(file);change({scene:'custom'});
        }}/>
      </div>
      {pending&&<div className="desk-file-info" role="status"><span>{pending.name}</span>{formatFileSize(pending.size)}</div>}
      {pending&&cloud&&<p>保存后将替换原自定义壁纸。</p>}
      {cloud&&<button className="desk-restore" type="button" onClick={()=>{selectFile();change({scene:'custom'});}}>使用已保存的壁纸</button>}
    </>:<>
      <div className="desk-options">
        {builtIn.map(({label,id})=>{
          const cand={...baseChoice,scene:id};
          const fav=isFav(cand),selected=scene===id,dim=tab==='静态'?builtInResolution[id]:undefined;
          return <div key={id} className="desk-wall-card" data-hidden={wallFilter==='hidden'||undefined}>
            <button type="button" className="desk-wall-select" aria-pressed={selected} onClick={()=>{
              if(wallFilter==='hidden')change({scene:id,dislikedWallpapers:prefs.dislikedWallpapers.filter(x=>x!==wallpaperKey(cand,cloud))});
              else change({scene:id});
            }}>
              <ScenePreview id={id}/>
              {tab==='动态'&&<MotionPreview id={id}/>}
              {dim&&<small aria-hidden="true" className="desk-resolution">{dim[0]} × {dim[1]}</small>}
              <span className="desk-wall-name">{tab==='动态'&&<Play aria-hidden size={12} fill="currentColor"/>}{label}</span><Check size={16}/>
            </button>
            <div className="desk-wall-actions">
              {wallFilter==='hidden'?<button type="button" className="desk-wall-act desk-wall-act-show"
                aria-label="恢复显示" title="恢复显示" onClick={e=>unhideWallpaper(cand,e)}>
                <Eye size={12}/>
              </button>:<>
                <button type="button" className="desk-wall-act desk-wall-act-fav" data-active={fav||undefined}
                  aria-label={fav?'取消收藏':'收藏'} title={fav?'取消收藏':'收藏'} onClick={e=>toggleFav(cand,e)}>
                  <Heart size={12} fill={fav?'currentColor':'none'}/>
                </button>
                {!selected&&<button type="button" className="desk-wall-act desk-wall-act-hide"
                  aria-label="不喜欢并隐藏" title="不喜欢并隐藏" onClick={e=>hideWallpaper(cand,e)}>
                  <EyeOff size={12}/>
                </button>}
              </>}
            </div>
          </div>;
        })}
        {gallery.slice(0,limit).map(item=>{
          const patch=macPatch(item);
          const cand={...baseChoice,...patch};
          const fav=isFav(cand),selected=scene==='mac'&&(prefs.macId===item.id||!!item.darkId&&prefs.macId===item.darkId)&&!!prefs.macVideo===!!item.video;
          const previewId=resolveMacId(item.id,dark,items);
          const media=items?.find(i=>i.id===previewId)??item;
          const res=resolutionText(item.video&&media.videoWidth&&media.videoHeight?{width:media.videoWidth,height:media.videoHeight}:item.video&&media.uhd60?{uhd60:true}:media);
          return <div key={item.id} className="desk-wall-card" data-hidden={wallFilter==='hidden'||undefined}>
            <button type="button" className="desk-wall-select" aria-pressed={selected} onClick={()=>{
              if(wallFilter==='hidden')change({...patch,dislikedWallpapers:prefs.dislikedWallpapers.filter(x=>x!==wallpaperKey(cand,cloud))});
              else change(patch);
            }}>
              <Thumbnail src={thumb(item.id)}/>
              {item.video&&item.uhd60&&<MotionPreview id="mac" clip={macBase+previewId+'-720.mp4'}/>}
              {res&&<small aria-hidden="true" className="desk-resolution">{res}</small>}
              <span className="desk-wall-name">{item.video&&<Play aria-hidden size={12} fill="currentColor"/>}{item.label}</span><Check size={16}/>
            </button>
            <div className="desk-wall-actions">
              {wallFilter==='hidden'?<button type="button" className="desk-wall-act desk-wall-act-show"
                aria-label="恢复显示" title="恢复显示" onClick={e=>unhideWallpaper(cand,e)}>
                <Eye size={12}/>
              </button>:<>
                <button type="button" className="desk-wall-act desk-wall-act-fav" data-active={fav||undefined}
                  aria-label={fav?'取消收藏':'收藏'} title={fav?'取消收藏':'收藏'} onClick={e=>toggleFav(cand,e)}>
                  <Heart size={12} fill={fav?'currentColor':'none'}/>
                </button>
                {!selected&&<button type="button" className="desk-wall-act desk-wall-act-hide"
                  aria-label="不喜欢并隐藏" title="不喜欢并隐藏" onClick={e=>hideWallpaper(cand,e)}>
                  <EyeOff size={12}/>
                </button>}
              </>}
            </div>
          </div>;
        })}
      </div>
      {gallery.length>limit&&<div ref={more} aria-hidden="true"/>}
      {!builtIn.length&&!gallery.length&&(keyword||wallFilter==='hidden')&&<p className="desk-wall-empty" role="status">
        {keyword?'没有匹配的壁纸':'暂无隐藏壁纸'}
        {keyword&&<button type="button" onClick={()=>search('')}>清空搜索</button>}
      </p>}
      {tab==='动态'&&<details hidden><summary>棱镜组件许可</summary>{prismLicense}</details>}
    </>}
    </div>
    </div>
  </>;
}
