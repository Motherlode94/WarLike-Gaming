import {validateGb,GB_WIDTH,GB_HEIGHT,GB_FRAME_MS,MIN_GB_BYTES,MAX_GB_BYTES,GB_AUDIO_RATE,GB_MAX_AUDIO_FLOATS} from './gb-format.mjs';
import {createPcmAudio} from './nes-audio.mjs';
import {prepareGbSave} from './gb-save.mjs';
import {createWorkerAdapter} from './worker-adapter.mjs';
// Game Boy joypad order: right, left, up, down, A, B, select, start.
const buttons=Object.freeze({ArrowRight:0,ArrowLeft:1,ArrowUp:2,ArrowDown:3,KeyX:4,KeyZ:5,ShiftRight:6,Enter:7});
const config=Object.freeze({systemId:'gb',label:'Game Boy',width:GB_WIDTH,height:GB_HEIGHT,minBytes:MIN_GB_BYTES,maxBytes:MAX_GB_BYTES,validate:validateGb,buttons,frameMs:GB_FRAME_MS,workerUrl:new URL('./gb-worker.mjs',import.meta.url)});
export function createGbAudio(options={}){return createPcmAudio({...options,sampleRate:GB_AUDIO_RATE,maxAudioFloats:GB_MAX_AUDIO_FLOATS});}
export function createGbAdapter(options={}){const {saveOptions,...adapterOptions}=options;return createWorkerAdapter({...config,prepareSave:args=>prepareGbSave({...args,...saveOptions})},{audioFactory:()=>createGbAudio(),...adapterOptions});}
