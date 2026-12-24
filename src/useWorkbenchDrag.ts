import {mobilePageQuery} from './bodyScrollLock';
import {useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject} from 'react';
import type {WidgetPosition} from './workbenchPreferences';

type Item = {kind: 'tool' | 'group'; id: string; group: string; label: string; source: HTMLElement; slots?:Record<string,WidgetPosition>; size?:[number,number]; lift?: {dx:number; dy:number; width:number; height:number}};
type Position = {x: number; y: number};
const CARD_HOLD_MS = 200;
type Gesture = {target?:WorkbenchDrop;pointer: number; origin: Position; point: Position; item: Item; active: boolean; armed: boolean; timer?: number};
export type WorkbenchDrop = {page?:boolean;group: string; card?: string; before?: boolean; center?:boolean; folder?:boolean; merge?:boolean;
  slot?:WidgetPosition; marker?:{left:number;top:number;width:number;height:number}};

// Capture auto-placed neighbours before the lifted tile leaves its cell.
export function gridSlots(area?:HTMLElement|null){
  const slots:Record<string,WidgetPosition>={};
  const grid=area?.querySelector<HTMLElement>(':scope > .workbench-grid');
  const columns=Number(area?.dataset.capacity);
  if(!area||!grid||!columns)return slots;
  const rect=area.getBoundingClientRect(), style=getComputedStyle(grid);
  const pitch=(rect.width+parseFloat(style.columnGap))/columns;
  const step=parseFloat(style.gridAutoRows)+parseFloat(style.rowGap);
  if(!pitch||!step)return slots;
  for(const shell of grid.querySelectorAll<HTMLElement>(':scope > .workbench-tool-shell')){
    const id=shell.querySelector<HTMLElement>('[data-workbench-tool]')?.dataset.workbenchTool;
    const box=shell.getBoundingClientRect();
    if(id&&box.width)slots[id]={columns,column:Math.max(1,Math.round((box.left-rect.left)/pitch)+1),row:Math.max(1,Math.round((box.top-rect.top)/step)+1)};
  }
  return slots;
}

function lift({item,origin}:Gesture){
  item.slots=gridSlots(item.source.closest<HTMLElement>('.workbench-group'));
  const shell=item.source.closest<HTMLElement>('.workbench-tool-shell')??item.source;
  const [columns,rows]=(shell.dataset.size??'1x1').split('x').map(Number);
  item.size=[columns,rows];
  const rect=shell.getBoundingClientRect();
  item.lift={dx:rect.left-origin.x,dy:rect.top-origin.y,width:rect.width,height:rect.height};
}

// Any card can occupy unfilled cells even when it is already last in DOM order.
// Measure the grid itself so the target includes the gaps and follows page zoom.
function cardSlot(area:HTMLElement, item:Item, x:number, y:number):WorkbenchDrop|undefined {
  const grid=area.querySelector<HTMLElement>('.workbench-grid');
  const lift=item.lift;
  if(!grid||!lift)return;
  const rect=area.getBoundingClientRect();
  const top=grid.getBoundingClientRect().top;
  const style=getComputedStyle(grid);
  const gap=parseFloat(style.columnGap),rowGap=parseFloat(style.rowGap);
  const columns=Number(area.dataset.capacity);
  const pitch=(rect.width+gap)/columns,step=parseFloat(style.gridAutoRows)+rowGap;
  if(!pitch||!step||x<rect.left||x>rect.right||y<rect.top||y>Math.max(rect.bottom+step,innerHeight-54))return;
  if(!columns)return;
  const width=Math.min(columns,item.size?.[0]??1),height=item.size?.[1]??1;
  if(!width||width>columns||!height||columns>12)return;
  const col=Math.max(0,Math.min(columns-width,Math.round((x+lift.dx-rect.left)/pitch)));
  const row=Math.min(1999,Math.max(0,Math.round((y+lift.dy-top)/step)));
  const marker={left:col*pitch,top:top-rect.top+row*step,width:width*pitch-gap,height:height*step-rowGap};
  const source=item.slots?.[item.id];
  if(area.dataset.workbenchGroup===item.group&&source?.columns===columns&&source.column===col+1&&source.row===row+1)return;
  return {group:area.dataset.workbenchGroup!,slot:{columns,column:col+1,row:row+1},marker};
}

