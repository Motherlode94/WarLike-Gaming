export function createWorkerAdapter(config,{
  spawn=()=>new Worker(config.workerUrl,{type:'module'}),
  schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),
  now=()=>performance.now(),timeoutMs=2000,audioFactory=()=>null,
  getGamepads=()=>{try{return globalThis.navigator?.getGamepads?.()??[];}catch{return [];}}
}={}) {
  const {systemId,label,width,height,minBytes,maxBytes,validate,buttons,frameMs}=config;
  return {systemId,requiresFile:true,async create({surface,file,onFault=()=>{},backup=null,onSaveStatus=()=>{},options={}}) {
    if(!file||file.size<minBytes||file.size>maxBytes)throw Error('Choisis une ROM locale '+label+' valide.');
    // Open Web Audio in the initiating user gesture, before awaiting ROM I/O.
    let audio=null,worker,ctx,image,bytes,details,sessionOptions,save=null,cadence=frameMs;
    try{audio=audioFactory();}catch{/* Audio unavailable: emulation remains functional. */}
    try{
      bytes=new Uint8Array(await file.arrayBuffer());sessionOptions={...options,fileName:file.name};details=validate(bytes,sessionOptions);
      if(config.timing){const timing=config.timing(details);
        if(!Number.isFinite(timing.frameMs)||timing.frameMs<=0)throw Error("Cadence du moteur invalide.");
        cadence=timing.frameMs;audio?.setSampleRate?.(timing.sampleRate);
      }
      if(config.prepareSave)save=await config.prepareSave({bytes,details,backup,onStatus:onSaveStatus});
      ctx=surface?.getContext('2d');if(!ctx)throw Error('Canvas 2D indisponible.');
      image=ctx.createImageData(width,height);worker=spawn();
    }catch(error){save?.dispose();audio?.close();throw error;}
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
      if(msg.ok)finish(null,msg);else finish(Error(msg.error||'Erreur du moteur '+label+'.'));
    });
    worker.addEventListener('error',()=>fail(Error('Moteur '+label+' interrompu.')));
    worker.addEventListener('messageerror',()=>fail(Error('Réponse '+label+' illisible.')));
    const ask=(type,data={},transfer=[])=>new Promise((resolve,reject)=>{
      if(disposed||request){reject(Error('Moteur '+label+' indisponible.'));return;}
      const id=++seq;request={id,resolve,reject,deadline:setTimeout(()=>fail(Error('Délai du moteur '+label+' dépassé.')),timeoutMs)};
      try{worker.postMessage({id,type,...data},transfer);}catch(e){finish(e);}
    });
    function input(button,pressed){if(!disposed)worker.postMessage({type:'input',button,pressed});}
    function release(){for(const key of held){input(buttons[key],false);}held.clear();}
    function keydown(e){if(!running||!Object.hasOwn(buttons,e.code)||e.ctrlKey||e.altKey||e.metaKey)return;e.preventDefault();if(!held.has(e.code)){held.add(e.code);input(buttons[e.code],true);}}
    function keyup(e){if(!held.has(e.code))return;e.preventDefault();held.delete(e.code);input(buttons[e.code],false);}
    function dispose(){
      if(disposed)return;running=false;if(timer!==null)cancel(timer);timer=null;
      held.clear();disposed=true;save?.dispose();audio?.close();worker.terminate();finish(Error('Moteur '+label+' arrêté.'));
      surface.removeEventListener('keydown',keydown);surface.removeEventListener('keyup',keyup);surface.removeEventListener('blur',release);
    }
    try{
      // The Worker validates again with exactly the same options, so page and engine agree on region and timing.
      const loaded=await ask('load',{bytes:bytes.buffer,...save?.load,options:sessionOptions},[bytes.buffer]);
      if(loaded.details){
        if(loaded.details.pal!==undefined&&details.pal!==undefined&&loaded.details.pal!==details.pal)throw Error('Moteur '+label+' : région différente de la validation.');
        details=loaded.details;
      }
      surface.width=width;surface.height=height;surface.dataset.frame='0';
      surface.addEventListener('keydown',keydown);surface.addEventListener('keyup',keyup);surface.addEventListener('blur',release);
    }catch(error){dispose();throw error;}
    // Physical controllers (standard Gamepad mapping), read once per frame; only changes are sent.
    const padMasks=[];
    function pollPads(){
      if(!config.gamepad)return;
      let list;try{list=getGamepads();}catch{return;}
      const masks=config.gamepad(list);
      masks.forEach((mask,port)=>{if(mask!==padMasks[port]){padMasks[port]=mask;worker.postMessage({type:'pad',port,mask});}});
    }
    async function draw(){
      if(running)pollPads();
      const checkpoint=Boolean(save&&(frame+1)%60===0);
      const msg=await ask('frame',checkpoint?{checkpoint:true}:{});
      if(checkpoint&&msg.save)save.checkpoint(msg.save);if(!(msg.pixels instanceof ArrayBuffer)||msg.pixels.byteLength!==width*height*4)throw Error('Image '+label+' invalide.');
      image.data.set(new Uint8ClampedArray(msg.pixels));ctx.putImageData(image,0,0);
      surface.dataset.frame=String(++frame);
      if(running){try{audio?.push(msg.audio);}catch{/* Audio must not stop video. */}}
    }
    function queue(delay){
      timer=schedule(()=>{timer=null;if(!running||disposed)return;const start=now();
        inFlight=draw();inFlight.then(()=>{inFlight=null;if(running&&!disposed)queue(Math.max(0,cadence-(now()-start)));},error=>{
          inFlight=null;running=false;dispose();onFault(error);
        });},delay);
    }
    function releasePads(){padMasks.forEach((mask,port)=>{if(mask){padMasks[port]=0;if(!disposed)worker.postMessage({type:'pad',port,mask:0});}});}
    async function suspend(){running=false;audio?.flush();if(timer!==null)cancel(timer);timer=null;release();releasePads();if(inFlight)await inFlight;}
    async function checkpoint(){return save.checkpoint((await ask('checkpoint')).save);}
    async function pause(){await suspend();if(save)await checkpoint();}
    async function saveNow(){
      const wasRunning=running;await suspend();
      try{return await checkpoint();}finally{if(wasRunning&&!disposed)resume();}
    }
    function resume(){if(disposed||running)return;running=true;audio?.unlock();surface.focus?.();queue(0);}
    return {details,async start(){await draw();resume();},pause,resume,step:draw,...(save?{saveNow}:{}),async stop(){try{await pause();}finally{dispose();ctx.clearRect(0,0,width,height);surface.dataset.frame='0';}},dispose};
  }};
}
