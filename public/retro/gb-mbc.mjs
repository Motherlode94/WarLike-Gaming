// WarLike cartridge bus adapters. All state belongs to this single local core.
import {createGbRtc,validateRtcState} from "./gb-rtc.mjs";
export function configureGbCartridge(core,details,{now}={}){
  const ram=new Uint8Array(details.ramBytes),rom=core.ROM,romBanks=rom.length/0x4000;
  core.MBCRam=ram;core.numRAMBanks=details.ramBytes/8192;
  const type=details.type,mbc2=[5,6].includes(type),mbc3=[0x0f,0x10,0x11,0x12,0x13].includes(type),mbc5=[0x19,0x1a,0x1b].includes(type);
  let bank=1,ramBank=0,enabled=false;
  const rtc=details.rtc?createGbRtc({now}):null;
  if(rtc)core.clockUpdate=()=>rtc.sync();
  // MBC1 retains the core's tested ROM register logic. Its RAM is bounded
  // by the declared size instead of the upstream maximum-size allocation.
  const allowedRamBank=()=>{
    if(!ram.length)return -1;
    if(mbc2)return enabled?0:-1;
    if(mbc3||mbc5)return enabled&&ramBank*8192<ram.length?ramBank:-1;
    return core.MBCRAMBanksEnabled&&core.currMBCRAMBank*8192<ram.length?core.currMBCRAMBank:-1;
  };
  const ramRead=(_parent,address)=>{
    if(mbc3&&enabled&&rtc&&ramBank>=8&&ramBank<=12)return rtc.read(ramBank);
    const selected=allowedRamBank();if(selected<0)return 0xff;
    if(mbc2)return 0xf0|ram[address&0x1ff];
    return ram[selected*8192+(address&0x1fff)]??0xff;
  };
  const ramWrite=(_parent,address,data)=>{
    if(mbc3&&enabled&&rtc&&ramBank>=8&&ramBank<=12){rtc.write(ramBank,data);return;}
    const selected=allowedRamBank();if(selected<0)return;
    if(mbc2)ram[address&0x1ff]=data&15;
    else ram[selected*8192+(address&0x1fff)]=data&255;
  };
  const romRead=(_parent,address)=>rom[(bank%romBanks)*0x4000+(address&0x3fff)];
  const cartWrite=(_parent,address,data)=>{
    data&=255;
    if(mbc2){
      if(address<0x4000){if(address&0x100)bank=(data&15)||1;else enabled=(data&15)===0xa;}
    }else if(mbc3){
      if(address<0x2000)enabled=(data&15)===0xa;
      else if(address<0x4000)bank=(data&127)||1;
      else if(address<0x6000)ramBank=data;
      else if(rtc)rtc.latch(data);
    }else if(mbc5){
      if(address<0x2000)enabled=(data&15)===0xa;
      else if(address<0x3000)bank=(bank&0x100)|data;
      else if(address<0x4000)bank=(bank&255)|((data&1)<<8);
      else if(address<0x6000)ramBank=data&15;
    }
  };
  const oldRead=core.memoryReadJumpCompile.bind(core),oldWrite=core.memoryWriteJumpCompile.bind(core);
  // Reapply our bounded cartridge bus whenever the upstream recompiles its dispatch tables.
  core.memoryReadJumpCompile=()=>{
    oldRead();
    for(let i=0xa000;i<0xc000;i++)core.memoryReader[i]=ramRead;
    if(mbc2||mbc3||mbc5)for(let i=0x4000;i<0x8000;i++)core.memoryReader[i]=romRead;
  };
  core.memoryWriteJumpCompile=()=>{
    oldWrite();
    for(let i=0xa000;i<0xc000;i++)core.memoryWriter[i]=ramWrite;
    if(mbc2||mbc3||mbc5)for(let i=0;i<0x8000;i++)core.memoryWriter[i]=cartWrite;
  };
  core.memoryReadJumpCompile();core.memoryWriteJumpCompile();
  return {
    snapshot(){
      if(!details.battery)throw Error('Cartouche sans pile.');
      return {ram:ram.slice(),rtc:rtc?.snapshot()??null};
    },
    restore(state,elapsed){
      if(!details.battery||!(state?.ram instanceof Uint8Array)||state.ram.length!==ram.length||
         (Boolean(rtc)!==Boolean(state.rtc))||(!rtc&&state.rtc!==null)||
         (mbc2&&state.ram.some(v=>v>15)))throw Error('Sauvegarde incompatible avec la cartouche.');
      if(rtc){validateRtcState(state.rtc);rtc.restore(state.rtc,elapsed);}
      ram.set(state.ram);
    }
  };
}
