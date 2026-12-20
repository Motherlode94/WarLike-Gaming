import test from 'node:test';
import assert from 'node:assert/strict';
import {RuntimeManager} from '../public/retro/manager.mjs';
import {SYSTEMS, inspectLocalFile, MAX_INPUT_BYTES} from '../public/retro/systems.mjs';
import {createDiagnosticAdapter} from '../public/retro/diagnostic.mjs';
import {readFile} from 'node:fs/promises';
const local=(name,bytes)=>new File([new Uint8Array(bytes)],name);
const runtime=(calls=[])=>Object.fromEntries(['start','pause','resume','step','stop','dispose'].map(k=>[k,()=>calls.push(k)]));
test('unique systems; no core is represented as installed by default',()=>{
  const m=new RuntimeManager();assert.equal(new Set(SYSTEMS.map(s=>s.id)).size,SYSTEMS.length);
  assert.equal(m.snapshot.systems.filter(s=>s.installed).length,0);
});
test('recognizes independent synthetic NES and N64 headers',async()=>{
  for(const [name,bytes,id] of [['a.nes',[78,69,83,26],'nes'],['b.v64',[55,128,64,18],'n64'],['c.z64',[128,55,18,64],'n64']]){
    const f=await inspectLocalFile(local(name,bytes));assert.equal(f.identified,id);assert.deepEqual(f.candidates,[id]);
  }
});
test('extension is not certified, ambiguous ISO retains candidates',async()=>{
  const f=await inspectLocalFile(local('sample.iso',[1,2,3]));assert.equal(f.identified,null);assert.equal(f.evidence,'extension-only');assert.ok(f.candidates.includes('ps1')&&f.candidates.includes('x86'));
});
test('rejects empty, archives, oversized, contradictory and unknown files',async()=>{
  const files=[local('a.nes',[]),local('a.zip',[1]),{name:'a.nes',size:MAX_INPUT_BYTES+1,slice(){throw Error('must not read')}},local('a.gba',[78,69,83,26]),local('a.exe',[1])];
  for(const f of files)await assert.rejects(inspectLocalFile(f));
});
test('reads only a bounded header, never the entire file',async()=>{
  let end;await inspectLocalFile({name:'a.nes',size:800000,slice(start,to){end=to;return new Blob([new Uint8Array([78,69,83,26])]);}});assert.equal(end,64);
});
test('uninstalled system cannot run, and installed core requires matching file',async()=>{
  const m=new RuntimeManager();m.selectSystem('nes');await assert.rejects(m.start(),/non installé/);
  m.register({systemId:'nes',create:()=>runtime()});await assert.rejects(m.start(),/fichier/);await m.stageFile(local('x.gba',[1]));m.selectSystem('nes');await assert.rejects(m.start(),/fichier/);
});
test('runtime receives only staged local file and follows lifecycle',async()=>{
  const calls=[],m=new RuntimeManager(),file=local('test.nes',[78,69,83,26]);let passed;
  m.register({systemId:'nes',create:ctx=>{passed=ctx.file;return runtime(calls);}});await m.stageFile(file);await m.start({});assert.equal(passed,file);
  assert.equal(m.snapshot.phase,'running');await assert.rejects(m.step());assert.throws(()=>m.clearFile());await m.pause();await m.step();await m.resume();await m.stop();
  assert.equal(m.snapshot.phase,'idle');assert.deepEqual(calls,['start','pause','step','resume','stop','dispose']);
});
test('rejects duplicate adapters and cleans up on failed initialization',async()=>{
  let disposed=0;const m=new RuntimeManager(),adapter={systemId:'diagnostic',create:()=>({...runtime(),start(){throw Error('broken')},dispose(){disposed++;}})};
  m.register(adapter);assert.throws(()=>m.register(adapter));await assert.rejects(m.start(),/broken/);assert.equal(m.snapshot.phase,'error');assert.equal(disposed,1);await m.stop();assert.equal(m.snapshot.phase,'idle');
});
test('prevents overlapping operations and preserves prior imported metadata on failure',async()=>{
  const m=new RuntimeManager();await m.stageFile(local('a.nes',[78,69,83,26]));
  await assert.rejects(m.stageFile(local('bad.zip',[1])));assert.equal(m.snapshot.file.name,'a.nes');
  m.selectSystem('diagnostic');let release;
  m.register({systemId:'diagnostic',create:()=>({...runtime(),start:()=>new Promise(r=>release=r)})});
  const p=m.start();await Promise.resolve();await assert.rejects(m.start());assert.throws(()=>m.selectSystem('nes'));release();await p;await m.stop();
});
test('original diagnostic really draws and advances exactly one frame while paused',async()=>{
  let cb, cancelled=0,draws=0;const context={fillRect(){draws++},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){}};
  const surface={width:640,height:360,dataset:{},getContext:()=>context};
  const m=new RuntimeManager();m.register(createDiagnosticAdapter({schedule:fn=>{cb=fn;return 1},cancel:()=>{cancelled++}}));await m.start(surface);cb();await m.pause();
  assert.equal(surface.dataset.frame,'1');await m.step();assert.equal(surface.dataset.frame,'2');await m.stop();assert.equal(surface.dataset.frame,'0');assert.ok(draws>0&&cancelled>0);
});
test('public page assets and controls are local, no inline script or network transport',async()=>{
  const html=await readFile('public/retro/index.html','utf8');assert.match(html,/WarLike Retro Gaming/);assert.doesNotMatch(html,/<script[^>]*>[^<]+<\/script>|\son\w+=|https?:\/\//i);assert.match(html,/src="\.\/app.mjs"/);
});
