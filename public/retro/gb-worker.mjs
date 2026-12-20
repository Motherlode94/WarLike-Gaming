import {createGbCore} from './gb-core-host.mjs';
let engine=null;
globalThis.addEventListener('message',event=>{
  const {id,type,bytes,button,pressed,restore,elapsed,checkpoint}=event.data;
  try{
    if(type==='load'){engine=createGbCore(new Uint8Array(bytes));if(restore)engine.save.restore(restore,elapsed);globalThis.postMessage({id,ok:true,mode:engine.details.mode});}
    else if(type==='checkpoint'){if(!engine)throw Error('ROM non chargée.');const save=engine.save.snapshot();globalThis.postMessage({id,ok:true,save},[save.ram.buffer]);}
    else if(type==='input'){engine?.input(button,pressed);}
    else if(type==='frame'){if(!engine)throw Error('ROM non chargée.');const pixels=engine.frame(),audio=engine.takeAudio();const save=checkpoint?engine.save.snapshot():null;globalThis.postMessage({id,ok:true,pixels,audio,save},save?[pixels,audio,save.ram.buffer]:[pixels,audio]);}
    else throw Error('Commande inconnue.');
  }catch(error){globalThis.postMessage({id,ok:false,error:String(error.message||error)});}
});
