import HdIconPicker from './HdIconPicker';
import {ChoiceField} from './WorkbenchFields';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ExternalLink,LayoutGrid, Pencil, Trash2, Upload, Images, RotateCcw} from 'lucide-react';
import DeleteConfirmation from './DeleteConfirmation';
import SectionIcon from './SectionIcon';
import WorkbenchEditor, {showWorkbenchMenu,useWorkbenchLongPress} from './WorkbenchEditor';

export type WorkbenchDevice = string;
const defaultDevices: Record<string, string> = {};
export type WorkbenchTool = {
  id: string;
  title: string;
  description: string;
  group: string;
  device?: WorkbenchDevice | null;
  url: string;
  lanUrl?: string | null;
  icon?: string;
  revision: string;
  nasHost?: string;
};
export type WorkbenchChanges = Pick<WorkbenchTool, 'title' | 'description' | 'group' | 'url' | 'lanUrl' | 'device'> & {iconPng?: string | null};

// macOS icons include a transparent canvas and a faint drop shadow.
// Scale the visible tile inside its mask, without changing the source or hit area.
function fitToolIcon(img:HTMLImageElement){
  const size=96;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const side=Math.min(img.naturalWidth,img.naturalHeight);
  try{
    ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,size,size);
    const pixels=ctx.getImageData(0,0,size,size).data;
    let left=size,top=size,right=0,bottom=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if(pixels[(y*size+x)*4+3]<100)continue;
      left=Math.min(left,x);right=Math.max(right,x+1);
      top=Math.min(top,y);bottom=Math.max(bottom,y+1);
    }
    const width=Math.max(right-left,bottom-top);
    if(width<=0||width>=size)return;
    const scale=Math.min(1.8,size/Math.max(1,width-1));
    img.style.transform='scale('+scale+') translate('+((size-left-right)*50/size)+'%,'+((size-top-bottom)*50/size)+'%)';
  }catch{/* Cross-origin images can still use CSS cover. */}
}

const faviconFiles=['favicon.ico','favicon.png','apple-touch-icon.png','favicon.svg','favicon-32x32.png','apple-touch-icon-precomposed.png','static/favicon.ico','assets/favicon.ico'];
const bookmarkIcons=new Map<string,{image:HTMLCanvasElement;transform:string;small?:boolean}|null>();
function rememberBookmarkIcon(src:string,img?:HTMLImageElement,small?:boolean){
  if(bookmarkIcons.has(src))return;
  if(img){
    const image=document.createElement('canvas');
    const scale=Math.min(1,96/Math.max(img.naturalWidth,img.naturalHeight));
    image.width=Math.max(1,Math.round(img.naturalWidth*scale));
    image.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const context=image.getContext('2d');
    if(!context)return;
    context.drawImage(img,0,0,image.width,image.height);
    bookmarkIcons.set(src,{image,transform:img.style.transform,small});
  }else bookmarkIcons.set(src,null);
  if(bookmarkIcons.size>256)bookmarkIcons.delete(bookmarkIcons.keys().next().value!);
}

