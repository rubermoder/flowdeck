import {mobilePageQuery} from './bodyScrollLock';
import {useCardSize} from './WorkbenchStudio';
import {useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {ArrowUpRight,FolderOpen,Trash2,FolderMinus,Pencil} from 'lucide-react';
import WorkbenchEditor,{showWorkbenchMenu,useWorkbenchLongPress} from './WorkbenchEditor';
import {CardSizes,type WorkbenchTool} from './WorkbenchToolActions';
import type {Folder,WidgetPosition} from './workbenchPreferences';

export function folderId(){
  return 'folder-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('');
}
type DragPreview={tool:WorkbenchTool;x:number;y:number;dx:number;dy:number;width:number;height:number;out:boolean;targetFolderName?:string;targetGroupName?:string};
export function FolderCard({capacity,cellWidth,position,size,resize,folder,folders,groupNames=[],lookup,children,update,releaseTo,renderItem,renderPreview,remove}:{capacity:number;cellWidth:number;position?:WidgetPosition;size:string;resize:(value:string)=>void;renderItem:(tool:WorkbenchTool)=>ReactNode;renderPreview?:(tool:WorkbenchTool)=>ReactNode;folder:Folder;folders:Folder[];groupNames?:string[];lookup:Map<string,WorkbenchTool>;children:ReactNode|((display:string)=>ReactNode);
  update:(next:Folder[])=>Promise<void>;releaseTo?:(id:string,target:{folderId?:string;group?:string;point?:{x:number;y:number}})=>Promise<void>;remove:(withBookmarks:boolean)=>Promise<void>}){
  const {placement,display,grip}=useCardSize('文件夹',size,capacity,resize,position);
  const menu=useRef<HTMLDivElement>(null);
  const dragPreviewEl=useRef<HTMLDivElement>(null);
  const [mode,setMode]=useState<'open'|'rename'|'release'|'delete'>();

  const [error,report]=useState('');
  const active=folder;
  const items=active.items.flatMap(id=>lookup.has(id)?[lookup.get(id)!]:[]);
  const bookmarkCount=items.filter(item=>item.revision==='bookmark').length;
  const drag=useRef<{id:string;pointer:number;x:number;y:number;dx:number;dy:number;width:number;height:number;point?:{x:number;y:number};preview?:string;live:boolean;node:HTMLElement}|null>(null);
  const [over,mark]=useState('');
  const [dragView,setDragView]=useState<DragPreview|null>(null);
  const ignore=useRef(false);
  useLayoutEffect(()=>{
    const el=dragPreviewEl.current;
    if(!el)return;
    if(dragView){
      if(!el.matches(':popover-open'))try{el.showPopover();}catch{/* Unsupported */}
    }else if(el.matches(':popover-open')){
      try{el.hidePopover();}catch{/* Already closed */}
    }
  },[!!dragView]);
  function change(ids:string[]){
    report('');
    void update(folders.map(f=>f.id===active.id?{...f,items:ids}:f))
      .catch(()=>report('同步失败，请再试一次。'));
  }
  function endDrag(){
    const node=drag.current?.node;
    if(node){
      node.style.removeProperty('translate');
      node.removeAttribute('data-moving');
    }
    drag.current=null;
    mark('');
    setDragView(null);
  }
  function dropZone(grid:HTMLElement,x:number,y:number){
    const box=grid.closest('dialog')?.getBoundingClientRect();
    if(box&&(x<box.left||x>box.right||y<box.top||y>box.bottom)){
      if(x<0||x>=innerWidth||y<0||y>=innerHeight)return '';
      const desktopFolders=document.querySelectorAll<HTMLElement>('.workbench-group .workbench-card[data-folder=true]');
      for(const card of desktopFolders){
        const tid=card.dataset.workbenchTool;
        if(!tid||tid===active.id)continue;
        const r=card.getBoundingClientRect();
        if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return 'folder:'+tid;
      }
      const dotButtons=document.querySelectorAll<HTMLElement>('.desk-pages .desk-dots button[data-workbench-group]');
      for(const dot of dotButtons){
        const g=dot.dataset.workbenchGroup;
        if(!g||g===active.group)continue;
        const r=dot.getBoundingClientRect();
        if(x>=r.left-6&&x<=r.right+6&&y>=r.top-16&&y<=r.bottom+16)return 'group:'+g;
      }
      if(groupNames.length>1){
        const idx=groupNames.indexOf(active.group);
        if(idx>=0){
          if(x<=44)return 'group:'+groupNames[(idx+groupNames.length-1)%groupNames.length];
          if(x>=innerWidth-44)return 'group:'+groupNames[(idx+1)%groupNames.length];
        }
      }
      return 'out';
    }
    const hit=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-child]');
    if(hit&&grid.contains(hit))return hit.dataset.child!;
    const gap=parseFloat(getComputedStyle(grid).gap)/2;
    for(const tile of grid.querySelectorAll<HTMLElement>(':scope > [data-child]:not([data-moving])')){
      const rect=tile.getBoundingClientRect();
      if(x>=rect.left-gap&&x<=rect.right+gap&&y>=rect.top-gap&&y<=rect.bottom+gap)return tile.dataset.child!;
    }
    return '';
  }
  function move(id:string,to:string,point?:{x:number;y:number}){
    if(!to||to===id)return;
    const next=active.items.filter(k=>k!==id);
    if(to==='out'){
      if(releaseTo){
        report('');
        void releaseTo(id,{point}).catch(()=>report('同步失败，请再试一次。'));
        return;
      }
      return change(next);
    }
    if(to.startsWith('folder:')){
      const folderId=to.slice(7);
      if(releaseTo){
        report('');
        void releaseTo(id,{folderId}).catch(()=>report('同步失败，请再试一次。'));
        return;
      }
      return change(next);
    }
    if(to.startsWith('group:')){
      const group=to.slice(6);
      if(releaseTo){
        report('');
        void releaseTo(id,{group}).catch(()=>report('同步失败，请再试一次。'));
        return;
      }
      return change(next);
    }
    if(!next.includes(to))return;
    next.splice(active.items.indexOf(to),0,id);
    change(next);
  }
  function open(next:typeof mode){
    if(menu.current?.matches(':popover-open'))menu.current.hidePopover();
    endDrag();report('');setMode(next);
  }
  const isCard=(target:EventTarget)=>target instanceof Element&&!!target.closest('.workbench-card');
  const {pointerEvents,claimContext,suppressClick}=useWorkbenchLongPress((x,y)=>{
    if(menu.current)showWorkbenchMenu(menu.current,x,y);
  },isCard);
  return <div className="workbench-tool-shell desk-folder-shell" style={placement} data-size={display} {...pointerEvents} onClick={e=>{
    if(isCard(e.target)&&suppressClick.current){e.preventDefault();return;}
    if((e.target as HTMLElement).closest('.workbench-card')){e.preventDefault();open('open');}
  }} onContextMenu={e=>{if(!(e.target as HTMLElement).closest('.workbench-card'))return;
    e.preventDefault();if(!claimContext())showWorkbenchMenu(menu.current!,e.clientX,e.clientY);}}>
    {typeof children==='function'?children(display):children}{grip}
    <div ref={menu} popover="manual" className="workbench-tool-menu" role="group" aria-label={folder.name+'的操作'}>
      <CardSizes touchOnly size={size} choose={option=>{open(undefined);resize(option);}}/>
      <button type="button" onClick={()=>open('open')}><FolderOpen size={16}/>打开文件夹</button>
      <button type="button" onClick={()=>open('rename')}><Pencil size={16}/>重命名</button>
      <button type="button" onClick={()=>open('release')}><FolderMinus size={16}/>释放文件夹</button>
      <button type="button" className="workbench-menu-danger" onClick={()=>open('delete')}><Trash2 size={16}/>删除</button>
    </div>
    {mode&&<WorkbenchEditor originId={mode==='open'?active.id:undefined} container={menu.current?.closest('.workbench-directory')}
      style={mode==='open'?{
        '--desk-folder-cell':cellWidth?cellWidth+'px':undefined,
        '--desk-folder-limit':Math.max(1,Math.min(5,items.length)),
      } as CSSProperties:undefined}
      titleAction={mode==='open'&&<button className="desk-folder-rename" type="button" aria-label="重命名" title="重命名" onClick={()=>open('rename')}><Pencil size={16}/></button>}
      browse={mode==='open'} title={mode==='open'?active.name:mode==='rename'?'重命名':mode==='release'?'释放文件夹':'删除文件夹'}
      subject={mode==='delete'?folder.name:undefined}
      close={()=>open(undefined)} done="文件夹已更新" save={async fields=>{
        if(mode!=='rename')return remove(mode==='delete'&&fields.has('deleteBookmarks'));
        const name=String(fields.get('folder')).trim();
        if(!name)throw Error('请输入文件夹名称。');
        await update(folders.map(f=>f.id===active.id?{...f,name}:f));
      }}>
      {mode==='rename'?<label>文件夹名称<input name="folder" required maxLength={32} defaultValue={active.name}/></label>:
      mode==='open'?<div className="desk-folder-open" data-releasing={(over==='out'||over.startsWith('folder:')||over.startsWith('group:'))||undefined} onContextMenu={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
        {error&&<p role="alert">{error}</p>}
        {!items.length&&<p>文件夹为空</p>}
        <div className="desk-folder-content workbench-grid"
          onKeyDown={e=>{
            if(e.key==='Escape'&&drag.current?.live){e.preventDefault();e.stopPropagation();endDrag();return;}
            if(!e.altKey)return;
            const id=(e.target as Element).closest<HTMLElement>('[data-child]')?.dataset.child;
            const offset=['ArrowLeft','ArrowUp'].includes(e.key)?-1:['ArrowRight','ArrowDown'].includes(e.key)?1:0;
            if(id&&offset){
              e.preventDefault();
              const to=items[items.findIndex(t=>t.id===id)+offset];
              if(to)move(id,to.id);
            }
          }} onClick={e=>e.stopPropagation()} onClickCapture={e=>{
          if(ignore.current&&e.detail){e.preventDefault();e.stopPropagation();ignore.current=false;}
        }} onPointerDown={e=>{
          ignore.current=false;
          if(e.pointerType==='touch'||matchMedia(mobilePageQuery).matches)return;
          const node=(e.target as Element).closest<HTMLElement>('[data-child]');
          const card=(e.target as Element).closest<HTMLElement>('.workbench-card');
          if(node&&e.button===0&&e.isPrimary&&card){
            card.setPointerCapture(e.pointerId);
            const rect=card.getBoundingClientRect();
            drag.current={node,id:node.dataset.child!,pointer:e.pointerId,x:e.clientX,y:e.clientY,
              dx:rect.left-e.clientX,dy:rect.top-e.clientY,width:rect.width,height:rect.height,live:false};
          }
        }} onPointerMove={e=>{
          const d=drag.current;
          if(!d||d.pointer!==e.pointerId||!(e.buttons&1)||Math.hypot(e.clientX-d.x,e.clientY-d.y)<7&&!d.live)return;
          if(!d.live){e.currentTarget.setPointerCapture(e.pointerId);d.live=true;ignore.current=true;}
          d.node.dataset.moving='true';
          d.point={x:e.clientX,y:e.clientY};
          d.preview=dropZone(e.currentTarget,e.clientX,e.clientY);mark(d.preview);
          const tool=lookup.get(d.id);
          const targetFolderName=d.preview.startsWith('folder:')?folders.find(f=>f.id===d.preview!.slice(7))?.name:undefined;
          const targetGroupName=d.preview.startsWith('group:')?d.preview.slice(6):undefined;
          const out=d.preview==='out'||d.preview.startsWith('folder:')||d.preview.startsWith('group:');
          if(tool)setDragView({tool,x:e.clientX,y:e.clientY,dx:d.dx,dy:d.dy,width:d.width,height:d.height,out,targetFolderName,targetGroupName});
        }} onPointerCancel={endDrag}
        onLostPointerCapture={e=>{if(e.target===e.currentTarget||!drag.current?.live)endDrag();}}
        onPointerUp={e=>{
          const d=drag.current;
          if(d?.pointer!==e.pointerId)return;
          const near=d.point&&Math.hypot(e.clientX-d.point.x,e.clientY-d.point.y)<=8;
          const to=d.live&&(near&&d.preview||dropZone(e.currentTarget,e.clientX,e.clientY));
          endDrag();
          if(to)move(d.id,to,{x:e.clientX,y:e.clientY});
        }}>
          {items.map(t=><div key={t.id} className="workbench-tool-shell" data-child={t.id} data-over={over===t.id||undefined}>
            {renderItem(t)}
            {over===t.id&&<span className="desk-widget-slot desk-folder-slot" aria-hidden="true"/>}
          </div>)}
        </div>
        {dragView&&<div ref={dragPreviewEl} popover="manual" aria-hidden="true"
          data-releasing={dragView.out||undefined}
          className="workbench-card site-card site-card-neutral workbench-drag-preview desk-folder-drag-preview"
          style={{left:dragView.x+dragView.dx,top:dragView.y+dragView.dy,width:dragView.width,height:dragView.height}}>
          {renderPreview?renderPreview(dragView.tool):<strong>{dragView.tool.title}</strong>}
          {dragView.out&&<span className="desk-folder-release-badge"><ArrowUpRight size={14}/>{dragView.targetFolderName?'移入「'+dragView.targetFolderName+'」':dragView.targetGroupName?'移至「'+dragView.targetGroupName+'」':'松开移出文件夹'}</span>}
        </div>}
      </div>:mode==='release'?<p>「{folder.name}」中的项目将返回桌面。</p>:
        bookmarkCount>0&&<label className="desk-check desk-delete-bookmarks">
          <input type="checkbox" name="deleteBookmarks"/>同时删除书签<span className="desk-delete-count">{bookmarkCount} 个</span>
        </label>}
    </WorkbenchEditor>}
  </div>;
}
