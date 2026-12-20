import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createGbCore} from '../public/retro/gb-core-host.mjs';
import {createGbAdapter,createGbAudio} from '../public/retro/gb-adapter.mjs';
import {validateGb,GB_WIDTH,GB_HEIGHT,MAX_GB_BYTES,GB_AUDIO_RATE,GB_MAX_AUDIO_FLOATS} from '../public/retro/gb-format.mjs';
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
  for(const invalid of [new Uint8Array(10),new Uint8Array(MAX_GB_BYTES+1),fixture().slice(0,30000),fixture(0,0x1c,1),fixture(0,1,1,3),fixture(0,0,1),fixture(0,3,1,0)])assert.throws(()=>validateGb(invalid));
  const corrupted=fixture();corrupted[0x134]^=1;assert.throws(()=>validateGb(corrupted),/contrôle/);
  const sgb=fixture();sgb[0x146]=3;checksum(sgb);assert.equal(validateGb(sgb).sgbEnhanced,true);sgb[0x146]=1;checksum(sgb);assert.throws(()=>validateGb(sgb),/Super Game Boy/);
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

test('MBC2 decodes address bit 8 and mirrors 512 four-bit RAM cells',()=>{
  const b=fixture(0,5,3);b.fill(0x12,0x4000,0x8000);b.fill(0x34,0x8000,0xc000);
  const c=createGbCore(b).core;assert.equal(c.memoryRead(0x4000),0x12);
  c.memoryWrite(0x3100,2);assert.equal(c.memoryRead(0x4000),0x34);
  c.memoryWrite(0x3100,0);assert.equal(c.memoryRead(0x4000),0x12);
  assert.equal(c.memoryRead(0xa000),255);
  c.memoryWrite(0x2000,0x0a);c.memoryWrite(0xa1ff,0xab);assert.equal(c.memoryRead(0xa1ff),0xfb);assert.equal(c.memoryRead(0xbfff),0xfb);
  c.memoryWrite(0x0100,2);assert.equal(c.memoryRead(0xa1ff),0xfb);
  c.memoryWrite(0x0000,0);assert.equal(c.memoryRead(0xa1ff),255);
});
test('MBC3 without RTC switches ROM/RAM but rejects RTC register access',()=>{
  const b=fixture(0x80,0x13,3,3);b.fill(0x10,0x4000,0x8000);b.fill(0x20,0x8000,0xc000);
  const c=createGbCore(b).core;assert.equal(c.cTIMER,false);c.memoryWrite(0x2000,2);assert.equal(c.memoryRead(0x4000),0x20);
  c.memoryWrite(0x2000,0);assert.equal(c.memoryRead(0x4000),0x10);
  c.memoryWrite(0,10);c.memoryWrite(0xa000,0x12);c.memoryWrite(0x4000,2);c.memoryWrite(0xa000,0x34);
  assert.equal(c.memoryRead(0xa000),0x34);c.memoryWrite(0x4000,0);assert.equal(c.memoryRead(0xa000),0x12);
  c.memoryWrite(0x4000,8);c.memoryWrite(0xa000,0x77);assert.equal(c.memoryRead(0xa000),0xff);
});
test('MBC5 9-bit ROM bank register (8 MiB), bank zero and 128 KiB RAM banks', {timeout:10000},()=>{
  const b=fixture(0x80,0x1b,8,4);
  b[0x4000]=0x11;b[256*0x4000]=0x88;b[257*0x4000]=0x99;b[0]=0x5a;
  const c=createGbCore(b).core;assert.equal(c.memoryRead(0x4000),0x11);
  c.memoryWrite(0x2000,0);c.memoryWrite(0x3000,1);assert.equal(c.memoryRead(0x4000),0x88);
  c.memoryWrite(0x2000,1);assert.equal(c.memoryRead(0x4000),0x99);
  c.memoryWrite(0x3000,0);c.memoryWrite(0x2000,0);assert.equal(c.memoryRead(0x4000),0x5a);
  c.memoryWrite(0,10);c.memoryWrite(0xa000,0x37);c.memoryWrite(0x4000,15);c.memoryWrite(0xa000,0x15);assert.equal(c.memoryRead(0xa000),0x15);
  c.memoryWrite(0x4000,0);assert.equal(c.memoryRead(0xa000),0x37);
});
test('no phantom external RAM on MBC1/3/5 ROM-only boards; unsupported variants stay closed',()=>{
  for(const type of [1,0x11,0x19]){
    const c=createGbCore(fixture(0,type,1)).core;c.memoryWrite(0,10);c.memoryWrite(0xa000,0x45);assert.equal(c.memoryRead(0xa000),255);assert.equal(c.MBCRam.length,0);
  }
  for(const b of [fixture(0,0x0f,1,2),fixture(0,0x10,1,0),fixture(0,0x1c,1),fixture(0,5,4),fixture(0,0x13,7,3),fixture(0,0x1b,1,1)])assert.throws(()=>validateGb(b));
});
function toneFixture(mode){
  const b=fixture(mode);b.fill(0,0x150,0x200);
  const p=[0xf3],ldh=(r,v)=>p.push(0x3e,v,0xe0,r);
  ldh(0x26,0);ldh(0x26,0x80);ldh(0x24,0x77);ldh(0x25,0x11);
  ldh(0x10,0);ldh(0x11,0x80);ldh(0x12,0xf0);ldh(0x13,0);ldh(0x14,0x87);
  p.push(0x18,0xfe);b.set(p,0x150);return b;
}
test('real GB and GBC APU output bounded, alternating PCM at the native sample rate',()=>{
  for(const flag of [0,0x80]){
    const e=createGbCore(toneFixture(flag));let count=0,min=1,max=-1,all=[];
    for(let i=0;i<8;i++){e.frame();const pcm=new Float32Array(e.takeAudio());
      assert.ok(pcm.length>0&&pcm.length<=GB_MAX_AUDIO_FLOATS&&pcm.length%2===0);
      count+=pcm.length/2;for(const sample of pcm){assert.ok(Number.isFinite(sample)&&Math.abs(sample)<=1);min=Math.min(min,sample);max=Math.max(max,sample);}
      if(i>=2)all.push(...pcm);assert.equal(e.takeAudio().byteLength,0);
    }
    assert.ok(max-min>0.03,'audio variation '+flag);
    assert.ok(Math.abs(count-8*GB_AUDIO_RATE*(70224/4194304))<20,'correct sample count');
    const average=all.reduce((a,b)=>a+b,0)/all.length;assert.ok(Math.abs(average)<0.2,'DC blocker');
    e.core.memoryWrite(0xff26,0);e.frame();const silence=new Float32Array(e.takeAudio());assert.ok(silence.every(v=>v===0));
  }
});
test('Game Boy PCM sink uses native sample rate and adapter only plays during execution', {timeout:10000},async()=>{
  let rate;
  class FakeContext{
    constructor(){this.state='running';this.currentTime=1;this.destination={};}
    createGain(){return {gain:{value:1},connect(){},disconnect(){}};}
    createBuffer(c,n,r){rate=r;return {duration:n/r,getChannelData:()=>new Float32Array(n)};}
    createBufferSource(){return {connect(){},start(){},stop(){},disconnect(){}};}
    close(){return Promise.resolve();}
  }
  const sink=createGbAudio({AudioContextClass:FakeContext});assert.ok(sink.push(new Float32Array(1500).buffer));assert.equal(rate,GB_AUDIO_RATE);sink.close();
  let callback,played=0,flushed=0,closed=0;
  const c=canvas(),m=new RuntimeManager();m.register(createGbAdapter({spawn:worker,schedule:fn=>{callback=fn;return 1},cancel:()=>{callback=null;},audioFactory:()=>({push(buffer){assert.ok(buffer.byteLength>0);played++;},unlock(){},flush(){flushed++;},close(){closed++;}})}));
  await m.stageFile(new File([toneFixture(0x80)],'tone.gbc'));
  try{await m.start(c.surface);assert.equal(played,0);callback();await until(()=>played>0);await m.pause();const before=played;await m.step();assert.equal(played,before);assert.ok(flushed>0);await m.stop();assert.equal(closed,1);}
  finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
test('production Worker boots MBC2, MBC3 and MBC5 synthetic cartridges', {timeout:12000},async()=>{
  for(const [type,size,ram] of [[6,2,0],[0x13,2,3],[0x1b,2,3]]){
    const c=canvas(),m=new RuntimeManager();m.register(createGbAdapter({spawn:worker,schedule:()=>1,cancel:()=>{},timeoutMs:4000}));
    await m.stageFile(new File([fixture(0x80,type,size,ram)],'banked.gbc'));
    try{await m.start(c.surface);await m.pause();await m.step();assert.equal(c.frames.length,2);}
    finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
  }
});

test('MBC3 RTC variants and SGB-enhanced flag work in ordinary GB/CGB mode',()=>{
  for(const [type,ram] of [[0x0f,0],[0x10,3]]){
    const rom=fixture(0x80,type,6,ram);rom[0x146]=3;checksum(rom);
    const engine=createGbCore(rom);assert.equal(engine.details.rtc,true);assert.equal(engine.details.mode,'gbc');assert.equal(engine.details.sgbEnhanced,true);
    assert.equal(engine.core.MBCRam.length,type===0x10?32768:0);
    for(let i=0;i<4;i++)engine.frame();
    assert.equal(engine.core.stopEmulator,1);
  }
  assert.throws(()=>validateGb(fixture(0,0x1c,1)),/type 0x1C/);
});
test('MBC3 RTC latches, RAM enable gate, halt/resume and 512-day rollover',()=>{
  let t=1000;
  const engine=createGbCore(fixture(0x80,0x10,6,3),{now:()=>t}),c=engine.core;
  const select=reg=>c.memoryWrite(0x4000,reg);
  const write=(reg,value)=>{select(reg);c.memoryWrite(0xa000,value);};
  const read=reg=>{select(reg);return c.memoryRead(0xa000);};
  const latch=()=>{c.memoryWrite(0x6000,0);c.memoryWrite(0x6000,1);};
  assert.equal(read(8),0xff);c.memoryWrite(0,10);
  write(8,59);write(9,59);write(10,23);write(11,255);write(12,1);
  latch();assert.deepEqual([8,9,10,11,12].map(read),[59,59,23,255,1]);
  t+=1000;assert.equal(read(8),59); // frozen latched value
  c.memoryWrite(0x6000,1);assert.equal(read(8),59); // requires new 0->1
  latch();assert.deepEqual([8,9,10,11,12].map(read),[0,0,0,0,128]);
  write(12,0x40);t+=9000;latch();assert.deepEqual([read(8),read(12)],[0,64]);
  write(12,0);t+=3500;latch();assert.equal(read(8),3);t+=500;latch();assert.equal(read(8),4);
  write(3,0x5a);assert.equal(read(3),0x5a);assert.equal(read(8),4);
  c.memoryWrite(0,0);assert.equal(read(8),255);assert.equal(read(3),255);
});
test('RTC-only MBC3 has no fictitious SRAM but RTC registers remain accessible',()=>{
  let t=0;const c=createGbCore(fixture(0,0x0f,1,0),{now:()=>t}).core;
  c.memoryWrite(0,10);c.memoryWrite(0x4000,0);c.memoryWrite(0xa000,77);assert.equal(c.memoryRead(0xa000),255);
  c.memoryWrite(0x4000,8);c.memoryWrite(0xa000,10);t=6000;c.memoryWrite(0x6000,0);c.memoryWrite(0x6000,1);
  assert.equal(c.memoryRead(0xa000),16);assert.equal(c.MBCRam.length,0);
});
test('actual production Worker accepts 2 MiB RTC cartridge with SGB enhancement', {timeout:12000},async()=>{
  const b=fixture(0x80,0x10,6,3);b[0x146]=3;checksum(b);
  const c=canvas(),m=new RuntimeManager();let terminated=0;
  m.register(createGbAdapter({spawn:()=>{const w=worker();return {...w,terminate(){terminated++;return w.terminate();}}},schedule:()=>1,cancel:()=>{},timeoutMs:4000}));
  await m.stageFile(new File([b],'rtc-enhanced.gbc'));
  try{await m.start(c.surface);await m.pause();await m.step();assert.equal(c.frames.length,2);await m.stop();assert.equal(terminated,1);}
  finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
