import {validateMd,MD_WIDTH,MD_HEIGHT,MIN_MD_BYTES,MAX_MD_BYTES,MD_MAX_AUDIO_FLOATS,MD_NTSC_AUDIO_RATE,MD_NTSC_FRAME_MS} from './md-format.mjs';
import {createPcmAudio} from './nes-audio.mjs';
import {prepareMdSave} from './md-save.mjs';
import {createWorkerAdapter} from './worker-adapter.mjs';
// Matches the mdcore public button bits, including the 6-button pad.
export const MD_BUTTONS=Object.freeze({up:0,down:1,left:2,right:3,B:4,C:5,A:6,start:7,Z:8,Y:9,X:10,mode:11});
const buttons=Object.freeze({ArrowUp:0,ArrowDown:1,ArrowLeft:2,ArrowRight:3,KeyZ:4,KeyC:5,KeyX:6,Enter:7,KeyE:8,KeyW:9,KeyQ:10,ShiftRight:11});
// W3C "standard" gamepad layout: bottom row A B C on the left, bottom and right face buttons,
// top row X Y Z on the left bumper, top face button and right bumper; Start = 9, Mode = 8 (Select).
const STANDARD=Object.freeze([[2,'A'],[0,'B'],[1,'C'],[4,'X'],[3,'Y'],[5,'Z'],[9,'start'],[8,'mode'],[12,'up'],[13,'down'],[14,'left'],[15,'right']]);
const STICK=0.5;
export function mdGamepadMask(pad){
  if(!pad||pad.connected===false||!pad.buttons)return 0;
  let mask=0;
  for(const [index,name] of STANDARD)if(pad.buttons[index]?.pressed)mask|=1<<MD_BUTTONS[name];
  const [x=0,y=0]=pad.axes??[];
  if(x<=-STICK)mask|=1<<MD_BUTTONS.left;if(x>=STICK)mask|=1<<MD_BUTTONS.right;
  if(y<=-STICK)mask|=1<<MD_BUTTONS.up;if(y>=STICK)mask|=1<<MD_BUTTONS.down;
  // A pad cannot press opposite directions; the hardware never reports both.
  if((mask&3)===3)mask&=~3;if((mask&12)===12)mask&=~12;
  return mask;
}
// First connected controller drives port 1, second port 2.
export function mdGamepadMasks(list){
  const pads=Array.from(list??[]).filter(p=>p&&p.connected!==false).slice(0,2);
  return [mdGamepadMask(pads[0]),mdGamepadMask(pads[1])];
}
const config=Object.freeze({systemId:'megadrive',label:'Mega Drive',width:MD_WIDTH,height:MD_HEIGHT,minBytes:MIN_MD_BYTES,maxBytes:MAX_MD_BYTES,validate:validateMd,buttons,frameMs:MD_NTSC_FRAME_MS,timing:d=>d,gamepad:mdGamepadMasks,workerUrl:new URL('./md-worker.mjs',import.meta.url)});
export function createMdAudio(options={}){return createPcmAudio({...options,sampleRate:MD_NTSC_AUDIO_RATE,maxAudioFloats:MD_MAX_AUDIO_FLOATS});}
export function createMdAdapter(options={}){const {saveOptions,...adapterOptions}=options;return createWorkerAdapter({...config,prepareSave:args=>prepareMdSave({...args,...saveOptions})},{audioFactory:()=>createMdAudio(),...adapterOptions});}
