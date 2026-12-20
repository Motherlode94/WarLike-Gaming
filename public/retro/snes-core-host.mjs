import {Snes} from './vendor/snesjs/core.mjs';
import {validateSnes,normalizeSnes,SNES_WIDTH,SNES_HEIGHT} from './snes-format.mjs';
export function createSnesCore(bytes){
  const details=validateSnes(bytes),core=new Snes();
  // The loader gets the cartridge data only (copier header already removed).
  if(!core.loadRom(normalizeSnes(bytes).bytes.slice(),details.mode==="hirom"))throw Error('SNES : chargement impossible.');
  core.reset(true);
  // Keep the entire output buffer across interlaced frames.
  const pixels=new Uint8ClampedArray(SNES_WIDTH*SNES_HEIGHT*4);
  let audio=new ArrayBuffer(0);
  return {details,core,takeAudio(){const block=audio;audio=new ArrayBuffer(0);return block;},frame(){
    core.runFrame(false);audio=core.apu.takeAudio();core.setPixels(pixels);return pixels.slice().buffer;
  },input(button,pressed){
    if(!Number.isInteger(button)||button<0||button>11||typeof pressed!=='boolean')return;
    if(pressed)core.setPad1ButtonPressed(button);else core.setPad1ButtonReleased(button);
  }};
}
