import {createMdCore} from './md-core-host.mjs';
let engine=null;
globalThis.addEventListener('message',event=>{
  const {id,type,bytes,button,pressed}=event.data;
  try{
    if(type==='load'){engine=null;engine=createMdCore(new Uint8Array(bytes));globalThis.postMessage({id,ok:true,mode:engine.details.mode});}
    else if(type==='input'){engine?.input(button,pressed);}
    else if(type==='frame'){
      if(!engine)throw Error('ROM non chargée.');
      const pixels=engine.frame(),audio=engine.takeAudio();globalThis.postMessage({id,ok:true,pixels,audio},[pixels,audio]);
    }else throw Error('Commande inconnue.');
  }catch(error){engine=null;globalThis.postMessage({id,ok:false,error:String(error.message||error)});}
});
