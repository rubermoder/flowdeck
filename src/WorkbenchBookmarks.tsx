import {useRef,useState} from 'react';
import {RefreshCw,Upload,Images,RotateCcw} from 'lucide-react';
import WorkbenchEditor from './WorkbenchEditor';
import {ChoiceField} from './WorkbenchFields';
import {folderId} from './WorkbenchFolder';
import {ToolIcon,readIconFile} from './WorkbenchToolActions';
import HdIconPicker from './HdIconPicker';
import {deskId,pickHdIcon,saveBookmarkIcon,savedBookmarkIconUrl,refreshBookmarkIcons,nasHostAccent,type Bookmark,type Layout} from './workbenchPreferences';
import type {WorkbenchView} from './workbenchView';

type Entry={url:string;title:string;folder?:string;icon?:string;host?:string};
type Existing=Entry&{group:string};
type Source={text:string;title?:string};
export const bookmarkDropTypes=['text/uri-list','text/plain','text/x-moz-url','text/html'];
export function checkBookmarkCapacity(bookmarks:Bookmark[]){
  if(bookmarks.length>1000)throw Error('工作台最多保存 1000 个书签。');
  if(new TextEncoder().encode(JSON.stringify(bookmarks)).length>256*1024)
    throw Error('已超出工作台书签容量。');
}

export function droppedChromeTitle(url:string){
  if(document.documentElement.dataset.chromeBookmarkDrop!=='1')return Promise.resolve(undefined);
  return new Promise<string|undefined>(resolve=>{
    function finish(title?:string){
      window.clearTimeout(timer);
      window.removeEventListener('workbench-bookmark-drop-title',receive);
      resolve(title);
    }
    function receive(event:Event){
      const result=(event as CustomEvent<{url?:string;title?:string}>).detail;
      if(result?.url===url)finish(typeof result.title==='string'?result.title:undefined);
    }
    const timer=window.setTimeout(()=>finish(),1500);
    window.addEventListener('workbench-bookmark-drop-title',receive);
    window.dispatchEvent(new CustomEvent('workbench-bookmark-title',{detail:url}));
  });
}
function address(value:string){
  try{
    const u=new URL(value.trim());
    if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password&&u.href.length<=4096)return u.href;
  }catch{/* Ignore unsupported bookmark types. */}
}
const services=new Map(Object.entries({
  'gemini.google.com':'Google Gemini','chatgpt.com':'ChatGPT','claude.ai':'Claude',
  'chat.deepseek.com':'DeepSeek','www.perplexity.ai':'Perplexity','aistudio.google.com':'Google AI Studio',
  'notebooklm.google.com':'NotebookLM','www.google.com':'Google','github.com':'GitHub',
  'www.baidu.com':'百度','www.youtube.com':'YouTube','mail.google.com':'Gmail',
}));
function isRawAddressLabel(value:string,url:string){
  const trimmed=value.trim();
  if(!trimmed)return true;
  const parsed=new URL(url);
  const lower=trimmed.toLowerCase();
  return lower===parsed.hostname.toLowerCase()||lower===parsed.host.toLowerCase()||lower===(parsed.host+'/').toLowerCase()||address(trimmed)===url;
}
export function bookmarkTitle(url:string,label=''){
  const {hostname,host}=new URL(url);
  const title=label.trim();
  if(title&&!isRawAddressLabel(title,url))return title;
  return services.get(hostname)??(host!==hostname?host:hostname);
}
function parse(html:string,selection=false){
  // Template contents stay inert, including embedded icons and external resources.
  const template=document.createElement('template');
  template.innerHTML=html;
  if(selection&&!template.content.querySelector('dl[data-workbench-selection="2"]'))
    throw Error('Chrome 书签扩展版本过旧，请重新加载扩展后再导入。');
  const items:Entry[]=[];
  const walk=(root:ParentNode,folder?:string)=>{
    let nextFolder=folder;
    for(const child of root.children){
      const tag=child.tagName.toUpperCase();
      if(tag==='A'&&child.hasAttribute('href')){
        const explicit=child.getAttribute('data-workbench-folder')?.trim().slice(0,32).trim();
        items.push({
          url:child.getAttribute('href')!,
          title:child.textContent?.trim()||child.getAttribute('title')||child.querySelector('img')?.alt||'',
          folder:explicit||folder||undefined,
        });
      }else if(tag==='H3'){
        const label=child.textContent?.trim().slice(0,32).trim();
        if(label&&!/^(书签栏|Bookmarks Bar|Bookmarks Toolbar|收藏夹栏|Other Bookmarks|其他书签)$/i.test(label))nextFolder=label;
      }else if(tag==='DL'){
        walk(child,nextFolder);
      }else{
        walk(child,folder);
      }
    }
  };
  walk(template.content);
  return items;
}
export function dropped(data:DataTransfer):Source{
  const [moz,title]=data.getData('text/x-moz-url').split(/\r?\n/);
  const links=parse(data.getData('text/html'));
  const urls=(raw:string)=>raw.split(/\r?\n/).flatMap(value=>address(value)??[]);
  const uri=urls(data.getData('text/uri-list'));
  const plain=data.getData('text/plain').trim();
  const addresses=[uri,urls(moz),links.flatMap(link=>address(link.url)??[]),urls(plain)].find(list=>list.length);
  if(!addresses?.length)return {text:''};
  const [url]=addresses;
  if(addresses.length>1)return {text:addresses.join('\n')};
  const link=links.find(link=>address(link.url)===url);
  // A drag can expose several representations. Only pair labels with the same URL.
  const label=[address(moz)===url?title:'',link?.title,
    address(moz)===url?data.getData('text/x-moz-url-desc'):'',uri.length?plain:''].find(value=>
      value?.trim()&&!/[\r\n]/.test(value)&&!address(value)&&!isRawAddressLabel(value,url));
  return {text:url,title:label?bookmarkTitle(url,label).slice(0,120):undefined};
}

