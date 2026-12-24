import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {recordIncidents} from './device-incidents.mjs';

test('consecutive alerts merge and a gap retains the last snapshot',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'device-history-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const sample=(at,cpu)=>recordIncidents(directory,{at,devices:[{id:'demo',name:'Demo',cpu}]});
 assert.equal((await sample(2000,96)).length,1);
 assert.equal((await sample(62000,99)).length,1);
 assert.equal((await sample(122000,0))[0].end,122000);
 const events=await sample(300000,0);
 assert.match(events[0].detail,/CPU 0%/);
 assert.equal(events[0].at,122000);
 assert.equal(events[0].end,300000);
});
