import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateMd,MD_WIDTH,MD_HEIGHT,MD_NTSC_AUDIO_RATE,MD_PAL_AUDIO_RATE,MD_NTSC_FRAME_MS,MD_PAL_FRAME_MS,MD_MAX_AUDIO_FLOATS} from '../public/retro/md-format.mjs';
import {createMdCore} from '../public/retro/md-core-host.mjs';
import {createMdModule} from '../public/retro/vendor/mdcore/core.mjs';
import {createMdAdapter,createMdAudio} from '../public/retro/md-adapter.mjs';
import {inspectLocalFile} from '../public/retro/systems.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
import {mdFixture,setMdChecksum} from './fixtures/md-rom.mjs';
const pixel=buffer=>Array.from(new Uint8Array(buffer,4*(240*MD_WIDTH+320),4));
const red=[255,0,0,255],green=[0,255,0,255];
test('MD strict raw cartridge validation, region selection and rejection of unsupported formats',()=>{
  for(const [region,expected,pal] of [['U',2,false],['J',1,false],['E',3,true],['JUE',2,false],['F',2,false],['8',3,true]]){
    const details=validateMd(mdFixture({region}));
    assert.equal(details.region,expected);assert.equal(details.pal,pal);
    assert.equal(details.sampleRate,pal?MD_PAL_AUDIO_RATE:MD_NTSC_AUDIO_RATE);
    assert.equal(details.frameMs,pal?MD_PAL_FRAME_MS:MD_NTSC_FRAME_MS);
  }
  for(const b of [new Uint8Array(32767),new Uint8Array(32768),new Uint8Array(4*1024*1024+2),mdFixture().fill(0,4,8)])assert.throws(()=>validateMd(b));
  assert.match(validateMd(mdFixture({region:'?'})).warnings.join(),/Aucune région/);
  const edits=[[0x100,0x58,/en-tête/],[0x07,0x01,/vecteurs/],[0x01,0x10,/vecteurs/]];
  // Fields the console itself never checks are reported, not fatal (RETRO.04b).
  for(const [offset,value,re] of [[0x1b0,0x52,/non standard/],[0x190,0x4d,/manette standard/],[0x1a7,0x00,/Plage/],[0x200,0x00,/contrôle/]]){
    const b=mdFixture();b[offset]=value;assert.match(validateMd(b).warnings.join(' '),re);
  }
  for(const [offset,value,re] of edits){const b=mdFixture();b[offset]=value;assert.throws(()=>validateMd(b),re);}
});
test('MD header identifies a .bin without confusing it with PS1 or arcade; bounded read',async()=>{
  for(const ext of ['bin','gen','md']){
    const b=mdFixture();
    let sliceEnd;
    const file={name:'lab.'+ext,size:b.length,slice(start,end){sliceEnd=end;return new Blob([b.subarray(start,end)]);}};
    const info=await inspectLocalFile(file);
    assert.equal(sliceEnd,0x110);assert.equal(info.identified,'megadrive');assert.deepEqual(info.candidates,['megadrive']);assert.equal(info.evidence,'header');
  }
  const unknown=await inspectLocalFile(new File([new Uint8Array(512)],'unknown.bin'));
  assert.equal(unknown.identified,null);assert.ok(unknown.candidates.includes('ps1')&&unknown.candidates.includes('arcade'));
});
test('pure JS 68000 VDP/PSG output, control B, H32/H40, actual PAL/NTSC audio cadence',{timeout:15000},()=>{
  for(const region of ['U','J','E'])for(const h32 of [false,true]){
    const e=createMdCore(mdFixture({region,h32})),first=e.frame();e.takeAudio();
    assert.equal(first.byteLength,MD_WIDTH*MD_HEIGHT*4);
    let frame,pcm=[];
    for(let i=0;i<4;i++){frame=e.frame();pcm.push(...new Float32Array(e.takeAudio()));}
    assert.deepEqual(pixel(frame),red);assert.equal(e.core.md_width(),h32?256:320);
    assert.ok(pcm.some(v=>v>0.02)&&pcm.some(v=>v< -0.02));assert.ok(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    e.input(4,true);e.frame();frame=e.frame();assert.deepEqual(pixel(frame),green);
    const block=new Float32Array(e.takeAudio());assert.ok(block.length>0&&block.length<=MD_MAX_AUDIO_FLOATS&&block.length%2===0);
    assert.ok(Math.abs(block.length/2-e.details.sampleRate*e.details.frameMs/1000)<2);
    e.input(4,false);e.frame();assert.deepEqual(pixel(e.frame()),red);assert.equal(e.takeAudio().byteLength>0,true);assert.equal(e.takeAudio().byteLength,0);
  }
});
test('independent generated-module memory and no shared input state',()=>{
  const a=createMdCore(mdFixture()),b=createMdCore(mdFixture());
  assert.notEqual(a.core.memory.buffer,b.core.memory.buffer);
  a.input(4,true);a.frame();a.frame();b.frame();b.frame();
  assert.deepEqual(pixel(a.frame()),green);assert.deepEqual(pixel(b.frame()),red);
  const x=createMdModule();assert.equal(x.memory.buffer.byteLength,16777216);
});
function worker(){
  const w=new Worker(new URL('./fixtures/nes-host.mjs',import.meta.url),{workerData:new URL('../public/retro/md-worker.mjs',import.meta.url).href});
  return {addEventListener(type,fn){w.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(data,transfer)=>w.postMessage(data,transfer),terminate:()=>w.terminate()};
}
function canvas(){
  const events=new Map(),frames=[];
  const surface={width:640,height:360,dataset:{},focus(){},addEventListener(t,fn){events.set(t,fn);},removeEventListener(t){events.delete(t);},getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(img){frames.push(pixel(img.data.buffer));},clearRect(){}};}};
  return {surface,events,frames,press(type,code){events.get(type)?.({code,preventDefault(){}});}};
}
async function until(predicate){for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');}
test('real MD Worker transport, timing locked to region, keyboard and lifecycle',{timeout:15000},async()=>{
  for(const region of ['U','E']){
    let scheduled=null,delay=-1,rate=0,terminated=0,flushed=0,closed=0;
    const c=canvas(),m=new RuntimeManager(),blocks=[];
    m.register(createMdAdapter({spawn:()=>{const w=worker();return {...w,terminate(){terminated++;return w.terminate();}}},schedule:(fn,ms)=>{scheduled=fn;delay=ms;return 1},cancel:()=>{scheduled=null;},now:()=>0,timeoutMs:4000,
      audioFactory:()=>({setSampleRate(v){rate=v;},unlock(){},flush(){flushed++;},close(){closed++;},push(buffer){blocks.push(new Float32Array(buffer));}})}));
    await m.stageFile(new File([mdFixture({region})],'original.bin'));assert.equal(m.snapshot.systemId,'megadrive');
    try{
      await m.start(c.surface);assert.deepEqual([c.surface.width,c.surface.height],[640,480]);assert.equal(blocks.length,0);
      assert.equal(rate,region==='E'?MD_PAL_AUDIO_RATE:MD_NTSC_AUDIO_RATE);
      for(let i=0;i<3;i++){const n=c.frames.length;await until(()=>scheduled);const fn=scheduled;scheduled=null;fn();await until(()=>c.frames.length>n);}
      assert.deepEqual(c.frames.at(-1),red);assert.equal(delay,region==='E'?MD_PAL_FRAME_MS:MD_NTSC_FRAME_MS);
      assert.ok(blocks.some(b=>b.some(v=>Math.abs(v)>0.02)));
      c.press('keydown','KeyZ');for(let i=0;i<2;i++){const n=c.frames.length;await until(()=>scheduled);const fn=scheduled;scheduled=null;fn();await until(()=>c.frames.length>n);}
      assert.deepEqual(c.frames.at(-1),green);await m.pause();const n=c.frames.length,heard=blocks.length;await m.step();assert.equal(c.frames.length,n+1);assert.equal(blocks.length,heard);assert.ok(flushed>=1);
      await m.stop();assert.equal(terminated,1);assert.equal(closed,1);assert.equal(c.events.size,0);assert.equal(m.snapshot.phase,'idle');assert.equal(c.surface.dataset.frame,'0');
    }finally{if(['running','paused','error'].includes(m.snapshot.phase))await m.stop();}
  }
});
test('vendor manifest verified, no runtime wasm, dynamic evaluation or network calls',async()=>{
  const root=new URL('../public/retro/vendor/mdcore/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.license,'MIT');
  for(const [path,sum] of Object.entries(manifest.sha256)){const bytes=await readFile(new URL(path,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),sum);}
  const source=await readFile(new URL('core.mjs',root),'utf8');assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|eval|Function)\s*\(|WebAssembly\s*\.|document\s*\./);
});
test('MD PCM sink accepts NTSC and PAL rates without recreating the context',()=>{
  let contexts=0;
  const rates=[],sources=[];
  class AudioContextMock{
    constructor(){contexts++;this.state='running';this.currentTime=1;this.destination={};}
    createGain(){return {gain:{value:0},connect(){},disconnect(){}};}
    createBuffer(_channels,n,rate){rates.push(rate);return {duration:n/rate,getChannelData:()=>new Float32Array(n)};}
    createBufferSource(){const s={connect(){},disconnect(){},start(){},stop(){this.stopped=true;}};sources.push(s);return s;}
    close(){return Promise.resolve();}
  }
  const audio=createMdAudio({AudioContextClass:AudioContextMock});const pcm=new Float32Array(10).buffer;
  assert.equal(audio.push(pcm),true);audio.setSampleRate(MD_PAL_AUDIO_RATE);assert.equal(sources[0].stopped,true);
  assert.equal(audio.push(pcm),true);assert.deepEqual(rates,[MD_NTSC_AUDIO_RATE,MD_PAL_AUDIO_RATE]);assert.equal(contexts,1);
  audio.close();assert.equal(sources[1].stopped,true);
});
