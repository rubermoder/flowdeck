import {useEffect,useRef,useState} from 'react';
import {Search,LoaderCircle} from 'lucide-react';
import WorkbenchEditor from './WorkbenchEditor';
import {searchHdIcons,type HdIconItem} from './workbenchPreferences';

// HD-Icons 图标库选择器：搜索并选用 NAS 上 HD-Icons 服务的图标。
export default function HdIconPicker({close,onPicked,initialQuery}:{
  close:()=>void;
  onPicked:(item:HdIconItem)=>Promise<void>;
  initialQuery?:string;
}){
  // 默认用当前项目名称搜索；空标题时回退到通用词。
  const defaultQuery=(initialQuery||'').trim()||'nas';
  const [keyword,setKeyword]=useState(defaultQuery);
  const [items,setItems]=useState<HdIconItem[]>([]);
  const [loading,setLoading]=useState(false);
  const [picking,setPicking]=useState('');
  const [error,setError]=useState('');
  const [searched,setSearched]=useState(false);
  const timer=useRef(0);

  const generation=useRef(0);
  async function runSearch(q:string){
    const id=++generation.current;
    setKeyword(q);setError('');
    if(!q.trim()){setLoading(false);setItems([]);setSearched(false);return;}
    setLoading(true);setSearched(true);
    try{const rows=await searchHdIcons(q.trim());if(id===generation.current)setItems(rows);}
    catch(e){if(id!==generation.current)return;setError((e as Error).message||'搜索失败。');setItems([]);}
    finally{if(id===generation.current)setLoading(false);}
  }

  useEffect(()=>{
    // 打开时按项目名称预搜索，减少一次手动输入。
    void runSearch(defaultQuery);
    return ()=>window.clearTimeout(timer.current);
  },[]);

  function onChange(value:string){
    generation.current++;setItems([]);setLoading(true);setKeyword(value);setError('');
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{void runSearch(value);},380);
  }

  async function choose(item:HdIconItem){
    if(picking)return;
    setPicking(item.thumb);setError('');
    try{
      await onPicked(item);
    }catch(e){setError((e as Error).message||'选用图标失败。');}
    finally{setPicking('');}
  }

  return <WorkbenchEditor browse title="图标库" close={close}
    save={async()=>{}} done="">
    <div className="hd-picker">
      <div className="hd-picker-search">
        <Search size={16} aria-hidden="true"/>
        <input aria-label="搜索图标库" onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();window.clearTimeout(timer.current);void runSearch(keyword)}}} autoFocus value={keyword} onChange={e=>onChange(e.target.value)} placeholder="搜索图标" maxLength={80}/>
        {loading&&<LoaderCircle size={16} className="desk-spin" aria-hidden="true"/>}
      </div>
      {error&&<p className="hd-picker-error" role="alert">{error}</p>}
      {keyword.trim()&&!loading&&!items.length&&!error&&<p className="hd-picker-hint">未找到图标</p>}
      <div className="hd-picker-grid">
        {items.map(item=>{
          const active=picking===item.thumb;
          return <button type="button" key={item.thumb} className="hd-picker-item" disabled={!!picking}
            title={item.name+' · '+item.type} onClick={()=>void choose(item)}>
            <img src={item.thumb} alt={item.name} loading="lazy"/>
            <span>{item.name.replace(/\.[^.]+$/,'')}</span>
            {active&&<LoaderCircle size={14} className="desk-spin hd-picker-busy"/>}
          </button>;
        })}
      </div>
      {searched&&items.length>0&&<p className="hd-picker-count">共 {items.length} 个图标</p>}
    </div>
  </WorkbenchEditor>;
}