export function ToolIcon({src,title,bookmarkUrl,onCaptureIcon}: {src?: string;title?:string;bookmarkUrl?:string;onCaptureIcon?:(iconPng:string)=>void}) {
  const [tries,setTries]=useState<{src?:string;count:number}>({src,count:0});
  const loadedKey=useRef<string|undefined>(undefined);
  const capturedKey=useRef<string|undefined>(undefined);
  const attempt=tries.src===src?tries.count:0;
  const retry=(count:number)=>setTries({src,count});
  const savedBookmark=!!src?.includes('/preferences/bookmark-icons/');
  const favicon=src?.endsWith('/favicon.ico');
  const [chromeState,setChromeState]=useState<{url?:string;png?:string;broken?:boolean}>({});
  const [smallKey,setSmallKey]=useState<string>();
  const chromeIcon=chromeState.url===bookmarkUrl?chromeState.png:undefined;
  const chromeBroken=chromeState.url===bookmarkUrl&&!!chromeState.broken;
  useEffect(()=>{
    if(!favicon||!bookmarkUrl)return;
    const request=()=>window.dispatchEvent(new CustomEvent('workbench-bookmark-favicon',{detail:bookmarkUrl}));
    function receive(event:Event){
      const result=(event as CustomEvent<{url?:string;png?:string}>).detail;
      if(result?.url===bookmarkUrl&&typeof result.png==='string'&&result.png.length<=96000&&
        /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(result.png)){
        setChromeState({url:bookmarkUrl,png:result.png,broken:false});
      }
    }
    window.addEventListener('workbench-bookmark-favicon-result',receive);
    window.addEventListener('workbench-bookmark-favicon-ready',request);
    if(document.documentElement.dataset.chromeBookmarkFavicon==='1')request();
    return ()=>{
      window.removeEventListener('workbench-bookmark-favicon-result',receive);
      window.removeEventListener('workbench-bookmark-favicon-ready',request);
    };
  },[bookmarkUrl,favicon]);
  const file=faviconFiles[attempt];
  const cachedDirect=bookmarkUrl&&src?bookmarkIcons.get(src):undefined;
  const directFailed=cachedDirect===null||(favicon?!file:attempt>0);
  const fallbackIcon=directFailed&&!chromeBroken?chromeIcon:undefined;
  const cacheKey=fallbackIcon??src;
  const cached=bookmarkUrl&&cacheKey?bookmarkIcons.get(cacheKey):undefined;
  const faviconStyle=favicon||savedBookmark;
  const smallFavicon=!!(fallbackIcon||smallKey===cacheKey);
  if(cached&&loadedKey.current!==cacheKey)return <canvas className="workbench-tool-icon" aria-hidden="true" data-favicon={faviconStyle} data-small-favicon={cached.small||undefined}
    width={cached.image.width} height={cached.image.height} style={{transform:cached.transform}}
    ref={canvas=>{if(canvas)canvas.getContext('2d')?.drawImage(cached.image,0,0);}}/>;
  const icon=fallbackIcon??(directFailed?undefined:src&&favicon&&file?src.slice(0,-11)+file:src);
  if (!icon) {
    if(!title)return <SectionIcon icon={LayoutGrid}/>;
    const hue=Array.from(title).reduce((n,c)=>(n*31+c.codePointAt(0)!)%360,215);
    return <span className="desk-monogram" aria-hidden="true" style={{background:'linear-gradient(145deg,hsl('+hue+' 75% 55%),hsl('+(hue+24)+' 78% 37%))'}}>{Array.from(title)[0]?.toUpperCase()}</span>;
  }
  const failed=()=>{
    if(fallbackIcon){setChromeState(s=>s.url===bookmarkUrl?{...s,broken:true}:s);return;}
    if(bookmarkUrl&&src&&(!favicon||attempt+1===faviconFiles.length))rememberBookmarkIcon(src);
    retry(attempt+1);
  };
  return <img className="workbench-tool-icon" src={icon} data-favicon={faviconStyle} data-small-favicon={smallFavicon||undefined} referrerPolicy="no-referrer" alt="" loading="lazy" onLoad={e=>{
    const img=e.currentTarget;
    if((favicon||savedBookmark)&&Math.min(img.naturalWidth,img.naturalHeight)<=1){failed();return;}
    const isSmall=!!fallbackIcon||(!!faviconStyle&&Math.max(img.naturalWidth,img.naturalHeight)<=32);
    if(isSmall&&cacheKey&&smallKey!==cacheKey)setSmallKey(cacheKey);
    if(title&&!faviconStyle)fitToolIcon(img);
    if(fallbackIcon&&onCaptureIcon&&capturedKey.current!==fallbackIcon){
      capturedKey.current=fallbackIcon;
      onCaptureIcon(fallbackIcon);
    }
    if(bookmarkUrl&&cacheKey){loadedKey.current=cacheKey;rememberBookmarkIcon(cacheKey,img,isSmall);}
  }} onError={failed}/>;
}

export function CardSizes({size,choose,touchOnly=false}:{size?:string;choose:(value:string)=>void;touchOnly?:boolean}){
  return <div className={touchOnly?'desk-sizes desk-touch-action':'desk-sizes'}>
    {['1x1','1x2','1x3','2x1','2x2','2x3'].map(option=>
      <button type="button" key={option} aria-label={option} title={option} aria-pressed={size===option}
        onClick={()=>choose(option)}><span data-shape={option}/></button>)}
  </div>;
}

