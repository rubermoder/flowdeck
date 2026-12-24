import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';

test('Docker 只取运行清单，尊重分组和排除，图标限定配置主机和同源',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'deskflow-nas-'));
  const socket=join(dir,'api.sock');
  const server=createServer((req,res)=>{
    assert.equal(req.method,'GET');
    assert.equal(req.url,'/containers/json?all=0');
    res.end(JSON.stringify(['photos','worker'].map(Id=>({Id, Names:['/'+Id],Ports:[{Type:'tcp',PrivatePort:443,PublicPort:8443}]}))));
  }).listen(socket);
  t.after(async()=>{server.close();await rm(dir,{recursive:true,force:true})});
  await once(server,'listening');
  await writeFile(join(dir,'docker-apps-overrides.json'),JSON.stringify({photos:{group:'Media'},worker:{exclude:true}}));
  Object.assign(process.env,{DESKFLOW_DATA:dir,DESKFLOW_DOCKER_SOCKET:socket,DESKFLOW_LAN_HOST:'nas.test',DESKFLOW_HD_ICONS_URL:'https://icons.test'});
  const {handleDockerApps,handleRefreshIcons,handleHdIconPick}=await import('../server/docker-apps.mjs');
  const reply=(_,status,json)=>({status,...json});
  const {apps}=await handleDockerApps({},null,{reply,dir});
  assert.deepEqual(apps.map(a=>[a.url,a.group]),[['https://nas.test:8443/','Media']]);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push([url,opts.redirect]);
    return url.endsWith('/')?new Response('<link rel="icon" href="https://other.test/icon.png">',{headers:{'content-type':'text/html'}}):
      new Response(Buffer.from('89504e470d0a1a0a0000000000000000','hex'));
  });
  const readJson=async()=>({urls:[apps[0].url,'https://other.test/']});
  const {icons}=await handleRefreshIcons({},null,{dir,reply,readJson});
  assert.equal(icons.length,1);
  assert.match(icons[0].icon,/\.png$/);
  assert.deepEqual(calls,[['https://nas.test:8443/','error'],['https://nas.test:8443/apple-touch-icon.png','error']]);
  assert.equal((await handleHdIconPick({method:'POST'},null,{dir,reply,readJson:async()=>({type:'png',name:'../file.png'})})).status,400);
});
