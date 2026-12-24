export const mobilePageQuery='(max-width:700px), (pointer:coarse)';

let count=0,previous='',priority='';

/** Nested panels may unmount in either order; only the final owner restores scroll. */
export function acquireBodyScrollLock(){
 const body=document.body;
 if(count===0){previous=body.style.getPropertyValue('overflow');priority=body.style.getPropertyPriority('overflow');}
 count++;body.style.setProperty('overflow','hidden');
 let released=false;
 return()=>{
  if(released)return;
  released=true;count--;
  if(count===0){if(previous)body.style.setProperty('overflow',previous,priority);else body.style.removeProperty('overflow');}
 };
}

/** The AI page and its mobile image viewer must hold the same layout viewport. */
export function acquireMobilePageLock(){
 const body=document.body,root=document.documentElement;
 const properties=['position','top','left','right','width'] as const;
 const prior=properties.map(key=>[key,body.style.getPropertyValue(key),body.style.getPropertyPriority(key)]);
 const overflow=root.style.getPropertyValue('overflow'),priority=root.style.getPropertyPriority('overflow');
 const top=scrollY;
 if(root.dataset.iosHomeScreen!=='true'&&body.style.position!=='fixed'){body.style.position='fixed';body.style.top=`-${top}px`;}
 body.style.left='0';body.style.right='0';body.style.width='100%';root.style.overflow='hidden';
 const releaseScroll=acquireBodyScrollLock();
 return()=>{releaseScroll();for(const [key,value,priority] of prior)body.style.setProperty(key,value,priority);if(overflow)root.style.setProperty('overflow',overflow,priority);else root.style.removeProperty('overflow');};
}
