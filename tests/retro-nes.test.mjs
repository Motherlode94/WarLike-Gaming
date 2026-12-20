import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createNesAdapter} from '../public/retro/nes-adapter.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
import {validateNes,MAX_NES_BYTES,NES_WIDTH,NES_HEIGHT} from '../public/retro/nes-format.mjs';

// Original, minimal 6502 test program: changes the universal background palette
// depending on the A button. No copyrighted game, BIOS, logo, or graphics.
function fixture(){
  const rom=new Uint8Array(16+16384+8192);
  rom.set([0x4e,0x45,0x53,0x1a,1,1]);
  const prg=rom.subarray(16,16+16384);prg.fill(0xea);
  prg.set([
    0x78,0xd8,0xa2,0xff,0x9a, // SEI, CLD, LDX #$ff, TXS
    0xa9,0x00,0x8d,0x00,0x20,0x8d,0x01,0x20, // disable NMI/render
    // loop @ $800d: wait for VBlank
    0x2c,0x02,0x20,0x10,0xfb,
    0xa9,1,0x8d,0x16,0x40,0xa9,0,0x8d,0x16,0x40,
    0xad,0x16,0x40,0x29,1,0xf0,4,
    0xa2,0x2a,0xd0,2,0xa2,0x16, // choose green or red
    0xa9,0x3f,0x8d,0x06,0x20,0xa9,0,0x8d,0x06,0x20,0x8e,0x07,0x20,
    0xa9,0,0x8d,0x06,0x20,0x8d,0x06,0x20, // restore PPU address
    0x4c,0x0d,0x80 // JMP loop
  ]);
  prg.set([0x00,0x80,0x00,0x80,0x00,0x80],0x3ffa);
  return rom;
}
function makeWorker(){
  const w=new Worker(new URL('./fixtures/nes-host.mjs',import.meta.url),{workerData:new URL('../public/retro/nes-worker.mjs',import.meta.url).href});
  return {addEventListener(type,fn){w.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(data,transfer)=>w.postMessage(data,transfer),terminate:()=>w.terminate()};
}
function canvas(){
  const listeners=new Map(),frames=[];
  const surface={width:640,height:360,dataset:{},focus(){},addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type){listeners.delete(type);},getContext(){return {
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(img){frames.push(new Uint8ClampedArray(img.data));},clearRect(){}
  };}};
  return {surface,frames,listeners,key(type,code){listeners.get(type)?.({code,preventDefault(){}});}};
}
test('NES validator refuses malformed, oversized, unsupported mapper, trainers and NES2 images',()=>{
  const valid=fixture();assert.deepEqual(validateNes(valid),{mapper:0,prg:1,chr:1});
  for(const bytes of [valid.slice(0,16),new Uint8Array(MAX_NES_BYTES+1),new Uint8Array(16)])assert.throws(()=>validateNes(bytes));
  for(const [index,value] of [[6,0x10],[6,4],[7,8],[9,1]]){const copy=valid.slice();copy[index]=value;assert.throws(()=>validateNes(copy));}
});
test('real JSNES in an isolated worker renders original 6502 ROM, accepts keyboard and obeys lifecycle', {timeout:15000},async()=>{
  const c=canvas();let callback=null,terminated=0;
  const adapter=createNesAdapter({spawn:()=>{const w=makeWorker();return {...w,terminate(){terminated++;return w.terminate();}}},schedule:fn=>{callback=fn;return 1},cancel:()=>{callback=null;},timeoutMs:4000});
  const m=new RuntimeManager();m.register(adapter);await m.stageFile(new File([fixture()],'original.nes'));
  try{
    await m.start(c.surface);assert.equal(c.surface.width,NES_WIDTH);assert.equal(c.surface.height,NES_HEIGHT);
    await m.pause();for(let i=0;i<4;i++)await m.step();
    assert.equal(c.frames.length,5);assert.equal(c.frames.at(-1).length,NES_WIDTH*NES_HEIGHT*4);
    const digest=frame=>createHash('sha256').update(frame).digest('hex');
    const before=digest(c.frames.at(-1));
    await m.resume();c.key('keydown','KeyX');assert.ok(callback);callback();
    await new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(c.frames.length>=6){clearInterval(timer);resolve();}else if(++n>300){clearInterval(timer);reject(Error('frame missing'));}},10);});
    // Let more frames run with A held, so the 6502 test routine reads the input.
    const until=async predicate=>{for(let n=0;n<600;n++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Délai du test dépassé.');};
    for(let i=0;i<3;i++){const count=c.frames.length;await until(()=>callback);callback();await until(()=>c.frames.length>count);}
    assert.notEqual(digest(c.frames.at(-1)),before,'the original ROM changes the frame in response to A');
    await m.pause();const n=c.frames.length;await m.step();assert.equal(c.frames.length,n+1);
    await m.stop();assert.equal(m.snapshot.phase,'idle');assert.equal(c.surface.dataset.frame,'0');assert.equal(terminated,1);assert.equal(c.listeners.size,0);
  }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
test('runtime timeout refuses to start and terminates the worker',async()=>{
  let terminated=0;const m=new RuntimeManager(),c=canvas();
  m.register(createNesAdapter({timeoutMs:30,spawn:()=>({addEventListener(){},postMessage(){},terminate(){terminated++;}})}));
  await m.stageFile(new File([fixture()],'original.nes'));await assert.rejects(m.start(c.surface),/Délai/);assert.equal(terminated,1);assert.equal(m.snapshot.phase,'error');
});
test('source manifest pins exact JSNES bytes; public build preserves CSP',async()=>{
  const root=new URL('../public/retro/vendor/jsnes/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.version,'2.0.0');
  for(const [path,sha] of Object.entries(manifest.sha256)){const bytes=await readFile(new URL(path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);}
  const headers=await readFile('public/_headers','utf8');assert.doesNotMatch(headers,/unsafe-eval|unsafe-inline|wasm-unsafe-eval/);
});

test('worker frame failure transitions running session to error and disposes resources',async()=>{
  let listener,callback,terminated=0,count=0;
  const worker={addEventListener(type,fn){if(type==='message')listener=fn;},postMessage(msg){if(msg.type==='input')return;queueMicrotask(()=>listener({data:msg.type==='load'?{id:msg.id,ok:true}:++count===1?{id:msg.id,ok:true,pixels:new ArrayBuffer(NES_WIDTH*NES_HEIGHT*4)}:{id:msg.id,ok:false,error:'frame failure'}}));},terminate(){terminated++;}};
  const m=new RuntimeManager(),c=canvas();
  m.register(createNesAdapter({spawn:()=>worker,schedule:fn=>{callback=fn;return 1},cancel:()=>{callback=null;}}));
  await m.stageFile(new File([fixture()],'original.nes'));await m.start(c.surface);assert.equal(m.snapshot.phase,'running');callback();
  for(let n=0;n<100&&m.snapshot.phase!=='error';n++)await new Promise(r=>setTimeout(r,5));
  assert.equal(m.snapshot.phase,'error');assert.match(m.snapshot.error,/frame failure/);assert.equal(terminated,1);assert.equal(c.listeners.size,0);
});
