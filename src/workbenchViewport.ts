// Measure outside the workbench's scroll container so its own height cannot bias the result.
export function followWorkbenchViewport(){
  const root=document.documentElement;
  const mobile=matchMedia('(max-width:700px), (pointer:coarse)');
  const installed=matchMedia('(display-mode:standalone), (display-mode:fullscreen)');
  const visual=window.visualViewport;
  const fixed=document.createElement('div');
  fixed.style.cssText='position:fixed;inset:0;visibility:hidden;pointer-events:none';
  const dynamic=document.createElement('div');
  dynamic.style.cssText='position:fixed;inset:0 auto auto 0;width:100dvw;height:100dvh;visibility:hidden;pointer-events:none';
  dynamic.dataset.workbenchViewportProbe='';
  const full=dynamic.cloneNode() as HTMLElement;
  delete full.dataset.workbenchViewportProbe;
  full.style.height='100vh';
  document.body.append(fixed,dynamic,full);
  const properties=['--desk-viewport-height','--desk-viewport-width','--desk-fixed-bottom-offset'] as const;
  const reset=()=>properties.forEach(key=>root.style.removeProperty(key));
  let frame=0, settle=0;
  const upperMiddle=(dimensions:number[])=>{
    const sizes=dimensions.filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
    return sizes[Math.floor(sizes.length/2)];
  };
  function sync(){
    frame=0;
    if(document.hidden)return;
    if(!mobile.matches||visual&&Math.abs(visual.scale-1)>.01){reset();return;}
    const iosHome=installed.matches||!!(navigator as Navigator&{standalone?:boolean}).standalone;
    const editing=document.activeElement?.matches('textarea,input:not([type=range]):not([type=checkbox]):not([type=radio]),[contenteditable=true]');
    const css=dynamic.getBoundingClientRect();
    const fixedBox=fixed.getBoundingClientRect();
    // The installed iOS shell may subtract the status area twice from dynamic height.
    const visualHeight=editing?0:visual?.height??0;
    const measured=upperMiddle([css.height,innerHeight,root.clientHeight,visualHeight]);
    const width=upperMiddle([css.width,innerWidth,root.clientWidth,visual?.width??0]);
    if(!measured||!width)return;
    const height=iosHome?Math.max(measured,full.getBoundingClientRect().height):measured;
    apply(properties[0],height,css.height);
    apply(properties[1],width,css.width);
    apply(properties[2],fixedBox.bottom-height,0);
  }
  function apply(property:typeof properties[number],value:number,cssValue:number){
    // When the CSS units agree, let them respond immediately on the next rotation.
    if(Math.abs(value-cssValue)<1)root.style.removeProperty(property);
    else root.style.setProperty(property,value+'px');
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(sync);}
  function restore(){
    schedule();
    clearTimeout(settle);
    settle=window.setTimeout(schedule,450);
  }
  const events:[EventTarget|undefined,string][]=[
    [window,'resize'],[window,'orientationchange'],[window,'pageshow'],[screen.orientation,'change'],
    [visual??undefined,'resize'],[mobile,'change'],[installed,'change'],
    [document,'visibilitychange'],[document,'focusin'],[document,'focusout']
  ];
  for(const [target,name] of events)target?.addEventListener(name,restore);
  const observer=new ResizeObserver(schedule);
  observer.observe(fixed);
  observer.observe(dynamic);
  sync();
  return ()=>{
    for(const [target,name] of events)target?.removeEventListener(name,restore);
    observer.disconnect();
    clearTimeout(settle);
    cancelAnimationFrame(frame);
    fixed.remove();
    dynamic.remove();
    full.remove();
    reset();
  };
}
