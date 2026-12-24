import './transfer-fill.css';

export function TransferFill({value,label}:{value?:number;label:string}){
  return <progress className="transfer-fill" aria-label={label} value={value} max={100}/>;
}

export async function saveOriginal(url:string,name:string,update:(percent?:number)=>void,signal:AbortSignal){
  const response=await fetch(url,{cache:'no-store',signal});
  if(!response.ok||!response.body)throw Error('下载失败');
  const total=Number(response.headers.get('content-length'));
  const reader=response.body.getReader();
  const chunks:BlobPart[]=[];
  let received=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    chunks.push(value);
    received+=value.byteLength;
    if(total>0)update(Math.min(99,Math.floor(received/total*100)));
  }
  signal.throwIfAborted();
  if(!received)throw Error('下载失败');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(chunks,{type:'application/octet-stream'}));
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  update(100);
}
