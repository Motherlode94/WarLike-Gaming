import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createGbCore} from '../public/retro/gb-core-host.mjs';
import {createGbAdapter} from '../public/retro/gb-adapter.mjs';
import {validateGb,GB_WIDTH,GB_HEIGHT,MAX_GB_BYTES} from '../public/retro/gb-format.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';

// Original programs, no logo or commercial content. The DMG/CGB each change
// the palette of a solid tile in response to A, with distinct CGB colors.
function checksum(b){let sum=0;for(let i=0x134;i<=0x14c;i++)sum=(sum-b[i]-1)&255;b[0x14d]=sum;return b;}
function fixture(mode=0,type=0,size=0,ram=0){
  const b=new Uint8Array(32768*(2**size));b.set([0xc3,0x50,1],0x100);
  b.set(new TextEncoder().encode('WL TEST'),0x134);b[0x143]=mode;b[0x147]=type;b[0x148]=size;b[0x149]=ram;
  const program=[],labels={},fixups=[];
  const emit=(...bytes)=>program.push(...bytes),label=name=>labels[name]=program.length;
  const jr=(op,name)=>{emit(op,0);fixups.push([program.length-1,name]);};
  const ldh=(addr,value)=>emit(0x3e,value,0xe0,addr);
  emit(0xf3,0xaf,0xe0,0x40); // DI, LCD off
  emit(0x21,0x00,0x80,0x06,0x10,0x3e,0xff);label('tile');
  emit(0x22,0x05);jr(0x20,'tile'); // Fill tile zero with color 3.
  if(mode===0)ldh(0x47,0xe4);
  else{ldh(0x68,0x86);ldh(0x69,0x1f);ldh(0x69,0x00);}
  ldh(0x40,0x91);
  label('loop');emit(0xf0,0x44,0xfe,0x90);jr(0x38,'loop'); // VBlank
  ldh(0x00,0x10);emit(0xf0,0x00,0xe6,1);jr(0x28,'pressed');
  if(mode===0)ldh(0x47,0xe4);
  else{ldh(0x68,0x86);ldh(0x69,0x1f);ldh(0x69,0x00);}
  jr(0x18,'wait');
  label('pressed');
  if(mode===0)ldh(0x47,0x24);
  else{ldh(0x68,0x86);ldh(0x69,0xe0);ldh(0x69,0x03);}
  label('wait');emit(0xf0,0x44,0xfe,0x90);jr(0x30,'wait');jr(0x18,'loop');
  for(const [index,name] of fixups){const offset=labels[name]-index-1;assert.ok(offset>=-128&&offset<=127);program[index]=offset&255;}
  b.set(program,0x150);return checksum(b);
}
const digest=buffer=>createHash('sha256').update(new Uint8Array(buffer)).digest('hex');
test('validates GB/GBC mode, header checksum, exact size and supported cartridge types',()=>{
  assert.equal(validateGb(fixture(0)).mode,'gb');assert.equal(validateGb(fixture(0x80)).mode,'gbc');assert.equal(validateGb(fixture(0xc0)).mode,'gbc');
  assert.equal(validateGb(fixture(0,3,2,3)).ramBytes,32768);
  for(const invalid of [new Uint8Array(10),new Uint8Array(MAX_GB_BYTES+1),fixture().slice(0,30000),fixture(0,0x19,1),fixture(0,1,1,3),fixture(0,0,1),fixture(0,3,1,0)])assert.throws(()=>validateGb(invalid));
  const corrupted=fixture();corrupted[0x134]^=1;assert.throws(()=>validateGb(corrupted),/contrôle/);
  const sgb=fixture();sgb[0x146]=3;checksum(sgb);assert.throws(()=>validateGb(sgb),/Super Game Boy/);
});
test('GB and GBC core boot without any BIOS and execute a changing original framebuffer',()=>{
  for(const flag of [0,0x80,0xc0]){
    const engine=createGbCore(fixture(flag));assert.equal(engine.core.usedBootROM,false);assert.equal(engine.core.GBBOOTROM.length,0);assert.equal(engine.core.GBCBOOTROM.length,0);
    assert.ok(engine.core.ffxxDump.slice(128,255).every(x=>x===0));
    let frame;for(let i=0;i<8;i++)frame=engine.frame();
    const before=digest(frame);assert.equal(frame.byteLength,GB_WIDTH*GB_HEIGHT*4);
    engine.input(4,true);for(let i=0;i<5;i++)frame=engine.frame();
    assert.notEqual(digest(frame),before,'display responds to A, mode '+flag);
    if(flag){const rgba=new Uint8Array(frame);assert.ok(rgba.some((v,i)=>i%4===0&&v!==rgba[i+1]),'CGB produces colored pixels');}
  }
});
test('MBC1 switches real ROM banks and volatile RAM banks',()=>{
  const b=fixture(0,3,2,3);
  b.fill(0x11,0x4000,0x8000);b.fill(0x22,0x8000,0xc000);
  const engine=createGbCore(b),core=engine.core;
  assert.equal(core.memoryRead(0x4000),0x11);core.memoryWrite(0x2000,2);assert.equal(core.memoryRead(0x4000),0x22);
  core.memoryWrite(0x0000,0x0a);core.memoryWrite(0xa000,0x37);assert.equal(core.memoryRead(0xa000),0x37);
  core.memoryWrite(0x6000,1);core.memoryWrite(0x4000,1);core.memoryWrite(0xa000,0x74);assert.equal(core.memoryRead(0xa000),0x74);
  core.memoryWrite(0x4000,0);assert.equal(core.memoryRead(0xa000),0x37);
});
function worker(){
  const w=new Worker(new URL('./fixtures/nes-host.mjs',import.meta.url),{workerData:new URL('../public/retro/gb-worker.mjs',import.meta.url).href});
  return {addEventListener(type,fn){w.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(data,transfer)=>w.postMessage(data,transfer),terminate:()=>w.terminate()};
}
function canvas(){
  const events=new Map(),frames=[];
  const surface={width:640,height:360,dataset:{},focus(){},addEventListener(t,fn){events.set(t,fn);},removeEventListener(t){events.delete(t);},getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(img){frames.push(new Uint8ClampedArray(img.data).buffer);},clearRect(){}};}};
  return {surface,events,frames,press(type,code){events.get(type)?.({code,preventDefault(){}});}};
}
async function until(predicate){for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');}
test('real Game Boy Worker boots both modes; manager controls keyboard, pause, step and cleanup', {timeout:15000},async()=>{
  for(const mode of [0,0x80]){
    let scheduled=null,terminated=0;
    const c=canvas(),m=new RuntimeManager();
    m.register(createGbAdapter({spawn:()=>{const w=worker();return {...w,terminate(){terminated++;return w.terminate();}}},schedule:fn=>{scheduled=fn;return 1},cancel:()=>{scheduled=null;},timeoutMs:4000}));
    await m.stageFile(new File([fixture(mode)],mode?'original.gbc':'original.gb'));assert.equal(m.snapshot.systemId,'gb');
    try{
      await m.start(c.surface);assert.equal(c.surface.width,160);assert.equal(c.surface.height,144);await m.pause();
      for(let i=0;i<7;i++)await m.step();const before=digest(c.frames.at(-1));await m.resume();c.press('keydown','KeyX');
      for(let i=0;i<5;i++){const count=c.frames.length;await until(()=>scheduled);scheduled();await until(()=>c.frames.length>count);}
      assert.notEqual(digest(c.frames.at(-1)),before);await m.pause();const n=c.frames.length;await m.step();assert.equal(c.frames.length,n+1);
      await m.stop();assert.equal(terminated,1);assert.equal(c.events.size,0);assert.equal(m.snapshot.phase,'idle');assert.equal(c.surface.dataset.frame,'0');
    }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
  }
});
test('vendor manifest checks patched core and license, no legacy network or DOM calls',async()=>{
  const root=new URL('../public/retro/vendor/gameboy-online/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.license,'MIT');
  for(const [path,sum] of Object.entries(manifest.sha256)){const bytes=await readFile(new URL(path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),sum);}
  const source=await readFile(new URL('core.mjs',root),'utf8');assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|eval|localStorage|XAudioServer)\s*\(|document\.createElement/);
});