export default function WorkbenchToolActions({hdIcons, tool, groups, currentGroup, save, children,size,resize,placement,extra}: {
  hdIcons?: boolean;
  placement?: React.CSSProperties;
  extra?: ReactNode;
  tool: WorkbenchTool;
  currentGroup: string;
  groups: string[];
  size?:string;
  resize?:(size:string)=>void;
  save?: (tool: WorkbenchTool, changes?: WorkbenchChanges) => Promise<void>;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const cardHost = useRef<HTMLDivElement>(null);
  const [action, setAction] = useState<'edit' | 'delete' | null>(null);
  const link = () => cardHost.current!.querySelector<HTMLAnchorElement>('a.workbench-card')!;
  const isCard = (target: EventTarget) => target instanceof Element && !!target.closest('.workbench-card');
  const show = (x: number, y: number) => {
    if (!cardHost.current || !menu.current) return;
    const anchor = link();
    const bounds = anchor.getBoundingClientRect();
    anchor.focus({preventScroll: true});
    showWorkbenchMenu(menu.current!, x || bounds.left, y || bounds.bottom);
  };
  const {claimContext,suppressClick,pointerEvents} = useWorkbenchLongPress(show, isCard);
  const choose = (next: 'edit' | 'delete') => {
    menu.current!.hidePopover();
    link().focus({preventScroll: true});
    setAction(next);
  };

  return <div ref={cardHost} style={placement} className="workbench-tool-shell" data-size={size} onContextMenu={event => {
    if (!isCard(event.target)) return;
    event.preventDefault();
    if (claimContext()) return;
    show(event.clientX, event.clientY);
  }} onKeyDown={event => {
    if (!isCard(event.target) || event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    event.preventDefault();
    show(0, 0);
  }} {...pointerEvents} onClickCapture={event => {
    if (isCard(event.target) && suppressClick.current) {
      event.preventDefault();
      suppressClick.current = false;
    }
  }}>
    {children}
    <div ref={menu} popover="manual" className="workbench-tool-menu" role="group"
      aria-label={`${tool.title}的操作`} onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        menu.current!.hidePopover();
        link().focus({preventScroll: true});
      }}>
      {resize&&<CardSizes size={size} choose={option=>{menu.current!.hidePopover();resize(option);}}/>}
      <a href={tool.url} target="_blank" rel="noopener noreferrer" onClick={()=>menu.current!.hidePopover()}><ExternalLink size={16}/>新标签中打开</a>
      {tool.lanUrl&&tool.lanUrl!==tool.url&&<a href={tool.lanUrl} target="_blank" rel="noopener noreferrer" onClick={()=>menu.current!.hidePopover()}><ExternalLink size={16}/>打开内网地址</a>}
      {extra}
      {save&&<><button type="button" onClick={() => choose('edit')}><Pencil size={16} aria-hidden="true"/>编辑</button>
      <button className="workbench-menu-danger" type="button" onClick={() => choose('delete')}><Trash2 size={16} aria-hidden="true"/>删除</button></>}
    </div>
    {save && action === 'edit' && <WorkbenchToolEditor hdIcons={hdIcons} tool={tool} groups={groups} defaultGroup={currentGroup}
      close={() => setAction(null)} save={changes => save(tool, changes)}/>}
    {save&&<DeleteConfirmation item={action === 'delete' ? {id: tool.id, name: tool.title} : null}
      kind="入口" title="删除这个工具入口？" description={`「${tool.title}」将从工作台移除。`}
      remove={async () => {
        await save(tool);
        document.querySelector<HTMLElement>('.workbench-page')?.focus({preventScroll: true});
      }} close={() => setAction(null)}/>}
  </div>;
}