export function BookmarkEditor({bookmark,groups,currentGroup,fallbackIcon,view,close,save}:{
  bookmark:Bookmark;groups:string[];currentGroup:string;fallbackIcon?:string;view:WorkbenchView;
  close:()=>void;
  save:(changes:{title:string;url:string;description:string;group:string;icon?:string|null;titleField:HTMLInputElement|null})=>Promise<string|void>;
}){
  const groupOptions=groups.includes(currentGroup)?groups:[currentGroup,...groups];
  const titleField=useRef<HTMLInputElement>(null);
  const iconInput=useRef<HTMLInputElement>(null);
  const [urlValue,setUrlValue]=useState(bookmark.url);
  const [iconDraft,setIconDraft]=useState<{kind:'saved';id:string}|{kind:'upload';png:string}|{kind:'clear'}|undefined>();
  const [busy,setBusy]=useState(false);
  const [iconError,setIconError]=useState('');
  const [pickerOpen,setPickerOpen]=useState(false);
  const currentSaved=savedBookmarkIconUrl(bookmark.icon);
  const previewSrc=iconDraft?.kind==='upload'?`data:image/png;base64,${iconDraft.png}`
    :iconDraft?.kind==='saved'?savedBookmarkIconUrl(iconDraft.id)
    :iconDraft?.kind==='clear'?fallbackIcon
    :currentSaved??fallbackIcon;
  const hasCustomIcon=iconDraft?iconDraft.kind!=='clear':!!bookmark.icon;
  async function pickIcon(file?:File){
    if(!file)return;
    setIconError('');setBusy(true);
    try{setIconDraft({kind:'upload',png:await readIconFile(file)});}
    catch(e){setIconError(e instanceof Error?e.message:'无法读取这张图片，请选择其他图片。');}
    finally{setBusy(false);}
  }
  async function refetchIcon(){
    const target=address(urlValue);
    if(!target){setIconError('请先填写有效的 http 或 https 网址。');return;}
    setIconError('');setBusy(true);
    try{
      // 先走本地抓取（支持内网/NAS 应用），失败再回退到公网抓取。
      let saved:string|null=null;
      try{
        const map=await refreshBookmarkIcons(view,[target]);
        saved=map.get(target)??null;
      }catch{/* 回退到公网抓取 */}
      if(!saved)saved=await saveBookmarkIcon(view,{url:target});
      if(saved)setIconDraft({kind:'saved',id:saved});
      else setIconError('未找到图标，可手动上传。');
    }catch{setIconError('获取失败，请重试或上传。');}
    finally{setBusy(false);}
  }
  return <><WorkbenchEditor title="编辑书签" subject={bookmark.title} done="书签已保存" pending={busy} close={close} save={async fields=>{
    const title=String(fields.get('bookmarkTitle')||'').trim();
    const rawUrl=String(fields.get('url')||'').trim();
    const description=String(fields.get('description')||'').trim();
    const group=String(fields.get('group')||currentGroup).trim()||currentGroup;
    const validUrl=address(rawUrl);
    if(!title)throw Error('请输入书签标题。');
    if(!validUrl)throw Error('请输入有效的 http 或 https 网址。');
    let nextIcon:string|null|undefined=undefined;
    if(iconDraft?.kind==='upload'){
      const uploaded=await saveBookmarkIcon(view,{iconPng:iconDraft.png});
      if(!uploaded)throw Error('图标保存失败，请重试。');
      nextIcon=uploaded;
    }else if(iconDraft?.kind==='saved')nextIcon=iconDraft.id;
    else if(iconDraft?.kind==='clear')nextIcon=null;
    return save({title,url:validUrl,description,group,icon:nextIcon,titleField:titleField.current});
  }}>
    <label>标题<input ref={titleField} required maxLength={120} name="bookmarkTitle"
      data-chrome-rename={bookmark.url} defaultValue={bookmark.title}/></label>
    <div className="workbench-editor-icon" role="group" aria-label="书签图标">
      <span>图标</span>
      <div className="workbench-editor-icon-controls">
        <ToolIcon key={previewSrc} src={previewSrc} title={bookmark.title} bookmarkUrl={bookmark.url}/>
        <input ref={iconInput} type="file" aria-label="书签图标文件" accept="image/png,image/jpeg,image/webp" hidden disabled={busy}
          onChange={e=>{void pickIcon(e.currentTarget.files?.[0]);e.currentTarget.value='';}}/>
        <button type="button" className="btn btn-white" disabled={busy} onClick={()=>iconInput.current?.click()}>
          <Upload size={16} aria-hidden="true"/><span>{busy?'处理中…':hasCustomIcon?'更换图标':'上传图标'}</span>
        </button>
        <button type="button" className="btn btn-white" disabled={busy} onClick={()=>void refetchIcon()}>
          <RefreshCw size={15} aria-hidden="true"/><span>重新抓取</span>
        </button>
        {view.catalog?.integrations?.hdIcons&&<button type="button" className="btn btn-white" disabled={busy} onClick={()=>setPickerOpen(true)}>
          <Images size={16} aria-hidden="true"/>图标库
        </button>}
        {hasCustomIcon&&<button type="button" className="text-button" disabled={busy} onClick={()=>{
          setIconDraft({kind:'clear'});setIconError('');
        }}><RotateCcw size={16} aria-hidden="true"/><span>恢复默认</span></button>}
      </div>
      {iconError&&<p role="alert">{iconError}</p>}
    </div>
    <label>描述<input name="description" defaultValue={bookmark.description??''} placeholder="添加一句说明，方便识别（可选）" maxLength={160}/></label>
    <ChoiceField label="分组" name="group" value={currentGroup} options={groupOptions.map(name=>[name,name])}/>
    <label>网址<input name="url" type="url" required maxLength={4096} value={urlValue} onChange={e=>setUrlValue(e.target.value)}/></label>
    {document.documentElement.dataset.chromeBookmarkSync==='1'&&<small>只改名称时，同步到 Chrome 中唯一匹配的网址。</small>}
  </WorkbenchEditor>
  {pickerOpen&&<HdIconPicker initialQuery={titleField.current?.value?.trim()||bookmark.title}
    close={()=>setPickerOpen(false)} onPicked={async item=>{
      const icon=await pickHdIcon(view,item);
      if(!icon)throw Error('图标保存失败。');
    setIconDraft({kind:'saved',id:icon});setIconError('');setPickerOpen(false);
  }}/>}
  </>;
}

