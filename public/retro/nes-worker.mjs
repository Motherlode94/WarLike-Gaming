import NES from './vendor/jsnes/src/nes.js';
import {validateNes,NES_WIDTH,NES_HEIGHT,NES_AUDIO_RATE,MAX_AUDIO_FLOATS} from './nes-format.mjs';
// Worker boundary: no remote input, storage or network; the caller owns the ROM.
let nes=null, pixels=null;
const samples=new Float32Array(MAX_AUDIO_FLOATS);let sampleCount=0;
globalThis.addEventListener('message',event=>{
  const {id,type,bytes,button,pressed}=event.data;
  try {
    if(type==='load'){
      const rom=new Uint8Array(bytes);
      validateNes(rom);
      nes=new NES({emulateSound:true,sampleRate:NES_AUDIO_RATE,onAudioSample:(left,right)=>{if(sampleCount+2<=samples.length){samples[sampleCount++]=left;samples[sampleCount++]=right;}},onFrame:frame=>{
        const rgba=new Uint8ClampedArray(NES_WIDTH*NES_HEIGHT*4);
        for(let i=0,j=0;i<frame.length;i++,j+=4){const c=frame[i];rgba[j]=(c>>>16)&255;rgba[j+1]=(c>>>8)&255;rgba[j+2]=c&255;rgba[j+3]=255;}
        pixels=rgba.buffer;
      }});
      nes.loadROM(rom);
      globalThis.postMessage({id,ok:true});
    }else if(type==='input'){
      if(nes&&Number.isInteger(button)&&button>=0&&button<8) (pressed?nes.buttonDown:nes.buttonUp)(1,button);
    }else if(type==='frame'){
      if(!nes)throw Error('ROM non chargée.');
      pixels=null;sampleCount=0;nes.frame();
      if(!pixels)throw Error('Image non produite par JSNES.');
      const audio=samples.slice(0,sampleCount).buffer;
      globalThis.postMessage({id,ok:true,pixels,audio},[pixels,audio]);pixels=null;
    }else throw Error('Commande inconnue.');
  }catch(error){globalThis.postMessage({id,ok:false,error:String(error.message||error)});}
});
