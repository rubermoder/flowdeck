import {useState} from 'react';
import {ColorArea,ColorSlider,ColorThumb,SliderTrack,parseColor,type Color} from 'react-aria-components';

export default function ColorPanel({label,value,onChange,close}:{
  label:string;value:string;onChange:(hex:string)=>void;close:()=>void
}){
  // Keep hue even when the selected color is white or black.
  const [color,setColor]=useState(()=>parseColor(value).toFormat('hsb'));
  const [hex,setHex]=useState(value.toUpperCase());
  function update(next:Color){
    setColor(next);
    const code=next.toString('hex');
    setHex(code.toUpperCase());
    onChange(code.toLowerCase());
  }
  const valid=/^#?[0-9a-f]{6}$/i.test(hex);
  return <div className="desk-palette">
    <div><strong>{label}</strong><span style={{background:color.toString('hex')}}/></div>
    <ColorArea aria-label={label} colorSpace="hsb" xChannel="saturation" yChannel="brightness" value={color} onChange={update}>
      <ColorThumb/>
    </ColorArea>
    <ColorSlider aria-label="色相" colorSpace="hsb" channel="hue" value={color} onChange={update}>
      <SliderTrack><ColorThumb/></SliderTrack>
    </ColorSlider>
    <div>
      <input aria-label="十六进制色值" spellCheck={false} value={hex} aria-invalid={!valid} placeholder="#RRGGBB"
        onFocus={e=>e.target.select()} onChange={e=>{
          const text=e.target.value.trim();
          setHex(text);
          if(/^#?[0-9a-f]{6}$/i.test(text))update(parseColor('#'+text.replace('#','')).toFormat('hsb'));
        }} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(valid)close();}}}/>
      <button type="button" disabled={!valid} onClick={close}>完成</button>
    </div>
    {!valid&&<small role="status">请输入 6 位色值，例如 #3366FF</small>}
  </div>;
}
