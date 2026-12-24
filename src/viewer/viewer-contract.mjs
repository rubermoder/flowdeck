// iOS may report stale viewport pan after the document has already returned.
export function keyboardViewportTop(top,scroll,lockedScroll,nativePan){return nativePan?Math.min(top,Math.max(0,scroll-lockedScroll)):top;}
// Share one viewport clock across the site bundle and the editor portal bundle.
const keyboardViewportKey=Symbol.for('deskflow.keyboard-viewport');
export function observeKeyboardViewport(win,listener){
 let clock=win[keyboardViewportKey];
 if(!clock){
  const doc=win.document,viewport=win.visualViewport,listeners=new Set();
  const nativePan=/iPhone|iPad|iPod/.test(win.navigator?.userAgent||'')||(win.navigator?.platform==='MacIntel'&&win.navigator?.maxTouchPoints>1);
  let frame=0,layoutWidth=win.innerWidth,layoutHeight=Math.max(win.innerHeight,doc.documentElement.clientHeight),snapshot;
  const sync=()=>{
   frame=0;if(doc.visibilityState==='hidden'||viewport&&(viewport.scale!==1||viewport.width<=0||viewport.height<=0))return;
   if(layoutWidth!==win.innerWidth){layoutWidth=win.innerWidth;layoutHeight=Math.max(win.innerHeight,doc.documentElement.clientHeight);}
   snapshot={width:viewport?.width??win.innerWidth,height:viewport?.height??win.innerHeight,left:viewport?.offsetLeft??0,top:viewport?.offsetTop??0,scrollY:win.scrollY||0,layoutWidth,layoutHeight,nativePan,keyboard:Boolean(viewport&&layoutHeight-viewport.height>120)};
   for(const notify of listeners)notify(snapshot);
  };
  const schedule=event=>{if(nativePan&&event?.type==='scroll'){win.cancelAnimationFrame(frame);sync();}else if(!frame)frame=win.requestAnimationFrame(sync);};
  const queries=[...new Set(['(max-width:700px), (pointer:coarse)','(max-width:780px), (pointer:coarse)'].map(query=>win.matchMedia(query)))];
  const targets=[...queries.map(query=>[query,'change']),[win,'resize'],[win,'scroll'],[win,'pageshow'],[doc,'visibilitychange'],[doc,'focusin'],...(viewport?[[viewport,'resize'],[viewport,'scroll']]:[])];
  for(const [target,type] of targets)target.addEventListener(type,schedule);
  clock=win[keyboardViewportKey]={listeners,sync,get snapshot(){return snapshot},dispose(){win.cancelAnimationFrame(frame);for(const [target,type] of targets)target.removeEventListener(type,schedule);delete win[keyboardViewportKey];}};
  sync();
 }
 clock.listeners.add(listener);if(clock.snapshot)listener(clock.snapshot);
 return()=>{clock.listeners.delete(listener);if(!clock.listeners.size)clock.dispose();};
}
// Fit-to-window is 100%; shared by the original viewer and the AI editor.
export const viewerFitFraction=.8;
export const viewerMotion={duration:220,easing:'cubic-bezier(.22,1,.36,1)'};
export const viewerActionSize=44;
export function clampViewerZoom(value,maximum=5){return Math.max(1,Math.min(maximum,Number(value.toFixed(3))));}
export function wheelViewerZoom(current,delta,maximum=5){return clampViewerZoom(current*Math.exp(-delta*.0085),maximum);}
export function viewerFitSize(width,height,viewportWidth,viewportHeight,availableWidth=viewportWidth,availableHeight=viewportHeight){const scale=Math.min(viewportWidth*viewerFitFraction/width,viewportHeight*viewerFitFraction/height,availableWidth/width,availableHeight/height,1);return {w:Math.max(1,Math.round(width*scale)),h:Math.max(1,Math.round(height*scale))};}
export const viewerActionStyle=`.personal-image-viewer,.pie{--media-image-radius:24px;--media-stage-gutter:24px;--media-stage-rail-space:96px;--control-glass:var(--surface-raised,#fff);--action-hover-bg:color-mix(in srgb,var(--blue,#0868ef) 7%,var(--control-glass));--action-selected-bg:color-mix(in srgb,var(--blue,#0868ef) 12%,var(--control-glass))}.pie :is(.pie-header,.pie-mobile-header,.pie-mobile-action,.pie-mobile-undo)>button,.pie .pie-header button[aria-label^=缩放]{background:var(--control-glass);backdrop-filter:none;-webkit-backdrop-filter:none}.pie :is(.pie-header,.pie-mobile-header,.pie-mobile-action,.pie-mobile-undo)>button:is(:hover,:active):not(:disabled),.pie .pie-header button[aria-label^=缩放]:is(:hover,:active):not(:disabled){background:var(--action-hover-bg)}.personal-image-viewer{--viewer-fit-width:${viewerFitFraction*100}vw;--viewer-fit-height:${viewerFitFraction*100}dvh}@media(min-width:781px) and (pointer:fine){.personal-image-viewer .xh-local-media-preview-actions>button,.pie .pie-header>button{box-sizing:border-box;min-width:44px;width:44px;height:44px;flex:0 0 44px;padding:0;display:grid;place-items:center;border-radius:50%;border:1px solid var(--control-glass-border,#8882);background:var(--control-glass,#ffffffa3);color:var(--ink,var(--dsw-alias-label-primary,#202020));backdrop-filter:none;transition:background 140ms,color 140ms,transform 140ms}.pie .pie-header button[aria-label^=缩放]{height:44px;min-width:44px;width:auto;flex-basis:auto;padding:0 12px;border-radius:24px}.pie .pie-header .pie-share span{display:none}.pie .pie-header>button:is([aria-label=缩小],[aria-label=放大]){display:none}.pie .pie-header>button svg{width:20px;height:20px}.personal-image-viewer .xh-local-media-preview-actions>button:hover:not(:disabled),.pie .pie-header>button:hover:not(:disabled){color:var(--blue,#0868ef);background:var(--action-hover-bg,#eaf1ff);transform:scale(1.05)}}`;

export function viewerZoomOffset(currentZoom,nextZoom,current,origin){const scale=nextZoom/Math.max(.001,currentZoom);return nextZoom<=1?{x:0,y:0}:{x:origin.x-(origin.x-current.x)*scale,y:origin.y-(origin.y-current.y)*scale};}
export function viewerStateAtRect(rect,stage,baseWidth){return {zoom:rect.width/Math.max(1,baseWidth),offset:{x:rect.left+rect.width/2-stage.left-stage.width/2,y:rect.top+rect.height/2-stage.top-stage.height/2}};}
