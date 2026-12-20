import test from 'node:test';
import assert from 'node:assert/strict';
import {gbSaveFixture} from './fixtures/gb-save-rom.mjs';
import {createGbCore} from '../public/retro/gb-core-host.mjs';
import {validateGb} from '../public/retro/gb-format.mjs';
import {createGbRtc} from '../public/retro/gb-rtc.mjs';
import {gbSaveIdentity,encodeGbSave,decodeGbSave,prepareGbSave,SAVE_PREFIX,MAX_SAVE_BYTES} from '../public/retro/gb-save.mjs';
const fixture=()=>gbSaveFixture();
const identity=async b=>gbSaveIdentity(b,validateGb(b));
function fakeStore(){
  const data=new Map(),held=new Set();
  return {data,storage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)},locks:{
    async request(key,options,callback){assert.equal(options.ifAvailable,true);if(held.has(key))return callback(null);
      held.add(key);try{return await callback({name:key});}finally{held.delete(key);}
    }
  }};
}
test('battery is limited to declared battery variants; core save is a detached copy, restored before boot',()=>{
  const b=fixture(),e=createGbCore(b);
  e.frame();e.input(4,true);e.frame();e.input(4,false);
  const state=e.save.snapshot();assert.equal(state.ram[0],0x5a);assert.equal(state.ram[1],0);
  state.ram[0]=0x7f;assert.equal(e.save.snapshot().ram[0],0x5a);
  const restarted=createGbCore(b);restarted.save.restore(state,5000);restarted.frame();
  assert.equal(restarted.save.snapshot().ram[1],0x7f);
  for(const [type,ram,battery] of [[0,0,false],[2,2,false],[3,2,true],[5,0,false],[6,0,true],[0x0f,0,true],[0x10,2,true],[0x12,2,false],[0x13,2,true],[0x1a,2,false],[0x1b,2,true]]){
    const rom=gbSaveFixture({type,ram});assert.equal(validateGb(rom).battery,battery);
  }
  assert.throws(()=>createGbCore(gbSaveFixture({type:0,ram:0})).save.snapshot(),/sans pile/);
});
test('RTC restore advances offline, preserves halt and carry; backwards time cannot rewind',()=>{
  let t=1000;const rtc=createGbRtc({now:()=>t});
  rtc.restore({seconds:512*86400-1,fraction:750,halted:false,carry:false},500);
  assert.deepEqual(rtc.snapshot(),{seconds:0,fraction:250,halted:false,carry:true});
  rtc.restore({seconds:123,fraction:500,halted:true,carry:false},90000);t+=5000;
  assert.deepEqual(rtc.snapshot(),{seconds:123,fraction:500,halted:true,carry:false});
  assert.throws(()=>rtc.restore({seconds:0,fraction:0,halted:false,carry:false},-1));
  assert.throws(()=>rtc.restore({seconds:NaN,fraction:0,halted:false,carry:false},0));
});
test('save format validates exact ROM hash, size, RTC state, encoding and MBC2 nibble RAM',async()=>{
  const b=fixture(),id=await identity(b),state=createGbCore(b).save.snapshot();
  state.ram[42]=255;const text=encodeGbSave(id,state,1234);
  assert.deepEqual(decodeGbSave(text,id),{...state,savedAt:1234});
  await assert.rejects(async()=>decodeGbSave(text,await identity(gbSaveFixture({variant:1}))),/autre ROM/);
  const rec=JSON.parse(text);
  for(const patch of [{ram:'A'},{version:2},{ramBytes:10},{savedAt:-1},{rtc:{seconds:512*86400,fraction:0,halted:false,carry:false}},{rtc:null}]){
    assert.throws(()=>decodeGbSave(JSON.stringify({...rec,...patch}),id));
  }
  assert.throws(()=>decodeGbSave(' '.repeat(MAX_SAVE_BYTES+1),id));
  const mbc2=gbSaveFixture({type:6,ram:0}),i2=await identity(mbc2),s2=createGbCore(mbc2).save.snapshot();
  s2.ram[0]=16;assert.throws(()=>encodeGbSave(i2,s2,0));
  const rtcOnly=gbSaveFixture({type:0x0f,ram:0}),i3=await identity(rtcOnly),s3=createGbCore(rtcOnly).save.snapshot();
  assert.equal(decodeGbSave(encodeGbSave(i3,s3,0),i3).ram.length,0);
  const large=gbSaveFixture({type:0x1b,ram:4}),i4=await identity(large),s4=createGbCore(large).save.snapshot();
  s4.ram[131071]=255;assert.equal(decodeGbSave(encodeGbSave(i4,s4,0),i4).ram[131071],255);
});
test('exclusive sessions persist, restore and import without overwriting on invalid input',async()=>{
  const b=fixture(),details=validateGb(b),id=await identity(b),key=SAVE_PREFIX+id.romSha256,store=fakeStore();
  let time=10000,status;const options={bytes:b,details,...store,wallNow:()=>time,onStatus:s=>status=s};
  const e=createGbCore(b),state=e.save.snapshot();state.ram[0]=5;
  const first=await prepareGbSave(options);
  assert.equal(status.writable,true);const saved=first.checkpoint(state);assert.equal(store.data.get(key),saved);
  const second=await prepareGbSave(options);assert.equal(status.writable,false);assert.equal(second.load.restore.ram[0],5);
  state.ram[0]=7;second.checkpoint(state);assert.equal(store.data.get(key),saved);second.dispose();
  first.dispose();time+=2000;
  const third=await prepareGbSave(options);assert.equal(third.load.elapsed,2000);assert.equal(third.load.restore.ram[0],5);third.dispose();
  time=0;const backward=await prepareGbSave(options);assert.equal(backward.load.elapsed,0);backward.dispose();
  await assert.rejects(()=>prepareGbSave({...options,backup:'{}'}));assert.equal(store.data.get(key),saved);
  const imported=await prepareGbSave({...options,backup:encodeGbSave(id,state,0)});assert.equal(imported.load.restore.ram[0],7);
  assert.equal(store.data.get(key),saved);imported.checkpoint(state);assert.equal(decodeGbSave(store.data.get(key),id).ram[0],7);
  imported.dispose();
});
test('storage quota, external conflict and absent Web Locks do not clobber data; export survives',async()=>{
  const b=fixture(),details=validateGb(b),id=await identity(b),key=SAVE_PREFIX+id.romSha256,store=fakeStore(),state=createGbCore(b).save.snapshot();
  let status;const options={bytes:b,details,...store,onStatus:s=>status=s};
  const readOnly=await prepareGbSave({...options,locks:null});assert.equal(status.writable,false);assert.equal(decodeGbSave(readOnly.checkpoint(state),id).ram.length,8192);assert.equal(store.data.size,0);
  const full=await prepareGbSave({...options,storage:{getItem:()=>null,setItem(){throw Error('quota');}}});
  assert.ok(full.checkpoint(state));assert.equal(status.writable,false);full.dispose();
  const session=await prepareGbSave(options);store.data.set(key,'external update');assert.ok(session.checkpoint(state));assert.equal(store.data.get(key),'external update');assert.equal(status.writable,false);session.dispose();
  await assert.rejects(()=>prepareGbSave(options),/JSON invalide/);assert.equal(store.data.get(key),'external update');
});
