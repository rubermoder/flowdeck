// Match the chat viewport without resizing scrollable content.
const timers=new WeakMap<HTMLElement,number>();
function onScroll(event:Event){
  const node=event.target===document?document.documentElement:event.target;
  if(!event.isTrusted||!(node instanceof HTMLElement))return;
  if(!timers.has(node))node.dataset.personalScrolling='true';
  clearTimeout(timers.get(node));
  timers.set(node,window.setTimeout(()=>{
    delete node.dataset.personalScrolling;
    timers.delete(node);
  },600));
}
document.addEventListener('scroll',onScroll,true);
if(import.meta.hot)import.meta.hot.dispose(()=>document.removeEventListener('scroll',onScroll,true));
