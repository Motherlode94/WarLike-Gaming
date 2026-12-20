import {createNesAudio} from './nes-audio.mjs';
import {validateNes,MAX_NES_BYTES,NES_WIDTH,NES_HEIGHT} from './nes-format.mjs';
const BUTTONS=Object.freeze({KeyX:0,KeyZ:1,ShiftRight:2,Enter:3,ArrowUp:4,ArrowDown:5,ArrowLeft:6,ArrowRight:7});
const FRAME_MS=1000/60;
export function createNesAdapter({
  spawn=()=>new Worker(new URL('./nes-worker.mjs',import.meta.url),{type:'module'}),
  schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),
  now=()=>performance.now(),timeoutMs=2000,audioFactory=()=>createNesAudio()
}={}) {
  return {systemId:'nes',requiresFile:true,async create({surface,file,onFault=()=>{}}) {
    if(!file||file.size<16||file.size>MAX_NES_BYTES)throw Error('Choisis une ROM NES locale de 4 Mio maximum.');
    // Open Web Audio in the initiating user gesture, before awaiting ROM I/O.
    let audio=null,worker,ctx,image,bytes;
    try{audio=audioFactory();}catch{/* Audio unavailable: emulation remains functional. */}
    try{
      bytes=new Uint8Array(await file.arrayBuffer());validateNes(bytes);
      ctx=surface?.getContext('2d');if(!ctx)throw Error('Canvas 2D indisponible.');
      image=ctx.createImageData(NES_WIDTH,NES_HEIGHT);worker=spawn();
    }catch(error){audio?.close();throw error;}
    let seq=0,request=null,running=false,disposed=false,timer=null,inFlight=null,frame=0;
    const held=new Set();
    function finish(error,data) {
      if(!request)return;
      const p=request;request=null;clearTimeout(p.deadline);
      if(error)p.reject(error);else p.resolve(data);
    }
    const fail=error=>finish(error);
    worker.addEventListener('message',e=>{
      const msg=e.data;if(!request||msg.id!==request.id)return;
      if(msg.ok)finish(null,msg);else finish(Error(msg.error||'Erreur du moteur NES.'));
    });
    worker.addEventListener('error',()=>fail(Error('Moteur NES interrompu.')));
    worker.addEventListener('messageerror',()=>fail(Error('Réponse NES illisible.')));
    const ask=(type,data={},transfer=[])=>new Promise((resolve,reject)=>{
      if(disposed||request){reject(Error('Moteur NES indisponible.'));return;}
      const id=++seq;request={id,resolve,reject,deadline:setTimeout(()=>fail(Error('Délai du moteur NES dépassé.')),timeoutMs)};
      try{worker.postMessage({id,type,...data},transfer);}catch(e){finish(e);}
    });
    function input(button,pressed){if(!disposed)worker.postMessage({type:'input',button,pressed});}
    function release(){for(const key of held){input(BUTTONS[key],false);}held.clear();}
    function keydown(e){if(!running||!Object.hasOwn(BUTTONS,e.code)||e.ctrlKey||e.altKey||e.metaKey)return;e.preventDefault();if(!held.has(e.code)){held.add(e.code);input(BUTTONS[e.code],true);}}
    function keyup(e){if(!held.has(e.code))return;e.preventDefault();held.delete(e.code);input(BUTTONS[e.code],false);}
    function dispose(){
      if(disposed)return;running=false;if(timer!==null)cancel(timer);timer=null;
      held.clear();disposed=true;audio?.close();worker.terminate();finish(Error('Moteur NES arrêté.'));
      surface.removeEventListener('keydown',keydown);surface.removeEventListener('keyup',keyup);surface.removeEventListener('blur',release);
    }
    try{
      await ask('load',{bytes:bytes.buffer},[bytes.buffer]);
      surface.width=NES_WIDTH;surface.height=NES_HEIGHT;surface.dataset.frame='0';
      surface.addEventListener('keydown',keydown);surface.addEventListener('keyup',keyup);surface.addEventListener('blur',release);
    }catch(error){dispose();throw error;}
    async function draw(){
      const msg=await ask('frame');if(!(msg.pixels instanceof ArrayBuffer)||msg.pixels.byteLength!==NES_WIDTH*NES_HEIGHT*4)throw Error('Image NES invalide.');
      image.data.set(new Uint8ClampedArray(msg.pixels));ctx.putImageData(image,0,0);
      surface.dataset.frame=String(++frame);
      if(running){try{audio?.push(msg.audio);}catch{/* Audio must not stop video. */}}
    }
    function queue(delay){
      timer=schedule(()=>{timer=null;if(!running||disposed)return;const start=now();
        inFlight=draw();inFlight.then(()=>{inFlight=null;if(running&&!disposed)queue(Math.max(0,FRAME_MS-(now()-start)));},error=>{
          inFlight=null;running=false;dispose();onFault(error);
        });},delay);
    }
    async function pause(){running=false;audio?.flush();if(timer!==null)cancel(timer);timer=null;release();if(inFlight)await inFlight;}
    function resume(){if(disposed||running)return;running=true;audio?.unlock();surface.focus?.();queue(0);}
    return {async start(){await draw();resume();},pause,resume,step:draw,async stop(){try{await pause();}finally{dispose();ctx.clearRect(0,0,NES_WIDTH,NES_HEIGHT);surface.dataset.frame='0';}},dispose};
  }};
}
