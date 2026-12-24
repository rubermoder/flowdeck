import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Settings,Plus} from 'lucide-react';

export function Clock({seconds}:{seconds:boolean}){
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    let timer:number;
    function tick(){
      clearTimeout(timer);
      if(document.hidden)return;
      setNow(new Date());
      const unit=seconds?1000:60000;
      timer=window.setTimeout(tick,unit-Date.now()%unit);
    }
    tick();document.addEventListener('visibilitychange',tick);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',tick);};
  },[seconds]);
  const label=now.toTimeString().slice(0,seconds?8:5);
  return <time className="desk-clock" dateTime={label} aria-label={label}>{[...label].map((char,i)=>
    <span key={i} className={char===':'?'desk-colon':undefined} aria-hidden="true">{char}</span>)}</time>;
}

export type PagePreviewItem={
  id:string;
  kind:'tool'|'folder'|'widget';
  title:string;
  icon?:string;
  folderIcons?:string[];
  widgetKind?:string;
  col?:number;
  row?:number;
  colSpan:number;
  rowSpan:number;
};

export type PagePreview={
  name:string;
  count:number;
  columns:number;
  items:PagePreviewItem[];
};

export function PagePreviewStage({preview,backdrop}:{preview?:PagePreview;backdrop?:string}){
  const cols=Math.max(4,Math.min(7,preview?.columns||7));
  const items=(preview?.items??[]).slice(0,21);
  return <div className="desk-overview-stage" aria-hidden="true" style={backdrop?{'--desk-stage-bg':backdrop} as React.CSSProperties:undefined}>
    <div className="desk-overview-bar"><span/></div>
    {items.length>0?<div className="desk-overview-grid" style={{'--mini-cols':cols} as React.CSSProperties}>
      {items.map(item=>{
        const style:React.CSSProperties={
          gridColumn:item.col?`${Math.min(item.col,cols)} / span ${Math.min(item.colSpan,cols)}`:`span ${Math.min(item.colSpan,cols)}`,
          gridRow:item.row?`${Math.min(item.row,4)} / span ${Math.min(item.rowSpan,4)}`:`span ${Math.min(item.rowSpan,4)}`,
        };
        if(item.kind==='widget'){
          const kind=item.widgetKind;
          return <div key={item.id} className="desk-mini-tile desk-mini-widget" data-kind={kind} style={style}>
            <span className="desk-mini-whead">{kind||'组件'}</span>
            {kind==='日历'?<div className="desk-mini-cal">{Array.from({length:14},(_,i)=><i key={i} data-hi={i===5||i===9||undefined}/>)}</div>:
             kind==='设备状态'?<div className="desk-mini-bars"><span style={{width:'72%'}}/><span style={{width:'54%'}}/><span style={{width:'84%'}}/></div>:
             <div className="desk-mini-checks"><span><i/><b/></span><span><i data-done="true"/><b/></span><span><i/><b/></span></div>}
          </div>;
        }
        if(item.kind==='folder'){
          const icons=(item.folderIcons??[]).slice(0,4);
          return <div key={item.id} className="desk-mini-tile desk-mini-folder" style={style}>
            {icons.length>0?icons.map((src,i)=><img key={i} src={src} alt="" loading="lazy" decoding="async"/>):<span className="desk-mini-dot"/>}
          </div>;
        }
        return <div key={item.id} className="desk-mini-tile desk-mini-tool" style={style}>
          {item.icon?<img src={item.icon} alt="" loading="lazy" decoding="async"/>:<span className="desk-mini-dot"/>}
          <span className="desk-mini-lines"><i/><i/></span>
        </div>;
      })}
    </div>:<div className="desk-overview-empty">空页面</div>}
  </div>;
}

