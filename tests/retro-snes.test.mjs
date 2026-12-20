import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {snesFixture,setSnesChecksum,snesToneFixture,snesToneProgram,snesMappedFixture} from './fixtures/snes-rom.mjs';
import {createSnesCore} from '../public/retro/snes-core-host.mjs';
import {createSnesAdapter} from '../public/retro/snes-adapter.mjs';
import {validateSnes,normalizeSnes,snesChecksum,SNES_WIDTH,SNES_HEIGHT,SNES_AUDIO_RATE,SNES_MAX_AUDIO_FLOATS} from '../public/retro/snes-format.mjs';
import {SnesApu} from '../public/retro/snes-apu.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
const pixel=buffer=>Array.from(new Uint8Array(buffer,4*(240*512+256),4));
const red=[254,0,0,255],green=[0,254,0,255];
test('SNES rejects unsupported formats, headers, sizes, checksum and reset vector',()=>{
  assert.equal(validateSnes(snesFixture()).mode,'lorom');
  for(const [offset,value] of [[0x7fd5,0x22],[0x7fd5,0x31],[0x7fd6,0x03],[0x7fd8,1],[0x7fd9,2],[0x7fd7,6],[0x7ffd,0x70]]){
    const b=snesFixture();b[offset]=value;assert.throws(()=>validateSnes(setSnesChecksum(b)));
  }
  const b=snesFixture();b[0]^=1;assert.match(validateSnes(b).warnings.join(),/contrôle/,'a wrong checksum is reported, not fatal');
  for(const len of [0,32767,32768+512,3*32768,8*1024*1024])assert.throws(()=>validateSnes(new Uint8Array(len)));
});
// Mirrored checksum for a ROM whose size is not a power of two.
const withChecksum=b=>{b.fill(0,0x7fdc,0x7fe0);const {sum}=snesChecksum(b),total=(sum+0x1fe)&0xffff,inv=total^0xffff;b.set([inv&255,inv>>8,total&255,total>>8],0x7fdc);return b;};
test('SNES accepts copier headers and non power-of-two sizes, and explains every refusal',()=>{
  const plain=snesFixture(),copier=new Uint8Array(512+plain.length);copier.set(plain,512);
  const d=validateSnes(copier);assert.equal(d.copierHeader,true);assert.equal(d.romBytes,32768);assert.match(d.warnings.join(),/copieur/);
  assert.deepEqual(normalizeSnes(copier).bytes,plain);
  const odd=new Uint8Array(3*32768);odd.set(plain);odd[0x7fd7]=7;withChecksum(odd);// 96 KiB data, 128 KiB declared
  const o=validateSnes(odd);assert.equal(o.romBytes,98304);assert.deepEqual(o.warnings,[]);
  assert.throws(()=>validateSnes(new Uint8Array(32768+100)),/ni ROM brute/);
  assert.throws(()=>validateSnes(new Uint8Array(8*1024*1024)),/ExHiROM/);
  for(const [offset,value,re] of [[0x7fd9,2,/PAL/],[0x7fd9,9,/PAL/],[0x7fd6,0x03,/coprocesseur/],[0x7fd5,0x23,/SA-1/],[0x7fd7,7,/incomplète/]]){
    const b=snesFixture();b[offset]=value;assert.throws(()=>validateSnes(setSnesChecksum(b)),re);
  }
});
test('the SNES core runs a ROM with a copier header and a 96 KiB mirrored ROM',()=>{
  const plain=snesFixture(),copier=new Uint8Array(512+plain.length);copier.set(plain,512);
  const odd=new Uint8Array(3*32768);odd.set(plain);odd[0x7fd7]=7;withChecksum(odd);
  for(const rom of [copier,odd]){const engine=createSnesCore(rom);let px;for(let i=0;i<4;i++)px=engine.frame();assert.deepEqual(pixel(px),red);}
});
test('original 65C816 ROM produces a real PPU image and reacts to SNES joypad B',()=>{
  const engine=createSnesCore(snesFixture());
  assert.equal(engine.core.apu.phase,'ready');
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
test('SPC upload service acknowledges 16-bit writes, counter wrap, new block and execution',()=>{
  const apu=new SnesApu(),wait=()=>{for(let i=0;i<10;i++)apu.cycle();};
  const command=(index,address,mode)=>{apu.cpuWrite(2,address&255);apu.cpuWrite(3,address>>8);apu.cpuWrite(0,index);apu.cpuWrite(1,mode);wait();assert.equal(apu.cpuRead(0),index);};
  assert.deepEqual([apu.cpuRead(0),apu.cpuRead(1)],[0xaa,0xbb]);
  command(0xcc,0x300,1);
  for(let i=0;i<260;i++){apu.cpuWrite(1,(i+17)&255);apu.cpuWrite(0,i&255);wait();assert.equal(apu.cpuRead(0),i&255);}
  assert.deepEqual([...apu.ram.slice(0x3ff,0x404)],[16,17,18,19,20]);
  command(5,0x500,1);
  // One original SPC instruction and a self-loop; writes $72 to port 0.
  for(const [i,v] of [0x8f,0x72,0xf4,0x2f,0xfe].entries()){apu.cpuWrite(1,v);apu.cpuWrite(0,i);wait();}
  apu.cpuWrite(2,0);apu.cpuWrite(3,5);apu.cpuWrite(1,0);apu.cpuWrite(0,6);
  for(let i=0;i<30;i++)apu.cycle();assert.equal(apu.phase,'running');assert.equal(apu.cpuRead(0),0x72);
  assert.throws(()=>apu.read(0xffc1),/firmware IPL/);
  apu.write(0xf1,0);apu.write(0xffc1,0x5a);assert.equal(apu.read(0xffc1),0x5a);
});
test('SPC timer counters are readable and cleared, plus CPU port mirrors',()=>{
  const apu=new SnesApu();apu.write(0xfc,2);apu.write(0xf1,4);
  for(let i=0;i<65;i++)apu.cycle();assert.equal(apu.read(0xff),2);assert.equal(apu.read(0xff),0);
  apu.cpuWrite(2,0x55);assert.equal(apu.read(0xf6),0x55);apu.write(0xf1,0x20);assert.equal(apu.read(0xf6),0);
});
test('original 65C816 uploads an original SPC program and BRR sample; DSP generates real stereo PCM',()=>{
  const engine=createSnesCore(snesToneFixture());let sound;
  for(let i=0;i<4;i++){engine.frame();sound=new Float32Array(engine.takeAudio());}
  assert.equal(engine.core.apu.phase,'running');assert.equal(engine.core.apu.cpuRead(0),0x57);
  assert.deepEqual(engine.core.apu.ram.slice(0x200,0x409),snesToneProgram());
  assert.equal(sound.length,1068);assert.ok(sound.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
  assert.ok(sound.some(v=>v>0.1)&&sound.some(v=>v< -0.1));assert.ok(sound.some((v,i)=>i%2===0&&v!==sound[i+1]));
  assert.equal(engine.takeAudio().byteLength,0);assert.equal(SNES_AUDIO_RATE,32040);assert.ok(sound.length<=SNES_MAX_AUDIO_FLOATS);
});
test('LoROM and HiROM slow/fast headers and simple SRAM are accurately sized and mirrored',()=>{
  for(const hirom of [false,true])for(const fast of [false,true]){
    const engine=createSnesCore(snesMappedFixture({hirom,fast,ramExp:5,battery:true})),cart=engine.core.cart;
    assert.equal(engine.details.mode,hirom?'hirom':'lorom');assert.equal(engine.details.fastRom,fast);
    assert.equal(engine.details.ramBytes,32768);assert.equal(cart.sram.length,32768);assert.equal(engine.details.battery,true);
    assert.deepEqual(pixel(engine.frame()),red);
    if(hirom){
      assert.equal(cart.read(0xc1,0),0x71);assert.equal(cart.read(0xc3,0),0x71);
      cart.write(0x23,0x6000,0x8a);assert.equal(cart.read(0xa3,0x6000),0x8a);assert.equal(cart.sram[24576],0x8a);
      cart.write(0xc0,0x6000,0x43);assert.equal(cart.sram[0],0);
    }else{
      cart.write(0x70,0x1420,0x9b);assert.equal(cart.read(0xf0,0x1420),0x9b);assert.equal(cart.sram[0x1420],0x9b);
      cart.write(0x70,0x9420,0x44);assert.equal(cart.sram[0x1420],0x9b);
    }
    engine.core.reset(true);assert.ok(cart.sram.every(v=>v===0));
  }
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
test('real SNES Worker transfers PCM only while running, pause/stop clear and close audio',{timeout:15000},async()=>{
  let scheduled=null,flushed=0,closed=0;
  const blocks=[],c=canvas(),m=new RuntimeManager();
  m.register(createSnesAdapter({spawn:worker,schedule:fn=>{scheduled=fn;return 1},cancel:()=>{scheduled=null;},timeoutMs:4000,
    audioFactory:()=>({unlock(){},flush(){flushed++;},close(){closed++;},push(buffer){blocks.push(new Float32Array(buffer));}})}));
  await m.stageFile(new File([snesToneFixture()],'tone.sfc'));
  try{
    await m.start(c.surface);assert.equal(blocks.length,0);
    for(let i=0;i<3;i++){const n=blocks.length;await until(()=>scheduled);const fn=scheduled;scheduled=null;fn();await until(()=>blocks.length>n);}
    assert.ok(blocks.some(block=>block.length===1068&&block.some(v=>Math.abs(v)>0.1)));
    await m.pause();const n=blocks.length;assert.ok(flushed>=1);await m.step();assert.equal(blocks.length,n);
    await m.stop();assert.equal(closed,1);
  }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
});
test('SNES vendor hashes and license match; no audio firmware or external APIs',async()=>{
  const root=new URL('../public/retro/vendor/snesjs/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.license,'MIT');
  for(const [path,sum] of Object.entries(manifest.sha256)){const bytes=await readFile(new URL(path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),sum);}
  const source=await readFile(new URL('core.mjs',root),'utf8');
  const audioSource=await readFile(new URL('audio-core.mjs',root),'utf8');
  assert.doesNotMatch(source+audioSource,/\b(?:fetch|XMLHttpRequest|WebSocket|eval|localStorage)\s*\(|document\.createElement|bootRom\s*=|IPLROM\s*=/i);
});
