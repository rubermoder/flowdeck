import {settingsPath} from '../workbenchPreferences';
import type {CanvasSceneRuntime} from './canvasScenes';

function effectPath(id:number) {
  return settingsPath+'/effects/io-fx'+String(id).padStart(2,'0');
}

export function artPoster(id:string) {
  return effectPath(Number(id.slice(4)))+'.png';
}

// A scene is a complete document. Keep it in an opaque origin with no network
// access. Its scripts and images are packaged alongside it as data URLs.
const policy="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

// Several original scenes use fixed CSS pixels for their subjects or particle
// spacing. Keep a stable composition on large displays, preserving aspect ratio.
const sceneHeights:Record<number,number>={
  1:480,2:480,3:420,4:440,5:380,6:550,7:480,8:460,9:360,10:470,11:380,12:300,15:380,16:450,17:340,
};

// Only inside the isolated legacy documents. Keep physics and pointer coordinates
// in logical pixels while allocating the bitmap at the displayed resolution.
function canvasDensity(scale:number,id:number) {
  return `<script>(()=>{
    const density=${scale};
    const proto=HTMLCanvasElement.prototype;
    const get=proto.getContext;
    const ready=new WeakSet();
    proto.getContext=function(type,...args){
      const ctx=get.call(this,type,...args);
      if(!ctx||type!=='2d'||ready.has(this))return ctx;
      ready.add(this);
      const logical={width:this.width,height:this.height};
      const nativeSize=['width','height'].map(key=>Object.getOwnPropertyDescriptor(proto,key));
      const resize=()=>{
        const {width:w,height:h}=logical;
        const ratio=Math.max(1,Math.min(density,Math.sqrt(4800000/Math.max(1,w*h)),8192/Math.max(w,h)));
        for(const [i,key] of ['width','height'].entries()){
          const pixels=Math.round(logical[key]*ratio);
          if(nativeSize[i].get.call(this)!==pixels)nativeSize[i].set.call(this,pixels);
          if(${id}!==15)this.style[key]=logical[key]+'px';
        }
        ctx.setTransform(ratio,0,0,ratio,0,0);
      };
      for(const key of ['width','height']){
        Object.defineProperty(this,key,{get:()=>logical[key],set:n=>{logical[key]=Math.max(0,Math.floor(n)||0);resize()}});
      }
      const set=this.setAttribute;
      this.setAttribute=(key,v)=>{
        if(key==='width'||key==='height')this[key]=v;
        else set.call(this,key,v);
      };
      const draw=ctx.drawImage.bind(ctx);
      ctx.drawImage=(image,...args)=>ready.has(image)&&args.length===2
        ?draw(image,...args,image.width,image.height):draw(image,...args);
      resize();
      return ctx;
    };
  })()</script>`;
}

// Let the original mouse-driven particles follow the pointer without making
// the iframe a click target. No keys, clicks, form data or DOM references.
const pointerBridge=`<script>
addEventListener('message',({source,data})=>{
  if(source!==parent||data?.type!=='scene-pointer')return;
  const canvas=document.querySelector('canvas');
  if(!canvas)return;
  const x=data.x*innerWidth,y=data.y*innerHeight;
  const rect=canvas.getBoundingClientRect();
  const inside=x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;
  canvas.dispatchEvent(new MouseEvent(inside?'mousemove':'mouseleave',{clientX:x,clientY:y,bubbles:inside}));
});
</script>`;

export function mountArt(host:HTMLElement,id:number,fail:()=>void):CanvasSceneRuntime {
  const controller=new AbortController();
  let frame:HTMLIFrameElement|undefined;
  let source:Promise<string>|undefined;
  let active=false;

  let resizeTimer=0;
  let html='';
  const interactive=[3,4,6,17].includes(id);
  function pointer(e:PointerEvent){
    if(!frame?.contentWindow||e.pointerType!=='mouse')return;
    const rect=frame.getBoundingClientRect();
    frame.contentWindow.postMessage({type:'scene-pointer',
      x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height},'*');
  }
  function size(w:number,h:number){
    const scale=Math.max(1,Math.min(h/(sceneHeights[id]??h),w/390));
    const fit=id===6?Math.min(w,h)/550:scale;
    return {width:Math.round(w/fit),height:Math.round(h/fit)};
  }
  const observer=new ResizeObserver(()=>{
    if(!active)return;
    const {clientWidth:w,clientHeight:h}=host;
    if(!w||!h)return;
    if(!frame)return mount();
    // While resizing, keep the existing frame painted. Reinitialize only after
    // the viewport settles: some of the bundled canvases measure just once.
    frame.style.transform='scale('+w/frame.offsetWidth+','+h/frame.offsetHeight+')';
    clearTimeout(resizeTimer);
    const {width,height}=size(w,h);
    if(width!==frame.offsetWidth||height!==frame.offsetHeight)resizeTimer=window.setTimeout(mount,180);
  });

  function mount(){
    if(!active)return;
    const {clientWidth:w,clientHeight:h}=host;
    if(!w||!h)return;
    const {width,height}=size(w,h);
    const next=document.createElement('iframe');
    next.sandbox.add('allow-scripts');
    next.tabIndex=-1;
    next.title='动态壁纸';
    next.referrerPolicy='no-referrer';
    next.style.width=width+'px';
    next.style.height=height+'px';
    next.style.transformOrigin='top left';
    next.style.transform='scale('+w/width+','+h/height+')';
    frame?.remove();
    frame=next;
    host.append(next);
    // Establish a nonzero browsing viewport before any synchronous canvas setup.
    void next.offsetWidth;
    const density=Math.max(1,w/width*Math.min(2,window.devicePixelRatio||1));
    next.srcdoc=html.replace('<!--density-->',()=>density>1?canvasDensity(density,id):'');
  }

  async function load(){
    const response=await fetch(effectPath(id)+'.html',{signal:controller.signal,mode:'same-origin'});
    if(!response.ok||!response.headers.get('content-type')?.startsWith('text/plain'))throw Error('Unavailable scene');
    const html=await response.text();
    if(!html.includes('<head>'))throw Error('Invalid scene');
    const fit=id===12?'<style>body canvas,body #vignette{height:100vh}</style>':'';
    return html.replace('<head>',()=>'<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+fit+'<!--density-->'+(interactive?pointerBridge:''));
  }

  function stop(){
    active=false;
    observer.disconnect();
    window.removeEventListener('pointermove',pointer);
    clearTimeout(resizeTimer);
    frame?.remove();
    frame=undefined;
  }

  return {
    setAnimating(enabled){
      if(!enabled)return stop();
      if(active)return;
      active=true;
      source??=load();
      void source.then(documentSource=>{
        if(!active||frame)return;
        html=documentSource;
        if(interactive)window.addEventListener('pointermove',pointer,{passive:true});
        observer.observe(host);
        mount();
      }).catch(()=>{
        source=undefined;
        if(active&&!controller.signal.aborted)fail();
      });
    },
    dispose(){
      stop();
      controller.abort();
    },
  };
}
