import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {validateMd,normalizeMd,regionHint,headerRegions,MD_PAL_FRAME_MS,MD_NTSC_FRAME_MS,MD_PAL_AUDIO_RATE} from '../public/retro/md-format.mjs';
import {createMdCore} from '../public/retro/md-core-host.mjs';
import {createMdAdapter,mdGamepadMask,mdGamepadMasks,MD_BUTTONS} from '../public/retro/md-adapter.mjs';
import {prepareMdSave,encodeMdSave,decodeMdSave,mdSaveIdentity,MD_SAVE_PREFIX} from '../public/retro/md-save.mjs';
import {inspectLocalFile} from '../public/retro/systems.mjs';
import {RuntimeManager} from '../public/retro/manager.mjs';
import {mdFixture,mdSramFixture,mdPadFixture,toSmd,setMdChecksum} from './fixtures/md-rom.mjs';
const pixel=buffer=>Array.from(new Uint8Array(buffer,4*(240*640+320),4));
const red=[255,0,0,255],green=[0,255,0,255],blue=[0,0,255,255];
const run=(engine,n=5)=>{let p;for(let i=0;i<n;i++)p=engine.frame();return p;};

// 1. SRAM
test('SRAM cartridges: header range as the core maps it, snapshot only after a write, exact restore',()=>{
  const d=validateMd(mdSramFixture());
  assert.deepEqual({...d.sram},{start:0x200000,end:0x203fff,bytes:0x4000,lanes:'odd',type:0xf8});assert.equal(d.battery,true);
  const first=createMdCore(mdSramFixture());assert.equal(first.save.dirty,false);
  assert.deepEqual(pixel(run(first)),red,'a blank cartridge has no save');assert.equal(first.save.dirty,true);
  const saved=first.save.snapshot();assert.equal(saved.ram.length,0x4000);assert.equal(saved.ram[1],0x5a);assert.equal(first.save.dirty,false);
  const second=createMdCore(mdSramFixture());second.save.restore(saved);
  assert.deepEqual(pixel(run(second)),blue,'the game finds its restored save');
  assert.equal(second.save.snapshot().ram[3],(saved.ram[3]+1)&255,'and keeps counting boots in battery RAM');
  assert.throws(()=>second.save.restore({ram:new Uint8Array(10)}),/incompatible/);
  assert.equal(createMdCore(mdFixture()).save,null,'ROM-only carts have no save slot');
});
test('serial EEPROM carts are refused, odd SRAM declarations are explained',()=>{
  const eeprom=mdSramFixture(),v=new DataView(eeprom.buffer);v.setUint32(0x1b4,0x200001);v.setUint32(0x1b8,0x200001);eeprom[0x1b2]=0xe8;
  assert.throws(()=>validateMd(setMdChecksum(eeprom)),/EEPROM/);
  const outside=mdSramFixture(),w=new DataView(outside.buffer);w.setUint32(0x1b4,0x100000);w.setUint32(0x1b8,0x10ffff);
  const d=validateMd(setMdChecksum(outside));assert.equal(d.sram,null);assert.match(d.warnings.join(),/plage invalide/);
  const big=mdSramFixture(),x=new DataView(big.buffer);x.setUint32(0x1b8,0x23ffff);
  assert.equal(validateMd(setMdChecksum(big)).sram.bytes,0x10000,'capped at the 64 KiB the core keeps');
});