export async function readIconFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw Error('请选择不超过 10 MB 的 PNG、JPEG 或 WebP 图片。');
  }
  const url = URL.createObjectURL(file);
  try {
    return await iconPngFromUrl(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function iconPngFromUrl(url:string) {
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const {naturalWidth: width, naturalHeight: height} = image;
    if (!width || !height || width * height > 40_000_000) throw Error('Invalid image size');
    const scale = Math.min(1, 128 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(scale * width));
    canvas.height = Math.max(1, Math.round(scale * height));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  } catch {
    throw Error('无法读取这张图片，请选择其他图片。');
  }
}

export function WorkbenchToolEditor({hdIcons, tool, groups, devices, defaultGroup = tool?.group ?? groups[0], defaultDevice = tool?.device, save, close}: {
  hdIcons?: boolean;
  tool?: WorkbenchTool;
  defaultGroup?: string;
  defaultDevice?: WorkbenchTool['device'];
  groups: string[];
  devices?: Record<string, string>;
  save: (changes: WorkbenchChanges) => Promise<void>;
  close: () => void;
}) {
  const [deviceMap, setDeviceMap] = useState<Record<string, string>>(() => devices ?? defaultDevices);
  useEffect(() => {
    if (devices) { setDeviceMap(devices); return; }
    fetch('/api/workbench/devices', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => { if (data && typeof data === 'object') setDeviceMap(data); })
      .catch(() => {});
  }, [devices]);
  const groupOptions = groups.includes(defaultGroup) ? groups : [defaultGroup, ...groups];
  const [iconPng, setIconPng] = useState<string | null>();
  const [readingIcon, setReadingIcon] = useState(false);
  const [iconError, setIconError] = useState('');
  const iconInput = useRef<HTMLInputElement>(null);
  const iconSrc = iconPng === undefined ? tool?.icon : iconPng ? `data:image/png;base64,${iconPng}` : undefined;
  const [pickerOpen,setPickerOpen]=useState(false);
  const titleField=useRef<HTMLInputElement>(null);
  async function selectIcon(file?: File) {
    if (!file) return;
    setIconError('');
    setReadingIcon(true);
    try { setIconPng(await readIconFile(file)); }
    catch (error) { setIconError((error as Error).message); }
    finally { setReadingIcon(false); }
  }
  return <><WorkbenchEditor title={tool ? '编辑工具入口' : '新增工具'} subject={tool?.title} pending={readingIcon}
    done={tool ? '入口已更新' : '工具已新增'} close={close} save={fields => {
      const get = (field: keyof WorkbenchChanges) => String(fields.get(field) ?? '').trim();
      const device = get('device') as WorkbenchDevice | '';
      return save({title: get('title'), description: get('description'), group: get('group'), url: get('url'), lanUrl:get('lanUrl')||null, device: device || null, iconPng});
    }}>
    <label>标题<input ref={titleField} name="title" defaultValue={tool?.title} maxLength={80} required/></label>
    <ChoiceField label="分组" name="group" value={defaultGroup} options={groupOptions.map(name=>[name,name])}/>
    <div className="workbench-editor-icon" role="group" aria-label="工具图标">
      <span>图标</span>
      <div className="workbench-editor-icon-controls">
        <ToolIcon key={iconSrc} src={iconSrc}/>
        <input ref={iconInput} type="file" aria-label="工具图标文件" accept="image/png,image/jpeg,image/webp" hidden disabled={readingIcon}
          onChange={event => {void selectIcon(event.currentTarget.files?.[0]);event.currentTarget.value = '';}}/>
        <button type="button" className="btn btn-white" disabled={readingIcon} onClick={() => iconInput.current?.click()}>
          <Upload size={16} aria-hidden="true"/><span>{readingIcon ? '正在读取' : iconSrc ? '更换图标' : '上传图标'}</span>
        </button>
        {hdIcons&&<button type="button" className="btn btn-white" disabled={readingIcon} onClick={()=>setPickerOpen(true)}>
          <Images size={16} aria-hidden="true"/>图标库
        </button>}
        {iconSrc && <button type="button" className="text-button" disabled={readingIcon} onClick={() => {
          setIconPng(null);
          setIconError('');
        }}><RotateCcw size={16} aria-hidden="true"/><span>使用默认图标</span></button>}
      </div>
      {iconError && <p role="alert">{iconError}</p>}
    </div>
    <label>描述<textarea name="description" defaultValue={tool?.description} maxLength={160} rows={2}/></label>
    <ChoiceField label="部署设备" name="device" value={defaultDevice??''}
      options={[['','未设置'],...Object.entries(deviceMap)]}/>
    <label>默认地址<input name="url" type="url" defaultValue={tool?.url} maxLength={1500} required/></label>
    <label>内网地址<input name="lanUrl" type="url" defaultValue={tool?.lanUrl??''} maxLength={1500}/></label>
  </WorkbenchEditor>
  {pickerOpen&&<HdIconPicker initialQuery={titleField.current?.value} close={()=>setPickerOpen(false)}
    onPicked={async item=>{
      const png=await iconPngFromUrl(item.thumb);
      setIconPng(png);setIconError('');setPickerOpen(false);
    }}/>}
  </>;
}
