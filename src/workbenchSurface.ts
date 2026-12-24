import {useLayoutEffect,useState,type RefObject} from 'react';
import type {Preferences} from './workbench-scenes/preferences';

function luminance(r:number,g:number,b:number){return .2126*r+.7152*g+.0722*b;}
function parseHex(hex:string):[number,number,number]{
  const n=parseInt(hex.slice(1),16);
  return [(n>>16)&255,(n>>8)&255,n&255];
}
function toHex(r:number,g:number,b:number,brightness=100){
  const scale=Math.max(0,brightness)/100;
  const ch=(v:number)=>Math.max(0,Math.min(255,Math.round(v*scale))).toString(16).padStart(2,'0');
  return '#'+ch(r)+ch(g)+ch(b);
}
function solid(hex:string){
  const [r,g,b]=parseHex(hex);
  return luminance(r,g,b);
}
const sceneChrome:Record<string,string>={
  lake:'#183651',snow:'#183651',cloud:'#86a3c4',mist:'#4c70a3',stars:'#101730',tide:'#5a4268',
  aurora:'#f4f7fc','side-rays':'#08090d',prism:'#070b1a','shader-gradient':'#1b2a42',
  'shader-universe':'#270e44','shader-nighty-night':'#35304a',
};

// Use one still sample per source. Don't flash the UI as a video or shader changes frame.
export function useSurface(p:Preferences,root:RefObject<HTMLDivElement|null>){
  useLayoutEffect(()=>{
    const shell=root.current?.closest<HTMLElement>('#site-content');
    if(!shell)return;
    // Align short groups with scrolling pages without shrinking viewport units or the wallpaper.
    const probe=document.createElement('div');
    probe.style.cssText='position:fixed;visibility:hidden;overflow:scroll;width:100px;height:100px';
    shell.append(probe);
    shell.style.setProperty('--desk-scrollbar',(probe.offsetWidth-probe.clientWidth)+'px');
    probe.remove();
    return ()=>{shell.style.removeProperty('--desk-scrollbar');};
  },[root]);
  const [sample,set]=useState<{id:string;mean:number;topMean:number;tones:number[];ratio:number;edge:[number,number,number]}>();
  const id=p.scene+p.macId+(p.macVideo?':video':'');
  useLayoutEffect(()=>{
    const img=root.current?.querySelector<HTMLImageElement|HTMLVideoElement>('.desk-scene img,.desk-scene video');
    if(!img)return;
    let alive=true;
    async function read(source:HTMLImageElement|HTMLVideoElement=img!){
      if(!alive||!source)return;
      try{
        // WebKit can expose naturalWidth at load while drawImage still returns a blank frame.
        if(source instanceof HTMLImageElement){
          await source.decode();
          if(!alive||(img instanceof HTMLVideoElement&&img.readyState>=2))return;
        }
        const canvas=document.createElement('canvas');
        canvas.width=24;canvas.height=16;
        const ctx=canvas.getContext('2d');
        if(!ctx)return;
        ctx.drawImage(source,0,0,24,16);
        const pixels=ctx.getImageData(0,0,24,16).data;
        let topSum=0,bodySum=0,edgeR=0,edgeG=0,edgeB=0,edgeN=0;
        const tones:number[]=[];
        const topPixels=24*3;
        for(let pIdx=0;pIdx<384;pIdx++){
          const i=pIdx*4;
          const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
          const l=luminance(r,g,b);tones.push(l);
          if(pIdx<topPixels)topSum+=l;
          else bodySum+=l;
          const row=Math.floor(pIdx/24),col=pIdx%24;
          if(row===0||col===0||col===23){edgeR+=r;edgeG+=g;edgeB+=b;edgeN++;}
        }
        const ratio=source instanceof HTMLImageElement?source.naturalWidth/source.naturalHeight:source.videoWidth/source.videoHeight;
        set({id,tones,ratio,mean:bodySum/(384-topPixels),topMean:topSum/topPixels,edge:[edgeR/edgeN,edgeG/edgeN,edgeB/edgeN]});
      }catch{/* Keep the default text color if a poster cannot be sampled. */}
    }
    const onReady=()=>read(img);
    const event=img instanceof HTMLImageElement?'load':'loadeddata';
    if(img instanceof HTMLImageElement?img.naturalWidth:img.readyState>=2)read(img);
    else if(img instanceof HTMLVideoElement&&img.poster){
      const posterImg=new Image();
      posterImg.onload=()=>read(posterImg);
      posterImg.src=img.poster;
    }
    img.addEventListener(event,onReady);
    return ()=>{alive=false;img.removeEventListener(event,onReady);};
  },[root,id]);
  // Reuse the still sample and account for object-fit:cover. No per-frame video sampling.
  useLayoutEffect(()=>{
    const host=root.current,track=host?.querySelector('.desk-track'),shell=host?.closest('#site-content');
    if(!host||!track||!p.autoContrast||sample?.id!==id||!sample.ratio)return;
    let frame=0;
    function paint(){
      frame=0;
      if(track!.getAttribute('data-sliding')==='true')return;
      const w=Math.max(innerWidth,innerHeight*sample!.ratio),h=w/sample!.ratio;
      const light=host!.dataset.cardLight==='true';
      const cards=track!.querySelectorAll<HTMLElement>('.workbench-group .workbench-card');
      const styles=Array.from(cards,card=>{
        const r=card.getBoundingClientRect();
        let sum=0;
        for(const dx of [.2,.5,.8])for(const dy of [.2,.5,.8]){
          const x=Math.max(0,Math.min(23,Math.floor((r.left+r.width*dx+(w-innerWidth)/2)*24/w)));
          const y=Math.max(0,Math.min(15,Math.floor((r.top+r.height*dy+(h-innerHeight)/2)*16/h)));
          sum+=sample!.tones[y*24+x];
        }
        const l=sum*p.brightness/900;
        const alpha=Math.min(.32,Math.max(0,(light?148-l:l-108)/365))*p.transparency/100;
        return 'rgb('+(light?'255 255 255':'0 7 22')+' / '+alpha.toFixed(2)+')';
      });
      cards.forEach((card,i)=>card.style.setProperty('--desk-local',styles[i]));
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint);};
    const size=new ResizeObserver(schedule);size.observe(track);
    const observer=new MutationObserver(schedule);
    observer.observe(track,{childList:true,subtree:true,attributes:true,attributeFilter:['data-sliding','data-positioned']});
    observer.observe(host,{attributes:true,attributeFilter:['data-card-light']});
    shell?.addEventListener('scroll',schedule,{passive:true});paint();
    return ()=>{
      shell?.removeEventListener('scroll',schedule);cancelAnimationFrame(frame);
      observer.disconnect();size.disconnect();
      track.querySelectorAll<HTMLElement>('.workbench-card').forEach(card=>card.style.removeProperty('--desk-local'));
    };
  },[sample,id,p.autoContrast,p.brightness,p.transparency,root]);
  const gradTopWeight=p.scene==='gradient'?Math.max(0,Math.min(1,0.5-0.4*Math.cos(p.angle*Math.PI/180))):0.5;
  const color=p.scene==='color'?solid(p.color):p.scene==='gradient'?(solid(p.color)+solid(p.endColor))/2:
    id===sample?.id?sample.mean:p.scene==='cloud'?190:80;
  const topColor=p.scene==='color'?solid(p.color):p.scene==='gradient'?solid(p.color)*gradTopWeight+solid(p.endColor)*(1-gradTopWeight):
    id===sample?.id?sample.topMean:p.scene==='cloud'?190:80;
  const light=p.autoContrast&&color*p.brightness/100>158;
  const headerLight=p.autoContrast&&topColor*p.brightness/100>158;
  const chromeColor=(()=>{
    if(p.scene==='color')return toHex(...parseHex(p.color),p.brightness);
    if(p.scene==='gradient'){
      const a=parseHex(p.color),b=parseHex(p.endColor),w=gradTopWeight;
      return toHex(a[0]*w+b[0]*(1-w),a[1]*w+b[1]*(1-w),a[2]*w+b[2]*(1-w),p.brightness);
    }
    if(id===sample?.id)return toHex(sample.edge[0],sample.edge[1],sample.edge[2],p.brightness);
    return toHex(...parseHex(sceneChrome[p.scene]??'#183651'),p.brightness);
  })();
  useLayoutEffect(()=>{
    const docRoot=document.documentElement;
    const theme=document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const syncChrome=()=>{
      docRoot.dataset.deskSurface='true';
      docRoot.style.setProperty('--desk-chrome-bg',chromeColor);
      if(!document.querySelector('dialog:modal')){
        docRoot.style.backgroundColor=chromeColor;
        if(theme)theme.content=chromeColor;
      }
    };
    syncChrome();
    const observer=new MutationObserver(syncChrome);
    observer.observe(docRoot,{attributes:true,attributeFilter:['data-appearance']});
    return ()=>{
      observer.disconnect();
      delete docRoot.dataset.deskSurface;
      docRoot.style.removeProperty('--desk-chrome-bg');
      if(!document.querySelector('dialog:modal')){
        const fallback=docRoot.dataset.appearance==='dark'?'#151a22':'#fbfaf8';
        docRoot.style.backgroundColor=fallback;
        if(theme)theme.content=fallback;
      }
    };
  },[chromeColor]);
  useLayoutEffect(()=>{
    // Light wallpaper contrast is handled via data-header-light attribute.
  },[headerLight,root]);
  function cardInk(surface:number){
    const tint=1-p.transparency/100;
    const blended=color*p.brightness/100*(1-tint)+surface*tint;
    return p.autoContrast&&blended>117?'#191919':p.textColor;
  }
  const cardLight=(surface:number)=>solid(cardInk(surface))<128;
  return {light,headerLight,cardInk,cardLight};
}
export function useGrid(root:RefObject<HTMLDivElement|null>,columns:number,gap:number,align:string,preferredCols=0){
  const [{capacity,cellWidth},resize]=useState({capacity:0,cellWidth:0});
  useLayoutEffect(()=>{
    const area=root.current?.querySelector('.desk-collection');
    if(!area)return;
    const observer=new ResizeObserver(([entry])=>{
      const desktopFine=matchMedia('(min-width:1000px) and (hover:hover) and (pointer:fine)').matches;
      const base=columns?Math.min(innerWidth*.38,200):desktopFine?228:
        Math.max(132,Math.min(176,innerWidth*.25));
      const width=entry.contentRect.width;
      let capacity=!columns&&innerWidth<=340?2:Math.max(1,Math.min(columns||12,Math.floor((width+gap)/(gap+base))));
      if(!columns&&desktopFine&&preferredCols>capacity&&(width+gap)/preferredCols-gap>=168){
        capacity=preferredCols;
      }
      resize({capacity,cellWidth:(width+gap)/capacity-gap});
    });
    observer.observe(area);
    return ()=>observer.disconnect();
  },[root,columns,gap,preferredCols]);
  const fit=(units:number)=>{
    if(!capacity||!units||units>=capacity)return;
    const count=Math.min(units,capacity);
    const width='calc((100% + '+gap+'px) * '+count+' / '+capacity+' - '+gap+'px)';
    return {gridTemplateColumns:'repeat('+count+',minmax(0,1fr))',width,
      marginInlineStart:align==='center'?'calc((100% + '+gap+'px) * '+Math.floor((capacity-count)/2)+' / '+capacity+')':'0',marginInlineEnd:'auto'} as const;
  };
  return {fit,capacity,cellWidth};
}