export default function Bookmarks({view,group,layout,existing,locate,close,commit,preset,title}:{
  view:WorkbenchView;group:string;layout:Layout;existing:Existing[];locate:(group:string)=>void;close:()=>void;commit:(patch:Partial<Layout>)=>Promise<void>;
  preset?:Entry[];title?:string;
}){
  const [text,setText]=useState('');
  const [name,rename]=useState('');
  const [items,read]=useState<Entry[]>(preset??[]);
  const [skip,exclude]=useState(new Set<string>());
  const [error,warn]=useState('');
  const [pending,wait]=useState(false);
  const [limit,show]=useState(100);
  const htmlPicker=useRef<HTMLInputElement>(null);
  async function load(file:File,selection=false){
    warn('');wait(true);read([]);exclude(new Set());setText('');rename('');
    try{
      if(file.size>16*1024*1024)throw Error('文件超过 16 MB，请减少选择数量。');
      const entries=parse(await file.text(),selection);
      if(!entries.length)throw Error('未找到书签，请重新选择。');
      read(entries);
    }catch(e){warn((e as Error).message);}
    finally{wait(false);}
  }
  const rows=items.length?items:
    text.split(/\r?\n/).filter(v=>v.trim()).map(url=>({url,title:text.trim().includes('\n')?'':name.trim()}));
  const seen=new Set(existing.map(t=>address(t.url)));
  const singleUrl=rows.length===1?address(rows[0].url):undefined;
  const duplicate=singleUrl&&existing.find(t=>address(t.url)===singleUrl);
  const ready:Entry[]=[];
  let invalid=0,duplicates=0;
  for(const row of rows){
    const url=address(row.url);
    if(!url){invalid++;continue;}
    if(seen.has(url)){duplicates++;continue;}
    seen.add(url);
    ready.push({...row,url,title:bookmarkTitle(url,row.title).slice(0,120)});
  }
  const selected=ready.filter(t=>!skip.has(t.url));
  const full=selected.length+(layout.bookmarks?.length??0)>1000;
  const currentFolders=new Map(layout.folders.filter(f=>f.group===group).map(f=>[f.name,f]));
  const newFolders=new Set(selected.flatMap(t=>t.folder&&!currentFolders.has(t.folder)?[t.folder]:[]));
  const foldersFull=layout.folders.length+newFolders.size>200;
  async function save(){
    if(!selected.length||full||foldersFull)throw Error('请检查已选条目。');
    // 手动粘贴的内网地址（NAS 应用等）没有预置图标，保存前自动抓取一次。
    // 公网地址仍由 preferences 的站点图标逻辑处理；这里只补内网，失败不影响导入。
    let fetched=new Map<string,string>();
    const missing=selected.filter(t=>!t.icon).map(t=>t.url);
    if(missing.length&&view.catalog?.integrations?.lan){
      try{fetched=await refreshBookmarkIcons(view,missing);}catch{/* 抓不到就保持默认图标 */}
    }
    const destinations=new Map<string,Layout['folders'][number]>();
    const desktop:string[]=[];
    const additions=selected.map(({url,title,folder,icon,host})=>{
      const id='bookmark-'+deskId();
      const savedIcon=icon||fetched.get(url);
      if(folder){
        const existing=currentFolders.get(folder);
        const target=destinations.get(folder)??(existing?{...existing,items:[...existing.items]}:
          {id:folderId(),name:folder,group,items:[]});
        target.items.push(id);
        destinations.set(folder,target);
      }else desktop.push(id);
      return {url,title,id,group,...(savedIcon?{icon:savedIcon}:{}),...(host?{host}:{})};
    });
    const bookmarks=[...layout.bookmarks??[],...additions];
    checkBookmarkCapacity(bookmarks);
    const updates=new Map([...destinations.values()].map(f=>[f.id,f]));
    const created=[...newFolders].map(name=>destinations.get(name)!);
    await commit({bookmarks,tools:[...desktop,...created.map(f=>f.id),...layout.tools],
      ...(updates.size?{folders:[...layout.folders.map(f=>updates.get(f.id)??f),...created]}:{})});
  }
  return <WorkbenchEditor title={title||'导入书签'} subject={preset?'导入到「'+group+'」':group+' · 仅自己可见'} confirmLabel={preset?'导入':undefined} close={close} save={save}
    pending={pending||!selected.length||full||foldersFull} done={'已导入 '+selected.length+' 个'+(preset?'应用':'书签')}>
    <section className="desk-bookmarks">
      {/* Private in-memory handoff from an optional Chrome picker extension. */}
      <div className="desk-import-file" hidden>
        <input type="file" data-workbench-folder-import="1" hidden tabIndex={-1} disabled={pending} onChange={e=>{
          const file=e.target.files?.[0];if(file?.name==='selected.html')void load(file,true);e.target.value='';
        }}/>
      </div>
      {!preset&&<p className="desk-import-html">
        <input ref={htmlPicker} type="file" accept=".html,.htm,text/html" hidden disabled={pending} onChange={e=>{
          const file=e.target.files?.[0];if(file)void load(file,false);e.target.value='';
        }}/>
        <button type="button" className="btn btn-white" disabled={pending} onClick={()=>htmlPicker.current?.click()}>
          <Upload size={15} aria-hidden="true"/>导入书签 HTML
        </button>
        {items.length>0&&<button type="button" className="text-button" onClick={()=>{read([]);exclude(new Set());}}>返回粘贴网址</button>}
      </p>}
      {!items.length&&<>
        <label>网址<textarea rows={3} placeholder="粘贴网址，每行一个" value={text} onChange={e=>{setText(e.target.value);warn('');}}/></label>
        {rows.length<=1&&<label>书签名称<input value={name} maxLength={120} placeholder="留空自动识别"
          onChange={e=>rename(e.target.value)}/></label>}
      </>}
      {error&&<p role="alert">{error}</p>}
      {duplicate&&<p role="status">「{duplicate.title}」已在「{duplicate.group}」。
        <button type="button" className="text-button" onClick={()=>locate(duplicate.group)}>查看所在分页</button>
      </p>}
      {!rows.length&&!pending&&<aside className="desk-import-hint desk-desktop-only">
        支持从浏览器书签栏直接拖入工作台。
      </aside>}
      {!!rows.length&&!duplicate&&<header className="desk-import-summary">
        <span role="status">
          <b>已选 {selected.length} / {ready.length}</b>
          {!!duplicates&&<span>跳过重复 {duplicates} 项</span>}
          {!!invalid&&<span>无效网址 {invalid} 项</span>}
        </span>
        {ready.length>1&&<button type="button" className="text-button" onClick={()=>exclude(new Set(selected.length===ready.length?ready.map(t=>t.url):[]))}>{selected.length===ready.length?'取消全选':'全选'}</button>}
      </header>}
      {full&&<p role="alert">最多保存 1000 个书签，请减少勾选。</p>}
      {foldersFull&&<p role="alert">最多保存 200 个文件夹，请减少勾选。</p>}
      <div className="desk-import-results" hidden={!ready.length}>{ready.slice(0,limit).map(t=><label key={t.url}><input type="checkbox" checked={!skip.has(t.url)} onChange={()=>{
        const next=new Set(skip);if(!next.delete(t.url))next.add(t.url);exclude(next);
      }}/><ToolIcon title={t.title} src={savedBookmarkIconUrl(t.icon)}/>
        <span title={t.url}>{t.title}<small dir="ltr">{t.url.replace(/^https?:\/\//i,'').replace(/\/$/,'')}</small></span>
        {t.folder&&<small title={t.folder}>{t.folder}</small>}
        {t.host&&<small className="desk-nas-host-tag" style={{color:nasHostAccent(t.host)}}>{t.host}</small>}</label>)}
        {ready.length>limit&&<button className="text-button" type="button" onClick={()=>show(limit+100)}>再显示 100 项</button>}
      </div>
    </section>
  </WorkbenchEditor>;
}
