import {createMdModule} from './vendor/mdcore/core.mjs';
import {validateMd,normalizeMd,MD_WIDTH,MD_HEIGHT,MD_MAX_AUDIO_FLOATS} from './md-format.mjs';
const BLACK=new Uint32Array(new Uint8Array([0,0,0,255]).buffer)[0];
// mdcore button bits: up, down, left, right, B, C, A, Start (3-button pad), then Z, Y, X, Mode.
export const MD_THREE_BUTTON_MASK=0xff,MD_SIX_BUTTON_MASK=0xfff;
export const MD_PAD_TYPES=Object.freeze(['six','three']);
export function validatePads(pads=['six','six']){
  if(!Array.isArray(pads)||pads.length!==2||pads.some(p=>!MD_PAD_TYPES.includes(p)))throw Error('Mega Drive : type de manette invalide (3 ou 6 boutons).');
  return Object.freeze([...pads]);
}
export function createMdCore(input,options={}){
  const details=validateMd(input,options),{bytes}=normalizeMd(input),pads=validatePads(options.pads),core=createMdModule();
  core.md_init(1); // ABGR memory layout = RGBA bytes on the little-endian module
  new Uint8Array(core.memory.buffer).set(bytes,core.md_rom_buffer());
  if(!core.md_load(bytes.length,details.region))throw Error('Mega Drive : chargement impossible.');
  // md_load resets the console; the pad type survives later resets.
  pads.forEach((type,port)=>core.md_set_six_button(port,type==='six'?1:0));
  if(Boolean(core.md_is_pal())!==details.pal||core.md_audio_rate_x1000()/1000!==details.sampleRate)throw Error('Mega Drive : cadence du moteur inattendue.');
  const sramBytes=core.md_sram_size();
  if(sramBytes!==(details.sram?.bytes??0))throw Error('Mega Drive : SRAM du moteur différente de l’en-tête.');
  const sramView=()=>new Uint8Array(core.memory.buffer,core.md_sram(),sramBytes);
  const keyboard=[0,0],gamepad=[0,0];let audio=new ArrayBuffer(0),dirty=false;
  const apply=port=>core.md_set_input(port,(keyboard[port]|gamepad[port])&(pads[port]==='six'?MD_SIX_BUTTON_MASK:MD_THREE_BUTTON_MASK));
  const save=details.sram?{
    // Battery RAM as the cartridge holds it; the console's own state is not saved.
    snapshot(){dirty=false;return {ram:sramView().slice()};},
    restore(state){
      if(!(state?.ram instanceof Uint8Array)||state.ram.length!==sramBytes)throw Error('SRAM de sauvegarde incompatible.');
      sramView().set(state.ram);core.md_sram_dirty();dirty=false;
    },
    get dirty(){return dirty;}
  }:null;
  return {details,pads,core,save,frame(){
    core.md_run_frame();
    if(sramBytes&&core.md_sram_dirty())dirty=true;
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
  },takeAudio(){const out=audio;audio=new ArrayBuffer(0);return out;},
  // Keyboard: one logical button of port 1.
  input(button,pressed){
    if(!Number.isInteger(button)||button<0||button>11||typeof pressed!=='boolean')return;
    if(pressed)keyboard[0]|=1<<button;else keyboard[0]&=~(1<<button);
    apply(0);
  },
  // Physical controllers: the whole button mask of one port.
  pad(port,mask){
    if((port!==0&&port!==1)||!Number.isInteger(mask)||mask<0||mask>MD_SIX_BUTTON_MASK)return;
    gamepad[port]=mask;apply(port);
  }};
}
