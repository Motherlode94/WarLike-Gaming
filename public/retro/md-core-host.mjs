import {createMdModule} from './vendor/mdcore/core.mjs';
import {validateMd,MD_WIDTH,MD_HEIGHT,MD_MAX_AUDIO_FLOATS} from './md-format.mjs';
const BLACK=new Uint32Array(new Uint8Array([0,0,0,255]).buffer)[0];
export function createMdCore(bytes){
  const details=validateMd(bytes),core=createMdModule();
  core.md_init(1); // ABGR memory layout = RGBA bytes on the little-endian module
  const mem=new Uint8Array(core.memory.buffer);
  mem.set(bytes,core.md_rom_buffer());
  if(!core.md_load(bytes.length,details.region))throw Error('Mega Drive : chargement impossible.');
  core.md_set_six_button(0,1);core.md_set_six_button(1,1);
  if(Boolean(core.md_is_pal())!==details.pal||core.md_audio_rate_x1000()/1000!==details.sampleRate)throw Error('Mega Drive : cadence du moteur inattendue.');
  let inputMask=0,audio=new ArrayBuffer(0);
  return {details,core,frame(){
    core.md_run_frame();
    const w=core.md_width(),h=core.md_height();
    if(![256,320].includes(w)||![224,240,448,480].includes(h))throw Error('Mega Drive : dimension vidéo inattendue.');
    const src=new Uint32Array(core.memory.buffer,core.md_framebuffer(),320*h);
    const dst=new Uint32Array(MD_WIDTH*MD_HEIGHT);dst.fill(BLACK);
    const scaledH=h<=240?h*2:h,top=(MD_HEIGHT-scaledH)/2;
    for(let y=0;y<scaledH;y++){
      const row=(h<=240?y>>1:y)*320,offset=(y+top)*MD_WIDTH;
      for(let x=0;x<MD_WIDTH;x++)dst[offset+x]=src[row+Math.floor(x*w/MD_WIDTH)]|BLACK;
    }
    const count=core.md_audio_frames()*2;
    if(!Number.isInteger(count)||count<0||count>MD_MAX_AUDIO_FLOATS)throw Error('Mega Drive : bloc PCM invalide.');
    const pcm=new Float32Array(count),samples=new Int16Array(core.memory.buffer,core.md_audio(),count);
    for(let i=0;i<count;i++)pcm[i]=samples[i]/32768;
    audio=pcm.buffer;return dst.buffer;
  },takeAudio(){const out=audio;audio=new ArrayBuffer(0);return out;},input(button,pressed){
    if(!Number.isInteger(button)||button<0||button>11||typeof pressed!=='boolean')return;
    if(pressed)inputMask|=1<<button;else inputMask&=~(1<<button);
    core.md_set_input(0,inputMask);
  }};
}
