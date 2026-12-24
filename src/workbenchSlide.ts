import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react';

type Slide={speed?:number;peer:string;direction:number;offset:number;phase:'follow'|'turn'|'home'};
export function useDeskPages(names:string[],current:string,select:(name:string)=>void,held:boolean){
  const [slide,setSlide]=useState<Slide>();
  const visited=useRef(new Set<string>());
  const pages=names.filter(name=>name===current||name===slide?.peer||visited.current.has(name));
  useLayoutEffect(()=>{
    for(const name of visited.current)if(!names.includes(name))visited.current.delete(name);
    if(current)visited.current.add(current);
  },[current,names]);
  const start=useRef<{x:number;y:number;time:number;pointer:number;el:HTMLElement;moving:boolean;slide?:Omit<Slide,'phase'>}|undefined>(undefined);
  const prevent=useRef(false);
  const track=useRef<HTMLDivElement>(null);
  const peer=(step:number)=>names[(names.indexOf(current)+step+names.length)%names.length];
  function choose(name:string,direction=Math.sign(names.indexOf(name)-names.indexOf(current)),offset=0,speed=0){
    start.current=undefined;
    if(current&&name!==current&&names.includes(name)&&names.includes(current)&&!held)
      setSlide({peer:current,direction,offset,speed,phase:'turn'});
    else setSlide(undefined);
    select(name);
    const surface=track.current?.closest('#site-content');
    if(surface?.scrollTop)surface.scrollTop=0;
    if(window.scrollY>0)window.scrollTo({top:0,behavior:'instant'});
  }
  function turn(step:number){
    if(!held&&names.length>1)choose(peer(step),step);
  }
  // High-resolution trackpads emit many small deltas and a long inertia tail.
  // Keep one latch per gesture, independent of keyboard focus and React renders.
  const wheel=useRef({time:0,sum:0,fired:false,last:0});
  useLayoutEffect(()=>{
    function scroll(e:WheelEvent){
      if(held||names.length<2||e.ctrlKey||e.shiftKey||e.defaultPrevented||!(e.target instanceof Element)||
        !e.target.closest('.workbench-page,.site-header')||e.target.closest('dialog,[popover],input,textarea,select,[contenteditable=true],.desk-dots,.desk-search')||
        document.querySelector('dialog[open],.workbench-tool-menu:popover-open'))return;
      const dx=e.deltaX*(e.deltaMode===1?16:e.deltaMode===2?innerWidth:1);
      if(!dx||Math.abs(e.deltaX)<1.25*Math.abs(e.deltaY))return;
      if(e.cancelable)e.preventDefault();
      const g=wheel.current,now=performance.now();
      if(now-g.time>145||dx*g.sum<0||(g.fired&&Math.abs(g.last)<4&&Math.abs(dx)>12)){
        g.sum=0;g.fired=false;
      }
      g.last=dx;g.time=now;g.sum+=dx;
      if(!g.fired&&Math.abs(g.sum)>=26){g.fired=true;turn(Math.sign(g.sum));}
    }
    window.addEventListener('wheel',scroll,{passive:false});
    return ()=>window.removeEventListener('wheel',scroll);
  });
  useLayoutEffect(()=>{
    const el=track.current;
    if(!el||slide?.phase==='follow')return;
    el.style.removeProperty('transform');
    if(!slide)return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){setSlide(undefined);return;}
    const dx=slide.offset+(slide.phase==='turn'?slide.direction*innerWidth:0);
    const duration=slide.phase==='turn'?Math.max(185,395-120*Math.abs(slide.offset)/innerWidth-70*Math.min(1.4,slide.speed??0)):220;
    const animation=el.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0px)'}],
      {duration,easing:'cubic-bezier(.2,.79,.25,1)'});
    const heading=slide.phase==='turn'?document.querySelector('.desk-category h1')?.animate([
      {translate:slide.direction*22+'px 0',opacity:.25},{translate:'0 0',opacity:1}],{duration:Math.min(305,duration),easing:'ease-out'}):null;
    animation.onfinish=()=>setSlide(undefined);
    return ()=>{animation.onfinish=null;animation.cancel();heading?.cancel();};
  },[slide]);
  function finish(event:PointerEvent,cancel=false){
    const s=start.current;
    if(!s||s.pointer!==event.pointerId)return;
    start.current=undefined;
    const cur=s.slide;
    if(!s.moving||!cur)return;
    const distance=Math.abs(cur.offset);
    if(!cancel&&(distance>Math.min(86,innerWidth*.15)||distance>32&&distance/(performance.now()-s.time)>.55))
      choose(cur.peer,cur.direction,cur.offset,distance/Math.max(1,performance.now()-s.time));
    else setSlide({...cur,phase:'home'});
  }
  return {choose,turn,slide,track,pages,events:{
    onPointerDown(e:PointerEvent){
      prevent.current=false;
      if(!e.isPrimary||e.button!==0||names.length<2||!(e.target instanceof Element)||
        e.target.closest('form,dialog,[popover],.desk-search,.desk-pages,.workbench-group-title,.workbench-tool-menu'))return;
      if(e.pointerType==='touch'){
        if(e.target.closest('input,textarea,select,[contenteditable="true"],[role="slider"]'))return;
        for(let el:Element|null=e.target;el&&el!==e.currentTarget;el=el.parentElement){
          if(el.scrollWidth>el.clientWidth+4){
            const ox=getComputedStyle(el).overflowX;
            if(ox==='auto'||ox==='scroll')return;
          }
        }
      }else{
        if(e.target.closest('[data-workbench-tool],button:not(.desk-folder),[data-widget]'))return;
      }
      start.current={time:performance.now(),x:e.clientX,y:e.clientY,pointer:e.pointerId,el:e.currentTarget as HTMLElement,moving:false};
    },
    onPointerMove(e:PointerEvent){
      const s=start.current;
      if(!s||s.pointer!==e.pointerId)return;
      if(held){start.current=undefined;if(s.moving)setSlide(undefined);return;}
      const dx=e.clientX-s.x,dy=e.clientY-s.y;
      if(!s.moving){
        const touch=e.pointerType==='touch';
        const ratio=touch?1.6:1.35;
        const maxDy=touch?8:10;
        const minDx=touch?20:12;
        if(Math.abs(dy)>maxDy&&Math.abs(dx)<Math.abs(dy)*ratio){start.current=undefined;return;}
        if(Math.abs(dx)<minDx||(touch&&Math.abs(dx)<Math.abs(dy)*ratio))return;
        s.moving=true;
        try{s.el.setPointerCapture(e.pointerId);}catch{}
        prevent.current=true;
      }
      const direction=dx<0?1:-1;
      const next={peer:peer(direction),direction,offset:Math.max(-innerWidth,Math.min(innerWidth,dx))};
      // Only switching sides changes the companion grid. Movement only translates the track.
      if(s.slide?.direction!==direction)setSlide({...next,phase:'follow'});
      s.slide=next;
      if(track.current)track.current.style.transform='translate3d('+next.offset+'px,0,0)';
    },
    onPointerUp:(e:PointerEvent)=>finish(e),onPointerCancel:(e:PointerEvent)=>finish(e,true),
    onClickCapture(e:React.MouseEvent){if(prevent.current&&e.detail){prevent.current=false;e.preventDefault();e.stopPropagation();}},
  }};
}
