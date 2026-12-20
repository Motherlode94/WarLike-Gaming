import {NES_AUDIO_RATE,MAX_AUDIO_FLOATS} from './nes-format.mjs';
const BLOCK_LEAD=0.045,MAX_LEAD=0.18,MAX_SOURCES=12,PLAYBACK_GAIN=0.45;
export function createPcmAudio({
  AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext,
  muted=false,onStatus=()=>{},sampleRate=NES_AUDIO_RATE,maxAudioFloats=MAX_AUDIO_FLOATS
}={}){
  let context=null,gain=null,closed=false,next=0;
  const sources=new Set();
  const status=()=>{
    onStatus(closed?'inactive':!context?'unavailable':muted?'muted':context.state==='running'?'ready':'blocked');
  };
  const flush=()=>{
    for(const source of sources){try{source.stop();}catch{}try{source.disconnect();}catch{}}
    sources.clear();next=0;
  };
  const unlock=()=>{
    if(!closed&&context&&context.state==='suspended'&&!muted){
      try{Promise.resolve(context.resume()).then(status,status);}catch{status();}
    }
  };
  try{
    if(AudioContextClass){context=new AudioContextClass();gain=context.createGain();gain.gain.value=muted?0:PLAYBACK_GAIN;gain.connect(context.destination);context.addEventListener?.('statechange',status);unlock();}
  }catch{try{context?.close()?.catch(()=>{});}catch{}context=null;gain=null;}
  status();
  function setMuted(value){
    muted=Boolean(value);if(!context||closed){status();return;}
    flush();gain.gain.value=muted?0:PLAYBACK_GAIN;if(!muted)unlock();status();
  }
  function setSampleRate(rate){
    if(!Number.isInteger(rate)||rate<8000||rate>192000)throw Error("Fréquence PCM invalide.");
    if(rate!==sampleRate){flush();sampleRate=rate;}
  }
  function push(buffer){
    if(closed||muted||!context||context.state!=='running')return false;
    if(!(buffer instanceof ArrayBuffer)||buffer.byteLength%8!==0||buffer.byteLength>maxAudioFloats*4||buffer.byteLength===0)return false;
    if(sources.size>=MAX_SOURCES||next-context.currentTime>MAX_LEAD)return false;
    const pcm=new Float32Array(buffer),n=pcm.length/2,samples=context.createBuffer(2,n,sampleRate);
    // Clamp to the documented PCM range; invalid floats become silence.
    for(let c=0;c<2;c++){const dest=samples.getChannelData(c);for(let i=0;i<n;i++){const value=pcm[i*2+c];dest[i]=Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0;}}
    const source=context.createBufferSource();source.buffer=samples;source.connect(gain);sources.add(source);
    source.onended=()=>{sources.delete(source);try{source.disconnect();}catch{}};
    try{if(next<context.currentTime+0.005)next=context.currentTime+BLOCK_LEAD;source.start(next);next+=samples.duration;return true;}
    catch{sources.delete(source);try{source.disconnect();}catch{}return false;}
  }
  function close(){
    if(closed)return;closed=true;flush();try{gain?.disconnect();}catch{}
    try{context?.removeEventListener?.('statechange',status);context?.close()?.catch(()=>{});}catch{}
    status();
  }
  return {push,flush,setMuted,setSampleRate,unlock,close};
}

export function createNesAudio(options={}){return createPcmAudio(options);}
