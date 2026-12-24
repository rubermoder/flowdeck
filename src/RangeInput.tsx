import type {CSSProperties,ComponentProps} from 'react';
import './range.css';

export default function RangeInput({min=0,max=100,value,style,...props}:ComponentProps<'input'>){
  const span=Number(max)-Number(min);
  const fill=span>0?Math.max(0,Math.min(1,(Number(value)-Number(min))/span)):0;
  return <input {...props} type="range" min={min} max={max} value={value} data-site-range=""
    style={{...style,'--range-fill':fill*100+'%'} as CSSProperties}/>;
}
