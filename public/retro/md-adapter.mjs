import {validateMd,MD_WIDTH,MD_HEIGHT,MIN_MD_BYTES,MAX_MD_BYTES,MD_MAX_AUDIO_FLOATS,MD_NTSC_AUDIO_RATE,MD_NTSC_FRAME_MS} from './md-format.mjs';
import {createPcmAudio} from './nes-audio.mjs';
import {createWorkerAdapter} from './worker-adapter.mjs';
// Matches the mdcore public button bits, including the 6-button pad.
const buttons=Object.freeze({ArrowUp:0,ArrowDown:1,ArrowLeft:2,ArrowRight:3,KeyZ:4,KeyC:5,KeyX:6,Enter:7,KeyE:8,KeyW:9,KeyQ:10,ShiftRight:11});
const config=Object.freeze({systemId:'megadrive',label:'Mega Drive',width:MD_WIDTH,height:MD_HEIGHT,minBytes:MIN_MD_BYTES,maxBytes:MAX_MD_BYTES,validate:validateMd,buttons,frameMs:MD_NTSC_FRAME_MS,timing:d=>d,workerUrl:new URL('./md-worker.mjs',import.meta.url)});
export function createMdAudio(options={}){return createPcmAudio({...options,sampleRate:MD_NTSC_AUDIO_RATE,maxAudioFloats:MD_MAX_AUDIO_FLOATS});}
export function createMdAdapter(options={}){return createWorkerAdapter(config,{audioFactory:()=>createMdAudio(),...options});}
