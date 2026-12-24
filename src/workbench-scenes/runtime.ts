import {mountArt} from './art';
import {isCanvasSceneId, type CanvasSceneRuntime} from './canvasScenes';

function particles(host: HTMLElement, snow: boolean): CanvasSceneRuntime {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  host.append(canvas);
  const points = Array.from({length:snow ? 145 : 270},()=>({
    x: Math.random(), y:Math.random(), size:Math.random()*.85+.15, phase: Math.random()*6.28,
  }));
  let frame=0, running=false, time=0, previous=0;
  function draw() {
    const {clientWidth:w,clientHeight:h}=host;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#fff';
    for(const {x,y,size,phase} of points) {
      const phaseTime=time*(.4+size)+phase;
      ctx.globalAlpha=snow ? size*.8 : .24+.7*size*(.65+.35*Math.sin(phaseTime));
      ctx.beginPath();
      ctx.arc(snow ? x*w+Math.sin(phaseTime*.5)*22 : (x*w+time*size*2)%w,
        snow ? (y*h+time*size*44)%(h+6)-3 : y*h, size*(snow?2.6:1.45),0,Math.PI*2);
      ctx.fill();
    }
    if (!snow) {
      const progress=time%6;
      if (progress<1.6) {
        const x=w*(.95-.54*progress),y=h*(.12+.34*progress);
        ctx.globalAlpha=.9*Math.sin(progress/1.6*Math.PI);
        const trail=ctx.createLinearGradient(x,y,x+w*.15,y-h*.095);
        trail.addColorStop(0,'white');trail.addColorStop(1,'transparent');
        ctx.strokeStyle=trail;ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w*.15,y-h*.095);ctx.stroke();
      }
    }
  }
  const observer=new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=host;
    const density=Math.min(devicePixelRatio||1,2,Math.sqrt(6000000/Math.max(1,w*h)));
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density);
    canvas.style.width='100%';canvas.style.height='100%';
    ctx.setTransform(density,0,0,density,0,0);draw();
  });
  observer.observe(host);
  function tick(now:number) {
    if(now-previous>31) {
      time+=Math.min(70,now-previous)/1000;previous=now;draw();
    }
    if(running)frame=requestAnimationFrame(tick);
  }
  return {
    setAnimating(next) {
      if(running===next)return;
      running=next;cancelAnimationFrame(frame);
      if(next){previous=performance.now();frame=requestAnimationFrame(tick);}
    },
    dispose(){running=false;cancelAnimationFrame(frame);observer.disconnect();canvas.remove();},
  };
}

/** Load the chosen renderer only. Guard late imports and context failures on rapid switches. */
export function startScene(host: HTMLElement, id:string, fail:()=>void) {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let disposed=false, runtime:CanvasSceneRuntime|undefined;
  function update(){
    const enabled=!document.hidden&&!motion.matches;
    host.dataset.animating=String(enabled);
    runtime?.setAnimating(enabled);
    const video=host.querySelector('video');
    if(video){
      if(enabled)void video.play().catch(e=>{if(!disposed&&e.name!=='AbortError'&&e.name!=='NotAllowedError')fail();});
      else video.pause();
    }
  }
  function failed(){if(!disposed)fail();}
  async function load(){
    if(id.startsWith('art-'))runtime=mountArt(host,Number(id.slice(4)),failed);
    else if(id==='stars'||id==='snow')runtime=particles(host,id==='snow');
    else if(isCanvasSceneId(id)&&id!=='aurora'&&id!=='side-rays'){
      const ready=()=>{if(!disposed)host.dataset.ready='true';};
      if(id==='prism'){
        const {mountPrismScene}=await import('./scenes/prismScene');
        if(!disposed)runtime=mountPrismScene(host,failed,ready);
      }else{
        const {mountGradientScene}=await import('./scenes/gradientScene');
        if(!disposed)runtime=mountGradientScene(host,id,failed,ready);
      }
    }
    if(!disposed)update();
  }
  document.addEventListener('visibilitychange',update);
  motion.addEventListener('change',update);
  // Discard superseded mounts before creating a renderer or fetching its document.
  queueMicrotask(()=>{if(!disposed)void load().catch(failed);});
  return ()=>{
    disposed=true;
    document.removeEventListener('visibilitychange',update);
    motion.removeEventListener('change',update);
    runtime?.dispose();
  };
}
