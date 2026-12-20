import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {snesFixture,setSnesChecksum} from './fixtures/snes-rom.mjs';
import {createSnesCore} from '../public/retro/snes-core-host.mjs';
import {createSnesAdapter} from '../public/retro/snes-adapter.mjs';
import {validateSnes,SNES_WIDTH,SNES_HEIGHT} from '../public/retro/snes-format.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
const pixel=buffer=>Array.from(new Uint8Array(buffer,4*(240*512+256),4));
const red=[254,0,0,255],green=[0,254,0,255];
test('SNES rejects unsupported formats, headers, sizes, checksum and reset vector',()=>{
  assert.equal(validateSnes(snesFixture()).mode,'lorom');
  for(const [offset,value] of [[0x7fd5,0x21],[0x7fd5,0x30],[0x7fd6,0x03],[0x7fd8,1],[0x7fd9,2],[0x7fd7,6],[0x7ffd,0x70]]){
    const b=snesFixture();b[offset]=value;assert.throws(()=>validateSnes(setSnesChecksum(b)));
  }
  const b=snesFixture();b[0]^=1;assert.throws(()=>validateSnes(b),/contrôle/);
  for(const len of [0,32767,32768+512,3*32768,8*1024*1024])assert.throws(()=>validateSnes(new Uint8Array(len)));
});
test('original 65C816 ROM produces a real PPU image and reacts to SNES joypad B',()=>{
  const engine=createSnesCore(snesFixture());
  assert.equal(engine.core.apu,undefined);
  let frame=engine.frame();assert.equal(frame.byteLength,SNES_WIDTH*SNES_HEIGHT*4);
  assert.deepEqual(pixel(frame),red);
  engine.input(0,true);engine.frame();frame=engine.frame();assert.deepEqual(pixel(frame),green);
  engine.input(0,false);engine.frame();assert.deepEqual(pixel(engine.frame()),red);
  assert.equal(engine.core.frames,5);
});
test('LoROM bank mapping mirrors true ROM data and does not create SRAM',()=>{
  const b=new Uint8Array(65536);b.set(snesFixture());b.fill(0x71,32768);b[0x7fd7]=6;
  const engine=createSnesCore(setSnesChecksum(b)),cart=engine.core.cart;
  assert.equal(cart.hasSram,false);assert.equal(cart.sram.length,0);
  assert.equal(cart.read(1,0x8000),0x71);assert.equal(cart.read(3,0x8000),0x71);
  assert.equal(cart.read(0,0x8000),0x78);cart.write(1,0x8000,0x10);assert.equal(cart.read(1,0x8000),0x71);
});
test('missing audio subsystem fails explicitly on reads and writes',()=>{
  assert.throws(()=>createSnesCore(snesFixture({audio:true})).frame(),/APU non pris en charge/);
  const engine=createSnesCore(snesFixture());assert.throws(()=>engine.core.writeBBus(0x40,0),/APU non pris en charge/);
});
function worker(){
  const w=new Worker(new URL('./fixtures/nes-host.mjs',import.meta.url),{workerData:new URL('../public/retro/snes-worker.mjs',import.meta.url).href});
  return {addEventListener(type,fn){w.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(data,transfer)=>w.postMessage(data,transfer),terminate:()=>w.terminate()};
}
function canvas(){
  const events=new Map(),frames=[];
  const surface={width:640,height:360,dataset:{},focus(){},addEventListener(t,fn){events.set(t,fn);},removeEventListener(t){events.delete(t);},getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(img){frames.push(pixel(img.data.buffer));},clearRect(){}};}};
  return {surface,events,frames,press(type,code){events.get(type)?.({code,preventDefault(){}});}};
}
async function until(predicate){for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');}
test('SNES real Worker manager handles keyboard, pause, step, resume and cleanup',{timeout:15000},async()=>{
  let scheduled=null,terminated=0;
  const c=canvas(),m=new RuntimeManager();
  m.register(createSnesAdapter({spawn:()=>{const w=worker();return {...w,terminate(){terminated++;return w.terminate();}}},schedule:fn=>{scheduled=fn;return 1},cancel:()=>{scheduled=null;},timeoutMs:4000}));
  await m.stageFile(new File([snesFixture()],'original.sfc'));assert.equal(m.snapshot.systemId,'snes');
  try{
    await m.start(c.surface);assert.deepEqual([c.surface.width,c.surface.height],[512,480]);assert.deepEqual(c.frames.at(-1),red);
    await m.pause();await m.step();assert.deepEqual(c.frames.at(-1),red);await m.resume();c.press('keydown','KeyZ');
    for(let i=0;i<3;i++){const count=c.frames.length;await until(()=>scheduled);const fn=scheduled;scheduled=null;fn();await until(()=>c.frames.length>count);}
    assert.deepEqual(c.frames.at(-1),green);await m.pause();const n=c.frames.length;await m.step();assert.equal(c.frames.length,n+1);
    await m.stop();assert.equal(terminated,1);assert.equal(c.events.size,0);assert.equal(m.snapshot.phase,'idle');assert.equal(c.surface.dataset.frame,'0');
  }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
test('SNES vendor hashes and license match; no audio firmware or external APIs',async()=>{
  const root=new URL('../public/retro/vendor/snesjs/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.license,'MIT');
  for(const [path,sum] of Object.entries(manifest.sha256)){const bytes=await readFile(new URL(path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),sum);}
  const source=await readFile(new URL('core.mjs',root),'utf8');
  assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|eval|localStorage|Apu|Spc|Dsp)\s*\(|document\.createElement/);
});
