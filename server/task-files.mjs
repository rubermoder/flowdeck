import {appendFile,link,lstat,mkdir,readdir,rename,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// Only committed files are visible. Task identifiers are stable across reminder syncs.
export async function taskFiles(req,res,{dir,read,path,url,authorized,body,commit,reply,streamPrivateMedia}){
 const fail=(status,error)=>reply(res,status,{error});
 const match=/^\/preferences\/task-files\/([a-z0-9-]{1,80})(?:\/([a-f0-9]{24}))?$/.exec(path);
 if(!match)return fail(404,'附件不存在');
 const [,task,key]=match;
 const folder=join(dir,'task-files',task);
 const exists=async()=>!!(await read()).desk?.tasks?.some(t=>t.id===task);
 if(!await exists())return fail(404,'待办不存在');
 const names=()=>readdir(folder).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
 if(req.method==='GET'||req.method==='HEAD'){
  const files=(await names()).filter(n=>/^[a-f0-9]{24}-/.test(n)).map(n=>({key:n.slice(0,24),name:n.slice(25)}));
  if(!key)return reply(res,200,{files});
  const item=files.find(x=>x.key===key);
  if(!item)return fail(404,'附件不存在');
  const file=join(folder,key+'-'+item.name),stat=await lstat(file);
  if(!stat.isFile())return fail(404,'附件不存在');
  const ext=item.name.split('.').pop().toLowerCase();
  const mime=new Map([['pdf','application/pdf'],['jpg','image/jpeg'],['jpeg','image/jpeg'],['png','image/png'],['webp','image/webp'],['txt','text/plain; charset=utf-8']]).get(ext);
  return streamPrivateMedia(req,res,file,stat,{
   'content-type':mime||'application/octet-stream','content-disposition':(mime&&!url.searchParams.has('download')?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(item.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),
   'content-security-policy':"default-src 'none'; sandbox; frame-ancestors 'none'",
   'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'
  },reply);
 }
 if(authorized&&req.method==='PUT'&&!key&&url.searchParams.has('from')){
  const source=url.searchParams.get('from');
  if(!/^[a-z0-9-]{1,80}$/.test(source)||source===task)return fail(400,'来源待办无效');
  return commit(dir,async()=>{
   const tasks=(await read()).desk?.tasks??[];
   if(![source,task].every(id=>tasks.some(t=>t.id===id)))return fail(404,'待办不存在');
   const origin=join(dir,'task-files',source);
   const files=(await readdir(origin).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).filter(n=>/^[a-f0-9]{24}-/.test(n));
   const current=await names(),missing=files.filter(n=>!current.includes(n));
   if(current.length+missing.length>20)return fail(400,'每条待办最多 20 个附件');
   for(const name of missing){
    if(current.some(n=>n.slice(0,24)===name.slice(0,24))||!(await lstat(join(origin,name))).isFile())return fail(409,'附件不可用或标识冲突');
   }
   // Committed originals are immutable. Each reminder owns its own directory entry.
   if(missing.length)await mkdir(folder,{recursive:true,mode:0o700});
   for(const name of missing)await link(join(origin,name),join(folder,name));
   return reply(res,200,{saved:true,count:files.length});
  });
 }
 if(!authorized||req.method!=='PUT'||!key)return fail(403,'请刷新后重试');
 const offset=Number(url.searchParams.get('offset')),size=Number(url.searchParams.get('size'));
 const bytes=await body(req,512*1024);
 if(!bytes?.length||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(size)||size>80*1024*1024||offset+bytes.length>size)return fail(400,'附件分片或大小无效');
 let name;
 try{name=decodeURIComponent(req.headers['x-file-name']||'');}catch{}
 if(!name?.trim()||/[\/\\\x00-\x1f\x7f]/.test(name)||Buffer.byteLength(name)>220)return fail(400,'文件名过长或无效');
 return commit(dir,async()=>{
  if(!await exists())return fail(404,'待办不存在');
  await mkdir(folder,{recursive:true,mode:0o700});
  const all=await names(),dest=key+'-'+name,part=join(folder,key+'.part');
  if(all.includes(dest))return reply(res,200,{saved:true});
  if(all.some(n=>n.startsWith(key+'-')))return fail(409,'附件标识冲突');
  if(!offset){
   for(const n of all)if(n.endsWith('.part')&&Date.now()-(await lstat(join(folder,n))).mtimeMs>86400000)await unlink(join(folder,n));
   if((await names()).filter(n=>n!==key+'.part').length>=20)return fail(400,'每条待办最多 20 个附件');
   await writeFile(part,bytes,{mode:0o600});
  }else{
   if((await lstat(part).catch(()=>null))?.size!==offset)return fail(409,'上传中断，请重试');
   await appendFile(part,bytes);
  }
  if(offset+bytes.length===size)await rename(part,join(folder,dest));
  return reply(res,200,{saved:offset+bytes.length===size});
 });
}
