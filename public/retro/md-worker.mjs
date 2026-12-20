import {createMdCore} from './md-core-host.mjs';
let engine=null;
const snapshot=()=>{if(!engine?.save)throw Error('Cartouche sans SRAM.');return engine.save.snapshot();};
globalThis.addEventListener('message',event=>{
  const {id,type,bytes,button,pressed,port,mask,restore,checkpoint,options}=event.data;
  try{
    if(type==='load'){
      engine=null;engine=createMdCore(new Uint8Array(bytes),options);
      if(restore)engine.save?.restore(restore);
      const {details}=engine;
      globalThis.postMessage({id,ok:true,mode:details.mode,details:{region:details.region,regionName:details.regionName,regionSource:details.regionSource,pal:details.pal,format:details.format,mapper:details.mapper,sramBytes:details.sram?.bytes??0,warnings:[...details.warnings],pads:[...engine.pads]}});
    }
    else if(type==='input'){engine?.input(button,pressed);}
    else if(type==='pad'){engine?.pad(port,mask);}
    else if(type==='checkpoint'){const save=snapshot();globalThis.postMessage({id,ok:true,save},[save.ram.buffer]);}
    else if(type==='frame'){
      if(!engine)throw Error('ROM non chargée.');
      const pixels=engine.frame(),audio=engine.takeAudio();
      // Periodic checkpoints carry the SRAM only when the game wrote to it.
      const save=checkpoint&&engine.save?.dirty?engine.save.snapshot():null;
      globalThis.postMessage({id,ok:true,pixels,audio,save},save?[pixels,audio,save.ram.buffer]:[pixels,audio]);
    }else throw Error('Commande inconnue.');
  }catch(error){engine=null;globalThis.postMessage({id,ok:false,error:String(error.message||error)});}
});
