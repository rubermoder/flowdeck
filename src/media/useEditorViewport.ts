import {useLayoutEffect,type RefObject} from 'react';

// Fit editing controls above the keyboard while the native dialog backdrop still covers the page.
export default function useEditorViewport(ref:RefObject<HTMLDialogElement|null>){
 useLayoutEffect(()=>{
  const element=ref.current!,viewport=window.visualViewport,mobile=matchMedia('(max-width:700px), (max-height:500px) and (pointer:coarse)'),touch=matchMedia('(pointer:coarse)');
  let frame=0,lastHeight=0,focused:Element|null=null;
  const sync=()=>{
   frame=0;if(document.visibilityState!=='visible'||viewport&&(viewport.scale!==1||viewport.height<=0||viewport.width<=0))return;
   const height=Math.round(viewport?.height??innerHeight),keyboard=touch.matches&&innerHeight-height>120;
   element.dataset.short=String(height<=600);
   element.toggleAttribute('data-viewport-fitted',mobile.matches||keyboard);
   element.style.setProperty('--editor-viewport-height',`${height}px`);
   element.style.setProperty('--editor-viewport-top',`${viewport?.offsetTop??0}px`);
   element.style.setProperty('--editor-viewport-left',`${viewport?.offsetLeft??0}px`);
   element.style.setProperty('--editor-viewport-width',`${viewport?.width??innerWidth}px`);
   const input=document.activeElement,body=element.querySelector<HTMLElement>('.page-media-editor-body');
   if(body&&input instanceof HTMLElement&&body.contains(input)&&input.matches('input:not([type=checkbox],[type=radio],[type=file]),textarea,select')&&(input!==focused||height<lastHeight)){
    const area=body.getBoundingClientRect(),field=input.getBoundingClientRect(),start=area.top+12,end=area.bottom-12;
    const delta=field.top<start?field.top-start:field.bottom>end?Math.min(field.bottom-end,field.top-start):0;
    if(Math.abs(delta)>1)body.scrollBy({top:delta,behavior:'instant'});
   }
   lastHeight=height;focused=input;
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
  const focus=(event:PointerEvent)=>{const input=event.target;if(event.pointerType==='touch'&&input instanceof HTMLElement&&input!==document.activeElement&&input.matches('textarea,input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=button],[type=submit])')){event.preventDefault();input.focus({preventScroll:true});}};
  sync();schedule();viewport?.addEventListener('resize',schedule);viewport?.addEventListener('scroll',schedule);window.addEventListener('resize',schedule);window.addEventListener('pageshow',schedule);document.addEventListener('visibilitychange',schedule);element.addEventListener('focusin',schedule);element.addEventListener('pointerdown',focus);
  return()=>{cancelAnimationFrame(frame);viewport?.removeEventListener('resize',schedule);viewport?.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);window.removeEventListener('pageshow',schedule);document.removeEventListener('visibilitychange',schedule);element.removeEventListener('focusin',schedule);element.removeEventListener('pointerdown',focus);};
 },[ref]);
}
