import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createNesAdapter} from '../public/retro/nes-adapter.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
import NES from '../public/retro/vendor/jsnes/src/nes.js';
import {createNesAudio} from '../public/retro/nes-audio.mjs';
import {validateNes,MAX_NES_BYTES,NES_WIDTH,NES_HEIGHT,NES_AUDIO_RATE,MAX_AUDIO_FLOATS,NES_MAPPERS} from '../public/retro/nes-format.mjs';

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
  for(const [index,value] of [[6,0x50],[6,4],[7,8],[9,1]]){const copy=valid.slice();copy[index]=value;assert.throws(()=>validateNes(copy));}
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

function bankFixture(mapper,prg,chr) {
  const b=new Uint8Array(16+prg*16384+chr*8192);
  b.set([0x4e,0x45,0x53,0x1a,prg,chr,(mapper&15)<<4,mapper&0xf0]);
  for(let bank=0;bank<prg*2;bank++)b.fill(0x20+bank,16+bank*8192,16+(bank+1)*8192);
  for(let bank=0;bank<chr*8;bank++)b.fill(0x80+bank,16+prg*16384+bank*1024,16+prg*16384+(bank+1)*1024);
  return b;
}
const boards=[[0,1,1],[1,4,2],[2,4,0],[3,2,2],[4,4,4],[7,4,0]];
function board(mapper,prg,chr){const b=bankFixture(mapper,prg,chr);assert.deepEqual(validateNes(b),{mapper,prg,chr});const core=new NES({emulateSound:false});core.loadROM(b);return core;}
test('NROM keeps fixed PRG banks',()=>{
  const core=board(0,1,1);assert.equal(core.cpu.mem[0x8000],0x20);assert.equal(core.cpu.mem[0xc000],0x20);
});
test('MMC1 shifts five bits into PRG and CHR bank selectors',()=>{
  const core=board(1,4,2);
  const write=(address,value)=>{for(let i=0;i<5;i++)core.mmap.write(address,(value>>i)&1);};
  assert.equal(core.cpu.mem[0x8000],0x20);write(0x8000,0x1c);write(0xe000,1);
  assert.equal(core.cpu.mem[0x8000],0x22);assert.equal(core.cpu.mem[0xc000],0x26);
  write(0xa000,2);assert.equal(core.ppu.vramMem[0],0x88);
});
test('UxROM switches 16 KiB while preserving the fixed last bank',()=>{
  const core=board(2,4,0);assert.equal(core.cpu.mem[0x8000],0x20);core.mmap.write(0x8000,2);
  assert.equal(core.cpu.mem[0x8000],0x24);assert.equal(core.cpu.mem[0xc000],0x26);
});
test('CNROM switches 8 KiB CHR; PRG remains fixed',()=>{
  const core=board(3,2,2);assert.equal(core.ppu.vramMem[0],0x80);core.mmap.write(0x8000,1);
  assert.equal(core.ppu.vramMem[0],0x88);assert.equal(core.cpu.mem[0x8000],0x20);
});
test('MMC3 switches 8 KiB PRG and 1 KiB CHR using command registers',()=>{
  const core=board(4,4,4);core.mmap.write(0x8000,6);core.mmap.write(0x8001,3);
  assert.equal(core.cpu.mem[0x8000],0x23);assert.equal(core.cpu.mem[0xe000],0x27);
  core.mmap.write(0x8000,2);core.mmap.write(0x8001,5);
  assert.equal(core.ppu.vramMem[0x1000],0x85);
});
test('AxROM changes 32 KiB bank and single-screen mirroring',()=>{
  const core=board(7,4,0);core.mmap.write(0x8000,0x11);
  assert.equal(core.cpu.mem[0x8000],0x24);assert.equal(core.cpu.mem[0xc000],0x26);
  assert.equal(core.ppu.currentMirroring,core.rom.SINGLESCREEN_MIRRORING2);
});
test('cart sizes outside the allowed board families are rejected',()=>{
  for(const [mapper,prg,chr] of [[5,2,1],[2,1,0],[2,4,1],[3,2,0],[4,1,1],[4,4,0],[7,3,0],[7,2,1],[1,3,1]])assert.throws(()=>validateNes(bankFixture(mapper,prg,chr)));
});
function bootFixture(mapper,prg,chr){
  const b=bankFixture(mapper,prg,chr),program=fixture().subarray(16,16+16384);
  b.set(program,16);b.set([0,0x80,0,0x80,0,0x80],16+prg*16384-6);
  return b;
}
test('all six allowed mapper families boot original 6502 code in the production Worker', {timeout:15000},async()=>{
  for(const [mapper,prg,chr] of boards){
    const c=canvas(),m=new RuntimeManager();m.register(createNesAdapter({spawn:makeWorker,schedule:()=>1,cancel:()=>{},timeoutMs:4000}));
    await m.stageFile(new File([bootFixture(mapper,prg,chr)],'fixture.nes'));
    try{await m.start(c.surface);await m.pause();await m.step();assert.equal(c.frames.length,2,NES_MAPPERS[mapper]);assert.equal(c.frames[1][3],255);}
    finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
  }
});
function toneFixture(){
  const b=fixture(),prg=b.subarray(16,16+16384);prg.fill(0xea);
  // Original program: enable pulse 1, constant volume, fixed period, then loop.
  const program=[0x78,0xd8,0xa9,1,0x8d,0x15,0x40,0xa9,0xbf,0x8d,0,0x40,0xa9,0,0x8d,1,0x40,0xa9,0x40,0x8d,2,0x40,0xa9,8,0x8d,3,0x40,0x4c,0x1b,0x80];
  prg.set(program);prg.set([0,0x80,0,0x80,0,0x80],0x3ffa);return b;
}
test('production Worker generates bounded, changing stereo PCM from original tone ROM', {timeout:10000},async()=>{
  const w=makeWorker();let pending,id=0;
  w.addEventListener('message',e=>pending?.(e.data));w.addEventListener('error',()=>{});
  const command=(type,data={},transfer=[])=>new Promise((resolve,reject)=>{
    const seq=++id,timer=setTimeout(()=>reject(Error('worker timeout')),4000);
    pending=response=>{if(response.id!==seq)return;clearTimeout(timer);response.ok?resolve(response):reject(Error(response.error));};
    w.postMessage({id:seq,type,...data},transfer);
  });
  const b=toneFixture();try{
    await command('load',{bytes:b.buffer},[b.buffer]);
    let peak=0,min=1,max=-1,frames=0;
    for(let i=0;i<5;i++){const reply=await command('frame'),pcm=new Float32Array(reply.audio);
      assert.ok(pcm.length>0&&pcm.length<=MAX_AUDIO_FLOATS&&pcm.length%2===0);
      for(const sample of pcm){assert.ok(Number.isFinite(sample));peak=Math.max(peak,Math.abs(sample));min=Math.min(min,sample);max=Math.max(max,sample);}
      frames+=pcm.length/2;
    }
    assert.ok(peak>0.01&&max-min>0.01);assert.ok(frames>3000&&frames<5000);
  }finally{w.terminate();}
});
test('Web Audio queue clamps PCM, caps lead, mutes, flushes and closes',()=>{
  let ctx,stopped=0,disconnected=0,closed=0,lastGain,lastSource;const statuses=[];
  class FakeContext{
    constructor(){ctx=this;this.state='running';this.currentTime=1;this.destination={};}
    createGain(){return lastGain={gain:{value:1},connect(){},disconnect(){}};}
    createBuffer(channels,n,rate){assert.equal(channels,2);assert.equal(rate,NES_AUDIO_RATE);const output=[new Float32Array(n),new Float32Array(n)];return {output,duration:n/rate,getChannelData:i=>output[i]};}
    createBufferSource(){return lastSource={connect(){},start(t){this.startTime=t;},stop(){stopped++;},disconnect(){disconnected++;}};}
    close(){closed++;this.state='closed';return Promise.resolve();}
  }
  const audio=createNesAudio({AudioContextClass:FakeContext,onStatus:s=>statuses.push(s)});
  const pcm=new Float32Array(1600);pcm.set([2,-2,NaN,0.5]);
  assert.equal(audio.push(pcm.buffer),true);assert.deepEqual(Array.from(lastSource.buffer.output[0].slice(0,2)),[1,0]);assert.deepEqual(Array.from(lastSource.buffer.output[1].slice(0,2)),[-1,0.5]);
  assert.ok(lastSource.startTime>ctx.currentTime&&lastGain.gain.value<1);
  let accepted=1;for(let i=0;i<50;i++)if(audio.push(pcm.buffer))accepted++;
  assert.ok(accepted<=12);audio.setMuted(true);assert.equal(audio.push(pcm.buffer),false);assert.equal(lastGain.gain.value,0);assert.equal(stopped,accepted);
  audio.setMuted(false);assert.equal(audio.push(pcm.buffer),true);audio.flush();assert.ok(disconnected>0);
  audio.close();audio.close();assert.equal(closed,1);assert.equal(audio.push(pcm.buffer),false);assert.ok(statuses.includes('muted')&&statuses.includes('ready')&&statuses.includes('inactive'));
});

test('adapter plays actual PCM only while running, flushes on pause and closes on stop', {timeout:8000},async()=>{
  const c=canvas();let callback,played=0,flushed=0,closed=0;
  const audioFactory=()=>({push(buffer){assert.ok(new Float32Array(buffer).length>0);played++;},unlock(){},flush(){flushed++;},close(){closed++;}});
  const m=new RuntimeManager();m.register(createNesAdapter({spawn:makeWorker,schedule:fn=>{callback=fn;return 1},cancel:()=>{callback=null;},audioFactory,timeoutMs:4000}));
  await m.stageFile(new File([toneFixture()],'tone.nes'));
  try{
    await m.start(c.surface);assert.equal(played,0);callback();
    for(let n=0;n<200&&played===0;n++)await new Promise(r=>setTimeout(r,5));
    assert.equal(played,1);await m.pause();assert.ok(flushed>=1);const before=played;await m.step();assert.equal(played,before);
    await m.stop();assert.equal(closed,1);
  }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
