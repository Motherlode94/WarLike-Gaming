export const SNES_WIDTH=512,SNES_HEIGHT=480,SNES_FRAME_MS=1000/60;
export const SNES_AUDIO_RATE=32040,SNES_MAX_AUDIO_FLOATS=2048;
export const MIN_SNES_BYTES=32768,MAX_SNES_BYTES=4*1024*1024;
export function validateSnes(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<MIN_SNES_BYTES||bytes.length>MAX_SNES_BYTES||(bytes.length&(bytes.length-1))!==0)
    throw Error('SNES : taille ROM non prise en charge (32 Kio–4 Mio, sans en-tête copieur).');
  let sum=0;for(const value of bytes)sum=(sum+value)&0xffff;
  const word=i=>bytes[i]|(bytes[i+1]<<8);
  const candidates=[];
  for(const [offset,mode] of [[0x7fc0,'lorom'],[0xffc0,'hirom']]){
    if(bytes.length<offset+64)continue;
    const map=bytes[offset+0x15],type=bytes[offset+0x16],exp=bytes[offset+0x17],ramExp=bytes[offset+0x18],region=bytes[offset+0x19];
    if(!((mode==='lorom'&&[0x20,0x30].includes(map))||(mode==='hirom'&&[0x21,0x31].includes(map))))continue;
    if(![0,1,2].includes(type)|| (type===0?ramExp!==0:ramExp<1||ramExp>5))continue;
    if(exp<5||exp>12||1024*2**exp!==bytes.length||![0,1].includes(region))continue;
    const complement=word(offset+0x1c),checksum=word(offset+0x1e);
    if((checksum^complement)!==0xffff||sum!==checksum||word(offset+0x3c)<0x8000)continue;
    candidates.push(Object.freeze({mode,fastRom:Boolean(map&16),romBytes:bytes.length,ramBytes:type===0?0:1024*2**ramExp,battery:type===2,audio:true}));
  }
  if(candidates.length!==1)throw Error('SNES : en-tête LoROM/HiROM invalide ou ambigu (format NTSC, taille, SRAM simple, contrôle et reset nécessaires).');
  return candidates[0];
}