// 2. Local persistence
function memoryStore(){const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};}
const exclusiveLocks=()=>{const held=new Set();return {request(key,_o,fn){if(held.has(key))return fn(null);held.add(key);return fn({}).finally(()=>held.delete(key));}};};
test('MD saves: keyed by cartridge SHA-256 (.smd and raw share one), versioned, other ROMs refused',async()=>{
  const rom=mdSramFixture(),details=validateMd(rom),id=await mdSaveIdentity(rom,details);
  assert.deepEqual(id,await mdSaveIdentity(toSmd(rom),validateMd(toSmd(rom))));
  const ram=new Uint8Array(0x4000).fill(0xff);ram[1]=0x5a;
  const text=encodeMdSave(id,{ram},1700000000000);
  assert.deepEqual(decodeMdSave(text,id).ram,ram);
  const other=await mdSaveIdentity(mdSramFixture({region:'E'}),validateMd(mdSramFixture({region:'E'})));
  assert.throws(()=>decodeMdSave(text,other),/autre ROM/);
  const record=JSON.parse(text);
  for(const bad of [{...record,version:2},{...record,sramBytes:8},{...record,sram:record.sram.slice(4)},{...record,savedAt:-1}])assert.throws(()=>decodeMdSave(JSON.stringify(bad),id));
  assert.throws(()=>decodeMdSave('x'.repeat(200000),id),/volumineux/);
});
test('MD save slot: restore, exclusive writer, external change and read-only storage never clobber data',async()=>{
  const rom=mdSramFixture(),details=validateMd(rom),store=memoryStore(),locks=exclusiveLocks();
  const statuses=[];const options={bytes:rom,details,storage:store,locks,onStatus:s=>statuses.push(s),wallNow:()=>1700000000000};
  const a=await prepareMdSave(options);assert.deepEqual(a.load,{});assert.match(statuses.at(-1).message,/Nouvelle partie/);
  const ram=new Uint8Array(0x4000);ram[1]=0x5a;a.checkpoint({ram});
  const key=MD_SAVE_PREFIX+(await mdSaveIdentity(rom,details)).romSha256;assert.ok(store.data.has(key));
  const b=await prepareMdSave(options);assert.equal(statuses.at(-1).writable,false,'second tab: read only');assert.deepEqual(b.load.restore.ram,ram);
  b.checkpoint({ram:new Uint8Array(0x4000)});assert.equal(decodeMdSave(store.data.get(key),await mdSaveIdentity(rom,details)).ram[1],0x5a);
  b.dispose();
  store.setItem(key,store.getItem(key).replace('"savedAt":1700000000000','"savedAt":1700000000001'));
  a.checkpoint({ram:new Uint8Array(0x4000)});assert.equal(statuses.at(-1).writable,false,'changed elsewhere: stop writing');
  a.dispose();
  assert.equal(await prepareMdSave({...options,details:validateMd(mdFixture())}),null);
  await assert.rejects(prepareMdSave({...options,details:validateMd(mdFixture()),backup:'{}'}),/SRAM/);
});
function worker(){
  const w=new Worker(new URL('./fixtures/nes-host.mjs',import.meta.url),{workerData:new URL('../public/retro/md-worker.mjs',import.meta.url).href});
  return {addEventListener(type,fn){w.on(type,type==='message'?data=>fn({data}):fn);},postMessage:(data,transfer)=>w.postMessage(data,transfer),terminate:()=>w.terminate()};
}
function canvas(){
  const frames=[];
  const surface={width:640,height:360,dataset:{},focus(){},addEventListener(){},removeEventListener(){},getContext(){return {
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},clearRect(){},
    putImageData(image){frames.push(Array.from(image.data.slice(4*(240*640+320),4*(240*640+320)+4)));}};}};
  return {surface,frames};
}
async function until(predicate){for(let i=0;i<800;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');}
test('real MD Worker: SRAM saved by the periodic checkpoint and restored after a full restart',{timeout:30000},async()=>{
  const store=memoryStore(),locks=exclusiveLocks(),rom=new File([mdSramFixture()],'sram.md');
  async function session(){
    let scheduled=null;const c=canvas(),m=new RuntimeManager();
    m.register(createMdAdapter({spawn:worker,schedule:fn=>{scheduled=fn;return 1;},cancel:()=>{scheduled=null;},now:()=>0,timeoutMs:8000,audioFactory:()=>null,saveOptions:{storage:store,locks}}));
    await m.stageFile(rom);await m.start(c.surface);
    for(let i=0;i<62;i++){const n=c.frames.length;await until(()=>scheduled);const fn=scheduled;scheduled=null;fn();await until(()=>c.frames.length>n);}
    const shown=c.frames.at(-1),details=m.snapshot.details;await m.stop();return {shown,details};
  }
  const first=await session();assert.deepEqual(first.shown,red);assert.equal(store.data.size,1,'written by the 60-frame checkpoint');
  assert.equal(first.details.sramBytes,0x4000);
  const second=await session();assert.deepEqual(second.shown,blue,'restored before the first instruction');
});

// 3. PAL / NTSC
test('PAL/NTSC: header regions, file-name hint among declared regions, manual choice with warning',()=>{
  assert.deepEqual(headerRegions(mdFixture({region:'JUE'})),['jp','us','eu']);assert.deepEqual(headerRegions(mdFixture({region:'C'})),['us','eu'],'hex flags: 4 = U, 8 = E');
  for(const [name,expected] of [['Game (Europe).md','eu'],['Game (E) [!].bin','eu'],['Game (USA).gen','us'],['Game (J).md','jp'],['Game (USA, Europe).md',null],['game.md',null]])assert.equal(regionHint(name),expected);
  const multi=mdFixture({region:'JUE'});
  assert.equal(validateMd(multi).pal,false);assert.equal(validateMd(multi).regionSource,'header');
  const eu=validateMd(multi,{fileName:'Game (Europe).md'});assert.equal(eu.pal,true);assert.equal(eu.regionSource,'file-name');assert.equal(eu.frameMs,MD_PAL_FRAME_MS);assert.equal(eu.sampleRate,MD_PAL_AUDIO_RATE);
  assert.equal(validateMd(mdFixture({region:'U'}),{fileName:'Game (Europe).md'}).pal,false,'a hint never forces an undeclared region');
  const forced=validateMd(mdFixture({region:'U'}),{region:'eu'});assert.equal(forced.pal,true);assert.equal(forced.regionSource,'manual');assert.match(forced.warnings.join(),/absente/);
  assert.throws(()=>validateMd(multi,{region:'br'}),/inconnue/);
  for(const [region,pal] of [['eu',true],['jp',false]]){const e=createMdCore(multi,{region});assert.equal(Boolean(e.core.md_is_pal()),pal);assert.equal(e.details.frameMs,pal?MD_PAL_FRAME_MS:MD_NTSC_FRAME_MS);}
});

// 4. Controllers
test('6-button protocol answered only by a 6-button pad; X read on the extra cycle; types per port',()=>{
  assert.deepEqual(pixel(run(createMdCore(mdPadFixture()))),green);
  const six=createMdCore(mdPadFixture(),{pads:['six','three']});six.input(MD_BUTTONS.X,true);assert.deepEqual(pixel(run(six)),blue);
  const three=createMdCore(mdPadFixture(),{pads:['three','six']});assert.deepEqual(pixel(run(three)),red);
  three.input(MD_BUTTONS.X,true);assert.deepEqual(pixel(run(three)),red,'a 3-button pad has no X');
  assert.throws(()=>createMdCore(mdPadFixture(),{pads:['six']}),/manette/);assert.throws(()=>createMdCore(mdPadFixture(),{pads:['six','four']}),/manette/);
  const pad=createMdCore(mdFixture());pad.pad(0,1<<MD_BUTTONS.B);assert.deepEqual(pixel(run(pad,3)),green,'physical pad on port 1');
  pad.pad(0,0);assert.deepEqual(pixel(run(pad,3)),red);pad.pad(2,1);pad.pad(0,1<<13);pad.pad(0,-1);assert.deepEqual(pixel(run(pad,3)),red,'bad ports and masks ignored');
});
test('standard Gamepad layout to Mega Drive buttons, stick, opposite directions, two ports',()=>{
  const pad=(pressed=[],axes=[0,0])=>({connected:true,mapping:'standard',axes,buttons:Array.from({length:17},(_,i)=>({pressed:pressed.includes(i)}))});
  const bit=name=>1<<MD_BUTTONS[name];
  assert.equal(mdGamepadMask(pad([2,0,1])),bit('A')|bit('B')|bit('C'));
  assert.equal(mdGamepadMask(pad([4,3,5,9,8])),bit('X')|bit('Y')|bit('Z')|bit('start')|bit('mode'));
  assert.equal(mdGamepadMask(pad([],[-0.9,0.8])),bit('left')|bit('down'));assert.equal(mdGamepadMask(pad([],[0.2,-0.3])),0);
  assert.equal(mdGamepadMask(pad([14,15,12])),bit('up'),'left+right cancel');
  assert.deepEqual(mdGamepadMasks([null,pad([0]),{connected:false},pad([1]),pad([2])]),[bit('B'),bit('C')]);
  assert.deepEqual(mdGamepadMasks(undefined),[0,0]);
});

// 5. ROM compatibility
test('.smd dumps are de-interleaved, identified from the copier block and run like the raw ROM',async()=>{
  const raw=mdFixture(),smd=toSmd(raw);
  assert.deepEqual(normalizeMd(smd),{bytes:raw,format:'smd'});assert.equal(validateMd(smd).format,'smd');
  let sliceEnd;const file={name:'lab.smd',size:smd.length,slice(start,end){sliceEnd=end;return new Blob([smd.subarray(start,end)]);}};
  const info=await inspectLocalFile(file);assert.equal(info.identified,'megadrive');assert.equal(sliceEnd,0x4200);
  const e=createMdCore(smd);e.input(MD_BUTTONS.B,true);assert.deepEqual(pixel(run(e,3)),green);
});
test('large SSF2-banked sizes accepted up to 8 MiB; 32X and Mega-CD refused',()=>{
  const big=new Uint8Array(6*1024*1024);big.set(mdFixture());new DataView(big.buffer).setUint32(0x1a4,big.length-1);setMdChecksum(big);
  const d=validateMd(big);assert.equal(d.mapper,'ssf2');assert.deepEqual(d.warnings,[]);
  assert.throws(()=>validateMd(new Uint8Array(8*1024*1024+2)),/8 Mio/);
  const x=mdFixture();x.set(new TextEncoder().encode('SEGA 32X        '),0x100);assert.throws(()=>validateMd(setMdChecksum(x)),/en-tête/);
  const cd=mdFixture();cd.set(new TextEncoder().encode('CD              '),0x190);assert.throws(()=>validateMd(setMdChecksum(cd)),/Mega-CD/);
});
test('page and Worker agree on a region chosen from the file name (real Worker)',{timeout:20000},async()=>{
  let rate=0;const c=canvas(),m=new RuntimeManager();
  m.register(createMdAdapter({spawn:worker,schedule:()=>1,cancel:()=>{},now:()=>0,timeoutMs:8000,audioFactory:()=>({setSampleRate(v){rate=v;},unlock(){},flush(){},close(){},push(){}}),saveOptions:{storage:memoryStore(),locks:exclusiveLocks()}}));
  await m.stageFile(new File([mdFixture({region:'JUE'})],'Lab (Europe).md'));await m.start(c.surface);
  try{assert.equal(m.snapshot.details.pal,true);assert.equal(m.snapshot.details.regionSource,'file-name');assert.equal(rate,MD_PAL_AUDIO_RATE);}
  finally{await m.stop();}
  m.setOptions({region:'jp',pads:['three','six']});await m.start(c.surface);
  try{assert.equal(m.snapshot.details.pal,false);assert.equal(m.snapshot.details.regionSource,'manual');assert.deepEqual(m.snapshot.details.pads,['three','six']);}
  finally{await m.stop();}
});
