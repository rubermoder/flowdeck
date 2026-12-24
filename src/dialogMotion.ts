import {flushSync} from 'react-dom';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const resting={opacity:1,translate:'0 0',scale:'1'};
const easing='cubic-bezier(.2,.8,.25,1)';

export function enterDialog(node:HTMLDialogElement,origin?:Keyframe){
 if(reduced())return;
 const sheet=node.hasAttribute('data-viewport-fitted');
 node.animate([origin??{opacity:0,translate:sheet?'0 36px':'0 14px',scale:sheet?'1':'.98'},resting],
   {id:'dialog-enter',duration:origin?285:220,easing});
}

export function leaveDialog(node:HTMLDialogElement,close:()=>void,origin?:()=>Keyframe|undefined){
 if(node.dataset.closing)return;
 if(reduced()){close();return;}
 // A second input may arrive before entry, or a drag, has finished.
 const style=getComputedStyle(node);
 const from={opacity:style.opacity,translate:style.translate,scale:style.scale};
 const shade=getComputedStyle(node,'::backdrop').opacity;
 const sheet=node.hasAttribute('data-viewport-fitted');
 const dy=parseFloat(from.translate.split(' ')[1])||0;
 node.getAnimations().find(a=>a.id==='dialog-enter')?.cancel();
 const to=origin?.()??{opacity:0,translate:'0 '+(Math.max(0,dy)+(sheet?36:14))+'px',scale:sheet?'1':'.98'};
 node.style.setProperty('--dialog-shade-from',shade);
 node.dataset.closing='true';
 const exit=node.animate([from,to],{duration:180,easing:'cubic-bezier(.32,0,.4,1)',fill:'forwards'});
 exit.onfinish=()=>{
  if(!node.isConnected)return;
  // Commit before removing the final frame. A guarded close can keep the dialog open.
  flushSync(close);
  if(!node.isConnected)return;
  exit.cancel();
  delete node.dataset.closing;
  node.style.removeProperty('--dialog-shade-from');
 };
}
