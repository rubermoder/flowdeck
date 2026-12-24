import {CANVAS_SCENES} from './canvasScenes';

const originalColors=[
  '#444444','#000000','#f4ab12','#4ac55c','#23cfa8','#4385f1','#3864ff','#7621f9','#e04e96','#e04e4e',
  '#fd5a5a','#b7a396','#a47765','#ab8383','#b69687','#6d835f','#7dab88','#9eacaf','#677caa',
];
const namedColors=[
  ['黑色','#000000'],['蓝紫色','#6867af'],['青色','#14afd0'],['豆沙色','#e16e79'],['电光蓝','#4154d6'],
  ['金色 2','#fddbca'],['金色','#f2dec9'],['赭色','#d4a656'],['梅红色','#cd4b93'],['橙红色','#ea3e24'],
  ['玫瑰金','#f6d3ce'],['银色','#e3e4e5'],['浅粉色','#fcdde5'],['专业太空灰','#7a7b80'],['太空灰','#bebfc4'],
  ['岩石色','#545554'],['深青色','#007973'],['绿松石绿','#6ac4a2'],['黄色','#fdb813'],
] as const;
export const colorNames:Record<string,string>=Object.fromEntries(namedColors.map(([name,hex])=>[hex,name]));
export const colors=Array.from(new Set([...originalColors,...Object.keys(colorNames)]));
export const effects=[] as const;
export const staticScenes=[{id:'lake',label:'雪山暮色'},{id:'cloud',label:'松间云海'},{id:'mist',label:'雾蓝'}];
export const dynamicScenes=[...CANVAS_SCENES,
  {id:'tide',label:'潮汐光影'},{id:'stars',label:'流星夜'},{id:'snow',label:'湖畔落雪'}];
export type SceneChoice={scene:string;macId:string;macVideo:boolean;macPortrait:boolean;color:string;endColor:string;angle:number};
export type PageStyle=SceneChoice&{name:string;iconSize:number;columns:number;gap:number;align:string;brightness:number;blur:number};
export const defaults={scene:'lake',macId:'',macVideo:false,macPortrait:false,brightness:100,blur:0,color:'#325175',
  endColor:'#cc0044',angle:135,seconds:true,iconSize:50,transparency:68,radius:25,gap:14,columns:0,
  align:'center',autoContrast:true,favorites:[] as SceneChoice[],recent:[] as SceneChoice[],dislikedWallpapers:[] as string[],cycle:'off',cycleScope:'all',pages:[] as PageStyle[],
  showDescription:true,hideBookmarkUrl:false,immersiveHeader:false,hover:true,textColor:'#ffffff',clockColor:'#ffffff'};
export type Preferences=typeof defaults;
export function validMacId(id:unknown):id is string {
  return typeof id==='string'&&/^[a-z0-9-]{1,48}$/.test(id);
}
export function readPreferences(key:string,remote?:Partial<Preferences>):Preferences {
  try {
    const raw=remote??JSON.parse(localStorage.getItem(key)||'null');
    if(!raw)return defaults;
    const next={...defaults,...raw};
    if(raw.autoContrast===undefined&&[raw.clockColor,raw.textColor].some(c=>c&&c!=='#ffffff'))next.autoContrast=false;
    if(next.scene==='mac'?!validMacId(next.macId):
      !['color','gradient','custom',...staticScenes.map(s=>s.id),...dynamicScenes.map(s=>s.id)].includes(next.scene))return defaults;
    for(const key of ['color','endColor','clockColor','textColor'] as const)
      if(!/^#[\da-f]{6}$/i.test(next[key]))next[key]=defaults[key];
    for(const [key,min,max] of [['brightness',30,120],['blur',0,24],['transparency',35,95],['iconSize',32,56],
      ['radius',0,50],['gap',6,28],['columns',0,10],['angle',0,360]] as const)
      if(!Number.isInteger(next[key])||next[key]<min||next[key]>max)next[key]=defaults[key];
    return next;
  }catch{return defaults;}
}
export function wallpaperFile(key:string, write?:Blob|null) {
  return new Promise<Blob|undefined>((resolve,reject)=>{
    const open=indexedDB.open('deskflow-wallpaper',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('files');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result, tx=db.transaction('files',write===undefined?'readonly':'readwrite');
      const files=tx.objectStore('files');
      const request=write===undefined?files.get(key):write?files.put(write,key):files.delete(key);
      tx.oncomplete=()=>resolve(write===undefined?request.result:undefined);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
