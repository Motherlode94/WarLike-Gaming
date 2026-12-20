import {validateSnes,SNES_WIDTH,SNES_HEIGHT,SNES_FRAME_MS,MIN_SNES_BYTES,MAX_SNES_BYTES,SNES_AUDIO_RATE,SNES_MAX_AUDIO_FLOATS} from './snes-format.mjs';
import {createPcmAudio} from './nes-audio.mjs';
import {createWorkerAdapter} from './worker-adapter.mjs';
// SNES serial joypad order: B,Y,Select,Start,Up,Down,Left,Right,A,X,L,R.
const buttons=Object.freeze({KeyZ:0,KeyA:1,ShiftRight:2,Enter:3,ArrowUp:4,ArrowDown:5,ArrowLeft:6,ArrowRight:7,KeyX:8,KeyS:9,KeyQ:10,KeyE:11});
const config=Object.freeze({systemId:'snes',label:'Super Nintendo',width:SNES_WIDTH,height:SNES_HEIGHT,minBytes:MIN_SNES_BYTES,maxBytes:MAX_SNES_BYTES,validate:validateSnes,buttons,frameMs:SNES_FRAME_MS,workerUrl:new URL('./snes-worker.mjs',import.meta.url)});
export function createSnesAudio(options={}){return createPcmAudio({...options,sampleRate:SNES_AUDIO_RATE,maxAudioFloats:SNES_MAX_AUDIO_FLOATS});}
export function createSnesAdapter(options={}){return createWorkerAdapter(config,{audioFactory:()=>createSnesAudio(),...options});}
