import {useId,useRef,useState} from 'react';

export function useFieldMenu(){
  const menu=useRef<HTMLDivElement>(null);
  const id=useId();
  const [expanded,setExpanded]=useState(false);
  return {menu,trigger:{'aria-controls':id,'aria-expanded':expanded},
    panel:{id,ref:menu,onToggle:()=>setExpanded(!!menu.current?.matches(':popover-open'))}};
}
