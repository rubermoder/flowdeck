import {flushSync} from 'react-dom';
import brushUrl from './assets/brushstroke-theme.png';

let brush:HTMLImageElement|undefined,brushReady=false;
export function prepareAppearanceTransition(){
 const network=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
 if(network?.saveData||network?.effectiveType?.includes('2g'))return;
 if(brush||!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 brush=new Image();brush.fetchPriority='low';brush.src=brushUrl;
 void brush.decode().then(()=>{brushReady=true;}).catch(()=>{});
}

let active:ReturnType<Document['startViewTransition']>|undefined;
let selection=0;
export function finishAppearanceTransition(){
 active?.skipTransition();active=undefined;
 delete document.documentElement.dataset.appearanceTransition;
}
window.addEventListener('resize',finishAppearanceTransition);
window.addEventListener('pagehide',finishAppearanceTransition);
document.addEventListener('visibilitychange',finishAppearanceTransition);

export function transitionAppearance(update:()=>void,changed:boolean){
 finishAppearanceTransition();const current=++selection;
 const commit=()=>{if(current===selection)flushSync(update);};
 if(!changed||matchMedia('(prefers-reduced-motion: reduce)').matches||!document.startViewTransition||!brushReady||document.documentElement.dataset.pageTransition){commit();return;}
 const root=document.documentElement;
 root.style.setProperty('--appearance-brush-size',`${innerWidth*32}px ${innerHeight}px`);
 root.style.setProperty('--appearance-brush-end',`${-innerWidth*31}px 0px`);
 root.dataset.appearanceTransition='brush';
 try{
  const next=document.startViewTransition(commit);active=next;
  void next.finished.catch(()=>{}).finally(()=>{if(active===next)finishAppearanceTransition();});
 }catch{finishAppearanceTransition();commit();}
}
