// Original WarLike APU bus and high-level upload service.
// Public interface reference: https://snes.nesdev.org/wiki/Booting_the_SPC700
// No IPL instructions or firmware bytes: only the documented port protocol.
import {Spc,Dsp} from './vendor/snesjs/audio-core.mjs';

export class SnesApu {
  constructor(){
    this.ram=new Uint8Array(65536);
    this.fromCpu=new Uint8Array(6);this.toCpu=new Uint8Array(4);
    this.timers=Array.from({length:3},()=>({enabled:false,divider:0,target:0,counter:0}));
    this.spc=new Spc(this);this.dsp=new Dsp(this);this.reset();
  }
  reset(){
    this.ram.fill(0);this.fromCpu.fill(0);this.toCpu.fill(0);
    this.dspAddress=0;this.cycles=0;this.iplEnabled=true;
    for(const t of this.timers)Object.assign(t,{enabled:false,divider:0,target:0,counter:0});
    this.enterLoader();this.spc.reset();this.dsp.reset();
  }
  enterLoader(){this.phase='ready';this.writeAddress=0;this.lastIndex=null;this.pendingIndex=null;this.toCpu[0]=0xaa;this.toCpu[1]=0xbb;}
  cpuRead(port){return this.toCpu[port&3];}
  cpuWrite(port,value){
    port&=3;value&=255;this.fromCpu[port]=value;
    if(port!==0||this.phase==='running')return;
    // Observe the command after a small SPC delay, not in the middle of
    // a 16-bit CPU write to the adjacent ports.
    this.pendingIndex=value;this.pendingAt=this.cycles+8;
  }
  observeIndex(value){
    if(this.phase==='ready'){
      if(value===0xcc)this.command(value);
      return;
    }
    // A transfer starts with index zero. Thereafter accept the next index
    // including wraparound; a forward skip selects a new block or execution.
    if(this.lastIndex===null){
      if(value===0)this.acceptByte(value);
      return;
    }
    const delta=(value-this.lastIndex)&255;
    if(delta===1)this.acceptByte(value);
    else if(delta>=2&&delta<128)this.command(value);
  }
  command(value){
    const address=this.fromCpu[2]|(this.fromCpu[3]<<8);
    this.toCpu[0]=value;this.lastIndex=null;
    if(this.fromCpu[1]!==0){this.phase='transfer';this.writeAddress=address;return;}
    // Start the submitted SPC program with declared post-loader registers.
    this.phase='running';
    this.spc.r.fill(0);this.spc.r[3]=0xef;this.spc.br[0]=address;
    this.spc.setP(2);this.spc.cyclesLeft=0;
  }
  acceptByte(index){
    this.ram[this.writeAddress]=this.fromCpu[1];
    this.writeAddress=(this.writeAddress+1)&65535;this.lastIndex=index;this.toCpu[0]=index;
  }
  cycle(){
    if(this.pendingIndex!==null&&this.cycles>=this.pendingAt){const value=this.pendingIndex;this.pendingIndex=null;this.observeIndex(value);}
    if(this.phase==='running'){
      // Re-entry at the documented loader entry is supported; other reads
      // of the missing firmware region are explicit unsupported accesses.
      if(this.iplEnabled&&this.spc.br[0]===0xffc0&&this.spc.cyclesLeft===0)this.enterLoader();
      else this.spc.cycle();
    }
    if((this.cycles&31)===0)this.dsp.cycle();
    for(let i=0;i<3;i++){
      const t=this.timers[i],period=i===2?16:128;
      if(t.enabled&&this.cycles%period===0){
        t.divider=(t.divider+1)&255;
        if(t.divider===t.target){t.divider=0;t.counter=(t.counter+1)&15;}
      }
    }
    this.cycles++;
  }
  read(address){
    address&=65535;
    if(address===0xf2)return this.dspAddress;
    if(address===0xf3)return this.dsp.read(this.dspAddress&127);
    if(address>=0xf4&&address<=0xf9)return this.fromCpu[address-0xf4];
    if(address>=0xfd&&address<=0xff){const t=this.timers[address-0xfd],v=t.counter;t.counter=0;return v;}
    if(address===0xf0||address===0xf1||(address>=0xfa&&address<=0xfc))return 0;
    if(this.phase==='running'&&this.iplEnabled&&address>=0xffc0)throw Error('SNES : lecture directe du firmware IPL non disponible.');
    return this.ram[address];
  }
  write(address,value){
    address&=65535;value&=255;
    if(address===0xf1){
      for(let i=0;i<3;i++){const t=this.timers[i],enable=Boolean(value&(1<<i));if(enable&&!t.enabled){t.counter=0;t.divider=0;}t.enabled=enable;}
      this.iplEnabled=Boolean(value&128);
      if(value&16)this.fromCpu.fill(0,0,2);
      if(value&32)this.fromCpu.fill(0,2,4);
    }else if(address===0xf2)this.dspAddress=value;
    else if(address===0xf3){if(this.dspAddress<128)this.dsp.write(this.dspAddress,value);}
    else if(address>=0xf4&&address<=0xf7)this.toCpu[address-0xf4]=value;
    else if(address===0xf8||address===0xf9)this.fromCpu[address-0xf4]=value;
    else if(address>=0xfa&&address<=0xfc)this.timers[address-0xfa].target=value;
    this.ram[address]=value;
  }
  beginFrame(){this.dsp.sampleOffset=0;}
  takeAudio(){
    const n=this.dsp.sampleOffset,pcm=new Float32Array(n*2);
    for(let i=0;i<n;i++){pcm[2*i]=this.dsp.samplesL[i];pcm[2*i+1]=this.dsp.samplesR[i];}
    this.dsp.sampleOffset=0;return pcm.buffer;
  }
}
