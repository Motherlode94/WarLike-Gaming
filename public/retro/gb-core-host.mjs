import GameBoyCore from './vendor/gameboy-online/core.mjs';
import {configureGbCartridge} from './gb-mbc.mjs';
import {attachGbPcm} from './gb-pcm.mjs';
import {validateGb,GB_WIDTH,GB_HEIGHT,GB_AUDIO_RATE} from './gb-format.mjs';
export function createGbCore(bytes,{now}={}){
  const details=validateGb(bytes);
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  const core=new GameBoyCore(null,binary);
  // No DOM canvas, resize library, storage or BIOS. Native core framebuffer is copied out.
  core.initMemory();core.ROMLoad();core.initSound();const cartridge=configureGbCartridge(core,details,{now});
  if(Math.round(core.clocksPerSecond/core.audioResamplerFirstPassFactor)!==GB_AUDIO_RATE)throw Error('Fréquence PCM inattendue.');
  const pcm=attachGbPcm(core);
  if(core.usedBootROM||core.usedGBCBootROM||core.GBBOOTROM.length||core.GBCBOOTROM.length)throw Error('BIOS interdit.');
  if((core.cGBC?'gbc':'gb')!==details.mode)throw Error('Mode Game Boy contradictoire.');
  core.swizzledFrame=new Uint8Array(GB_WIDTH*GB_HEIGHT*3);core.clearFrameBuffer();
  core.requestDraw=()=>{core.drewFrame=false;};
  core.stopEmulator=1;
  return {
    details,core,save:cartridge,
    frame(){
      pcm.begin();core.run();
      if(core.stopEmulator!==1)throw Error('Exécution Game Boy interrompue.');
      const rgb=core.swizzledFrame,rgba=new Uint8ClampedArray(GB_WIDTH*GB_HEIGHT*4);
      for(let i=0,j=0;i<rgb.length;i+=3,j+=4){rgba[j]=rgb[i];rgba[j+1]=rgb[i+1];rgba[j+2]=rgb[i+2];rgba[j+3]=255;}
      return rgba.buffer;
    },
    takeAudio(){return pcm.take();},
    input(button,pressed){if(Number.isInteger(button)&&button>=0&&button<8)core.JoyPadEvent(button,Boolean(pressed));}
  };
}
