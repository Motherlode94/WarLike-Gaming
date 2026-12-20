import {GB_MAX_AUDIO_FLOATS} from './gb-format.mjs';
// Bridge the upstream APU to a bounded stereo PCM buffer. Keep the legacy
// XAudio integration disabled: the core is clocked only by the CPU/PPU.
export function attachGbPcm(core){
  const samples=new Float32Array(GB_MAX_AUDIO_FLOATS);
  let count=0,xLeft=null,xRight=null,yLeft=0,yRight=0;
  const clamp=x=>Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
  core.outputAudio=function(){
    if(!this.soundMasterEnabled||this.CPUStopped){xLeft=xRight=null;yLeft=yRight=0;}
    else{
      const left=(this.downsampleInput>>>16)*this.downSampleInputDivider-1;
      const right=(this.downsampleInput&0xffff)*this.downSampleInputDivider-1;
      // Simple DC blocker, not a calibrated model of the physical amplifier.
      yLeft=left-(xLeft??left)+0.995*yLeft;yRight=right-(xRight??right)+0.995*yRight;
      xLeft=left;xRight=right;
    }
    if(count+2<=samples.length){samples[count++]=clamp(yLeft);samples[count++]=clamp(yRight);}
    this.downsampleInput=0;
  };
  core.audioJIT=function(){this.generateAudio(this.audioTicks);this.audioTicks=0;};
  return {begin(){count=0;},take(){const output=samples.slice(0,count).buffer;count=0;return output;}};
}