function targetAt({x, y}: Position, item: Item): WorkbenchDrop | undefined {
  const element = document.elementFromPoint(x, y);
  const group = element?.closest<HTMLElement>('[data-workbench-group]')?.dataset.workbenchGroup;
  const card = item.kind === 'tool' ? element?.closest('.workbench-tool-shell')?.querySelector<HTMLElement>('[data-workbench-tool]') : null;
  if (item.kind==='tool'&&(item.source.dataset.widget||card?.dataset.widget||!card||card.dataset.workbenchTool===item.id)) {
    const area=document.querySelector<HTMLElement>('.workbench-directory .workbench-group');
    if(area&&(!group||element?.closest('.workbench-group'))){
      const result=cardSlot(area,item,x,y);
      // Occupied and vacant cells share the same footprint. Keep logical order
      // for the fallback layout at other screen widths.
      if(!result||!card||card.dataset.workbenchTool===item.id)return result;
      return {...result,card:card.dataset.workbenchTool,before:Boolean(item.source.compareDocumentPosition(card)&Node.DOCUMENT_POSITION_PRECEDING)};
    }
  }
  if (!group) return;
  if (!card || card.dataset.workbenchTool === item.id) return {group,page:!!element?.closest('.desk-dots')};
  const bounds = card.parentElement!.getBoundingClientRect();
  const before = group === item.group
    ? Boolean(item.source.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_PRECEDING)
    : x < bounds.left + bounds.width / 2;
  const folder=card.hasAttribute('data-folder')&&!item.source.hasAttribute('data-folder');
  // A folder accepts the whole tile. Only creating a new folder requires dwelling in the middle.
  const center=!item.source.dataset.widget&&!card.dataset.widget&&(folder||(
    !item.source.hasAttribute('data-folder')&&Math.abs((x-bounds.left)/bounds.width-.5)<.28&&Math.abs((y-bounds.top)/bounds.height-.5)<.32));
  const freeGrid=element?.closest<HTMLElement>('.workbench-group');
  const placement=freeGrid&&!folder&&item.lift?cardSlot(freeGrid,item,bounds.left-item.lift.dx,bounds.top-item.lift.dy):undefined;
  return {...placement,group,card:card.dataset.workbenchTool,before,center,folder};
}

