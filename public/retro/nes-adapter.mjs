import {createNesAudio} from './nes-audio.mjs';
import {validateNes,MAX_NES_BYTES,NES_WIDTH,NES_HEIGHT} from './nes-format.mjs';
import {createWorkerAdapter} from './worker-adapter.mjs';
const buttons=Object.freeze({KeyX:0,KeyZ:1,ShiftRight:2,Enter:3,ArrowUp:4,ArrowDown:5,ArrowLeft:6,ArrowRight:7});
const config=Object.freeze({systemId:'nes',label:'NES',width:NES_WIDTH,height:NES_HEIGHT,minBytes:16,maxBytes:MAX_NES_BYTES,validate:validateNes,buttons,frameMs:1000/60,workerUrl:new URL('./nes-worker.mjs',import.meta.url)});
export function createNesAdapter(options={}){return createWorkerAdapter(config,{audioFactory:()=>createNesAudio(),...options});}