export function PageDots({names,current,choose,dragging,target,add,reorder,menu,previews}:{menu:(name:string,x:number,y:number)=>void;reorder:(from:string,to:string)=>void;names:string[];current:string;choose:(name:string,direction?:number)=>void;
  dragging:boolean;target?:string;add?:()=>void;previews?:PagePreview[]}){
  const index=names.indexOf(current);
  const setOverviewFlag=(open:boolean)=>{
    if(open)document.body.dataset.deskOverviewOpen='true';
    else delete document.body.dataset.deskOverviewOpen;
  };
  const context=(name:string)=>(event:React.MouseEvent)=>{
    event.preventDefault();event.stopPropagation();
    clearDismiss();
    overview.current?.hidePopover?.();
    setOverviewFlag(false);
    menu(name,event.clientX,event.clientY);
  };
  const dots=useRef<HTMLDivElement>(null);
  const strip=useRef<HTMLDivElement>(null);
  const source=useRef('');
  const [drop,setDrop]=useState('');
  const [edges,setEdges]=useState<{left:boolean;right:boolean}>({left:false,right:false});
  const dismissTimer=useRef(0);
  function syncEdges(){
    const el=strip.current;
    if(!el)return;
    const max=el.scrollWidth-el.clientWidth;
    if(max<=2){setEdges(prev=>prev.left||prev.right?{left:false,right:false}:prev);return;}
    const left=el.scrollLeft>6;
    const right=el.scrollLeft<max-6;
    setEdges(prev=>prev.left===left&&prev.right===right?prev:{left,right});
  }
  function nudgeStrip(dir:-1|1){
    const el=strip.current;
    if(!el)return;
    el.scrollBy({left:dir*Math.max(260,el.clientWidth*0.52),behavior:'smooth'});
  }
  function clearDismiss(){
    if(dismissTimer.current){
      window.clearTimeout(dismissTimer.current);
      dismissTimer.current=0;
    }
  }
  function endSort(){
    source.current='';
    setDrop('');
    requestAnimationFrame(scheduleDismiss);
  }
  const overview=useRef<HTMLDivElement>(null);
  // The wallpaper isolates the whole desk below the fixed chat panel.
  // Only the temporary page chooser should escape that stacking context.
  function reveal(){
    clearDismiss();
    const menu=overview.current,row=dots.current;
    if(!menu?.showPopover||!row||!matchMedia('(hover:hover) and (min-width:901px)').matches)return;
    const wasOpen=menu.matches(':popover-open');
    menu.style.bottom=(window.innerHeight-row.getBoundingClientRect().top+12)+'px';
    if(!wasOpen)menu.showPopover();
    setOverviewFlag(true);
    requestAnimationFrame(()=>{
      const el=strip.current;
      if(!el)return;
      if(!wasOpen){
        const active=el.querySelector<HTMLElement>('.desk-overview-card[aria-current="page"]');
        if(active){
          const target=active.offsetLeft-(el.clientWidth-active.offsetWidth)/2;
          el.scrollLeft=Math.max(0,Math.min(el.scrollWidth-el.clientWidth,target));
        }
      }
      syncEdges();
    });
  }
  useEffect(()=>{
    const el=strip.current;
    if(!el)return;
    const onWheel=(e:WheelEvent)=>{
      if(el.scrollWidth<=el.clientWidth+2)return;
      if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){
        e.preventDefault();
        el.scrollLeft+=e.deltaY*1.15;
        syncEdges();
      }
    };
    el.addEventListener('wheel',onWheel,{passive:false});
    return ()=>el.removeEventListener('wheel',onWheel);
  },[dragging,names.length]);
  function dismissNow(){
    clearDismiss();
    const menu=overview.current;
    if(!source.current&&menu?.hidePopover&&!menu.matches(':hover')&&!dots.current?.matches(':hover,:has(:focus-visible)')){
      if(menu.matches(':popover-open'))menu.hidePopover();
      setOverviewFlag(false);
    }
  }
  function scheduleDismiss(){
    clearDismiss();
    dismissTimer.current=window.setTimeout(dismissNow,180);
  }
  useEffect(()=>()=>{clearDismiss();setOverviewFlag(false);},[]);
  useEffect(()=>{if(dragging)setOverviewFlag(false);},[dragging]);
  useEffect(()=>{
    const row=dots.current;
    if(!row||dragging)return;
    const selected=row.children[index] as HTMLElement|undefined;
    if(!selected)return;
    const center=()=>{
      if(row.scrollWidth<=row.clientWidth)return;
      const delta=selected.getBoundingClientRect().left-row.getBoundingClientRect().left;
      row.scrollLeft+=delta+(selected.offsetWidth-row.clientWidth)/2;
    };
    const observer=new ResizeObserver(center);
    observer.observe(row);
    return ()=>observer.disconnect();
  },[index,dragging,names.length]);
  if(names.length<2&&!add)return null;
  const previewByName=new Map((previews??[]).map(p=>[p.name,p]));
  const pickPage=(name:string)=>{
    const nextIndex=names.indexOf(name);
    const dir=nextIndex===index?0:nextIndex>index?1:-1;
    choose(name,dir||undefined);
  };
  return <nav className="desk-pages" aria-label="工作台分类" data-choosing={dragging} onMouseLeave={scheduleDismiss}>
    {names.length>1&&<button type="button" className="desk-edge desk-prev" aria-label="上一分类" onClick={()=>choose(names[(index+names.length-1)%names.length],-1)}><ChevronLeft size={36} strokeWidth={1.6}/></button>}
    {!dragging&&<div ref={overview} popover="manual" className="desk-overview" data-sorting={!!source.current}
      onMouseEnter={clearDismiss}
      onMouseLeave={scheduleDismiss}
      onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setDrop('');}}
      onDragOver={e=>{
        if(!source.current||!drop)return;
        e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
      }}
      onDrop={e=>{
        if(!source.current||!drop)return;
        e.preventDefault();e.stopPropagation();
        if(source.current!==drop)reorder(source.current,drop);
        endSort();
      }}
      onDragEnd={endSort}>
      <div className="desk-overview-shell" data-fade={edges.left&&edges.right?'both':edges.left?'left':edges.right?'right':'none'}>
        {edges.left&&<button type="button" className="desk-overview-nav desk-overview-nav-prev" tabIndex={-1} aria-label="向左查看更多分页"
          onClick={e=>{e.stopPropagation();nudgeStrip(-1);}}><ChevronLeft size={18} strokeWidth={2.1}/></button>}
        <div ref={strip} className="desk-overview-strip" onScroll={syncEdges}>
      {names.map(name=>{
        const pv=previewByName.get(name);
        const active=name===current;
        return <button type="button" key={name} className="desk-overview-card" tabIndex={-1} aria-hidden="true"
          aria-current={active?'page':undefined}
          onContextMenu={context(name)} draggable={names.length>1} title={`${name} · 点击切换，拖动排序，右键管理`}
          data-insert={drop===name&&source.current&&name!==source.current?(names.indexOf(source.current)<names.indexOf(name)?'after':'before'):undefined}
          onDragStart={e=>{
            e.stopPropagation();
            e.dataTransfer.effectAllowed='move';
            e.dataTransfer.setData('application/x-desk-page',name);
            source.current=name;setDrop(name);
          }}
          onDragOver={e=>{
            if(!source.current)return;
            e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setDrop(name);
          }}
          onDrop={e=>{
            if(!source.current)return;
            e.preventDefault();e.stopPropagation();
            reorder(source.current,name);endSort();
          }}
          onClick={()=>pickPage(name)}>
          <PagePreviewStage preview={pv}/>
          <div className="desk-overview-meta">
            <span className="desk-overview-title">{active&&<i className="desk-overview-active-dot"/>}{name}</span>
            {pv&&<span className="desk-overview-count">{pv.count}</span>}
          </div>
        </button>;
      })}
      {add&&<button type="button" className="desk-overview-card desk-overview-add" tabIndex={-1} aria-hidden="true" title="新增页面"
        onClick={()=>{clearDismiss();overview.current?.hidePopover?.();setOverviewFlag(false);add();}}>
        <div className="desk-overview-stage desk-overview-stage-add"><Plus size={22} strokeWidth={1.8}/></div>
        <div className="desk-overview-meta"><span className="desk-overview-title">新建页面</span></div>
      </button>}
        </div>
        {edges.right&&<button type="button" className="desk-overview-nav desk-overview-nav-next" tabIndex={-1} aria-label="向右查看更多分页"
          onClick={e=>{e.stopPropagation();nudgeStrip(1);}}><ChevronRight size={18} strokeWidth={2.1}/></button>}
      </div>
    </div>}
    <div ref={dots} className="desk-dots" onMouseEnter={reveal} onFocus={reveal} onBlur={scheduleDismiss}>
      {names.map(name=><button type="button" key={name} onContextMenu={context(name)} aria-label={name}
        aria-current={name===current?'page':undefined} data-workbench-group={name}
        data-drop-target={target===name||undefined} onClick={()=>pickPage(name)}>{dragging&&<PagePreviewStage preview={previewByName.get(name)}/>}<span>{name}</span></button>)}
    </div>
    {add&&!dragging&&<button type="button" className="desk-add" onMouseEnter={reveal} aria-label="新增页面" title="新增页面" onClick={add}><Plus size={17}/></button>}
    {names.length>1&&<button type="button" className="desk-edge desk-next" aria-label="下一分类" onClick={()=>choose(names[(index+1)%names.length],1)}><ChevronRight size={36} strokeWidth={1.6}/></button>}
  </nav>;
}

export function DeskSettings({open}:{open:()=>void}) {
  return <button type="button" className="desk-settings" aria-label="工作台设置" title="工作台设置" onClick={open}>
    <Settings size={25} strokeWidth={1.8}/>
  </button>;
}