export default function useWorkbenchDrag(directory: RefObject<HTMLDivElement | null>, page:string, drop: (item: Item, target: WorkbenchDrop) => void) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [preview, setPreview] = useState<(Position & {item: Item; target?: WorkbenchDrop}) | null>(null);
  const active = !!preview;
  const [pendingMerge,setMerge]=useState<string>();
  const over=preview?.target?.center?preview.target.card:undefined;
  useEffect(()=>{
    setMerge(undefined);
    if(!over||preview?.target?.folder)return;
    const timer=window.setTimeout(()=>setMerge(over),360);
    return ()=>clearTimeout(timer);
  },[over]);
  const merge=preview?.target?.folder||pendingMerge===over?over:undefined;
  useEffect(() => {
    function cancel(){
      const current=gesture.current;
      if (!current) return;
      window.clearTimeout(current.timer);
      gesture.current=null;
      setPreview(null);
    }
    function onWindowBlur(){
      // The embedded chat may take focus during startup while the page stays active.
      if (document.activeElement instanceof HTMLIFrameElement && document.hasFocus()) return;
      cancel();
    }
    function escape(event: KeyboardEvent){
      if (event.key === 'Escape') cancel();
    }
    window.addEventListener('keydown',escape);
    window.addEventListener('blur',onWindowBlur);
    document.addEventListener('visibilitychange',cancel);
    return () => {
      window.clearTimeout(gesture.current?.timer);
      window.removeEventListener('keydown',escape);
      window.removeEventListener('blur',onWindowBlur);
      document.removeEventListener('visibilitychange',cancel);
    };
  }, [directory]);

  useLayoutEffect(()=>{
    const current=gesture.current;
    if(!current?.active)return;
    current.target=targetAt(current.point,current.item);
    setPreview({...current.point,item:current.item,target:current.target});
  },[page]);

  useEffect(() => {
    if (!active) return;
    let frame: number;
    function scroll() {
      const current = gesture.current;
      if (!current?.active) return;
      const {point, item} = current;
      const top = Math.max(56, document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0);
      const bottom = innerHeight - 52;
      const speed = point.y < top + 36 ? -10 : point.y > bottom ? 10 : 0;
      if (speed) {
        const before=window.scrollY;
        window.scrollBy({top:speed,behavior:'instant'});
        if(before!==window.scrollY){
          current.target=targetAt(point,item);
          setPreview({...point,item,target:current.target});
        }
      }
      frame = requestAnimationFrame(scroll);
    }
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  function finish(event: PointerEvent, commit = false) {
    const current = gesture.current;
    if (current?.pointer !== event.pointerId) return;
    window.clearTimeout(current.timer);
    gesture.current = null;
    setPreview(null);
    if (!current.active) return;
    const shown=current.target;
    const near=Math.hypot(event.clientX-current.point.x,event.clientY-current.point.y)<=8;
    const hit=shown&&near&&event.clientX>=0&&event.clientY>=0&&event.clientX<innerWidth&&event.clientY<innerHeight&&
      directory.current?.querySelector('[data-workbench-group="'+CSS.escape(shown.group)+'"]')
      ?shown:targetAt({x:event.clientX,y:event.clientY},current.item);
    const group=directory.current?.querySelector<HTMLElement>('.workbench-group')?.dataset.workbenchGroup;
    const target=commit&&(hit||(group&&current.item.kind==='tool'&&group!==current.item.group&&event.clientX>=0&&event.clientX<innerWidth&&event.clientY>=0&&event.clientY<innerHeight?{group} as WorkbenchDrop:undefined));
    if(current.item.lift&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const ghost=document.querySelector<HTMLElement>('.workbench-drag-preview')?.cloneNode(true) as HTMLElement|undefined;
      if(ghost){
        ghost.inert=true;
        ghost.classList.add('desk-settling');
        ghost.classList.remove('workbench-drag-preview');
        Object.assign(ghost.style,{pointerEvents:'none',position:'fixed',zIndex:'1000'});
        document.body.appendChild(ghost);
        requestAnimationFrame(()=>{
          const id=target&&target.center&&(target.folder||merge===target.card)?target.card:current.item.id;
          const dest=directory.current?.querySelector<HTMLElement>('.workbench-group [data-workbench-tool="'+CSS.escape(id!)+'"]')
            ??directory.current?.querySelector<HTMLElement>('.workbench-group [data-contains~="'+CSS.escape(current.item.id)+'"]');
          const end=dest?.getBoundingClientRect();
          const from=ghost.getBoundingClientRect();
          const delta=end?'translate('+(end.x-from.x+(end.width-from.width)/2)+'px,'+(end.y-from.y+(end.height-from.height)/2)+'px) ':'';
          ghost.animate([{opacity:.9},{transform:delta+'scale('+(id===current.item.id?1:.35)+')',opacity:0}],
            {duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:205,easing:'cubic-bezier(.2,.82,.35,1)'}).finished.finally(()=>ghost.remove());
        });
      }
    }
    if (target && (target.group !== current.item.group || target.card || target.slot)) drop(current.item,{...target,merge:!!target.center&&(target.folder||merge===target.card)});
  }

  return {
    preview,merge,
    events: {
      onPointerDown(event: PointerEvent) {
        if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
        suppressClick.current = false;
        window.clearTimeout(gesture.current?.timer);
        gesture.current = null;
        setPreview(null);
        if (event.pointerType === 'touch' || matchMedia(mobilePageQuery).matches) return;
        const title = event.target.closest<HTMLElement>('.workbench-group-title');
        const card = event.target.closest<HTMLElement>('[data-workbench-tool]');
        const source = title ?? card;
        const group = source?.closest<HTMLElement>('[data-workbench-group]')?.dataset.workbenchGroup;
        if (!group || !source) return;
        const item: Item = title ? {kind:'group',id:group,group,label:group,source}
          : {kind:'tool',id:source.dataset.workbenchTool!,group,label:source.querySelector('strong')?.textContent??source.dataset.widget??'',source};
        const point = {x:event.clientX,y:event.clientY};
        const current: Gesture = {pointer:event.pointerId,origin:point,point,item,active:false,armed:!!title};
        gesture.current = current;
        if (title) return;
        // Keep receiving release/cancel outside the card, without blocking native scroll.
        source.setPointerCapture(current.pointer);
        current.timer = window.setTimeout(() => {
          if (gesture.current !== current || !source.isConnected || !source.hasPointerCapture(current.pointer)) return;
          lift(current);
          current.armed = true;
          suppressClick.current = true;
          setPreview({...point,item});
        },CARD_HOLD_MS);
      },
      onPointerMove(event: PointerEvent) {
        const current = gesture.current;
        if (current?.pointer !== event.pointerId) return;
        const point = {x:event.clientX,y:event.clientY};
        if (!current.active) {
          const direct=current.item.kind==='tool'&&(event.pointerType==='mouse'||current.item.source.hasAttribute('data-widget'));
          if (Math.hypot(point.x-current.origin.x,point.y-current.origin.y) < (direct?6:12)) return;
          if (direct&&!current.armed) {
            lift(current);
            current.armed=true;
          }
          if (!current.armed) {
            window.clearTimeout(current.timer);
            suppressClick.current = true;
            gesture.current = null;
            return;
          }
          current.active = true;
          window.clearTimeout(current.timer);
          suppressClick.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        current.point = point;
        current.target=targetAt(point,current.item);
        setPreview({...point,item:current.item,target:current.target});
      },
      onPointerUp: (event: PointerEvent) => finish(event,true),
      onPointerCancel: (event: PointerEvent) => finish(event),
      onLostPointerCapture: (event: PointerEvent) => {
        const current = gesture.current;
        if (event.target === event.currentTarget && !event.currentTarget.hasPointerCapture(event.pointerId) || (event.target === current?.item.source && !current.active)) finish(event);
      },
      onClickCapture(event: MouseEvent) {
        if (!event.detail || !suppressClick.current) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}
