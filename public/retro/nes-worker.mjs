import NES from './vendor/jsnes/src/nes.js';
import {validateNes,NES_WIDTH,NES_HEIGHT} from './nes-format.mjs';
// Worker boundary: no remote input, storage or network; the caller owns the ROM.
let nes=null, pixels=null;
globalThis.addEventListener('message',event=>{
  const {id,type,bytes,button,pressed}=event.data;
  try {
    if(type==='load'){
      const rom=new Uint8Array(bytes);
      validateNes(rom);
      nes=new NES({emulateSound:false,onFrame:frame=>{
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
      pixels=null;nes.frame();
      if(!pixels)throw Error('Image non produite par JSNES.');
      globalThis.postMessage({id,ok:true,pixels},[pixels]);pixels=null;
    }else throw Error('Commande inconnue.');
  }catch(error){globalThis.postMessage({id,ok:false,error:String(error.message||error)});}
});
