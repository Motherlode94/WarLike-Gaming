export const SNES_WIDTH=512,SNES_HEIGHT=480,SNES_FRAME_MS=1000/60;
export const MIN_SNES_BYTES=32768,MAX_SNES_BYTES=4*1024*1024;
export function validateSnes(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<MIN_SNES_BYTES||bytes.length>MAX_SNES_BYTES||(bytes.length&(bytes.length-1))!==0)
    throw Error('SNES : taille ROM LoROM non prise en charge (32 Kio–4 Mio, sans en-tête copieur).');
  if(bytes[0x7fd5]!==0x20||bytes[0x7fd6]!==0||bytes[0x7fd8]!==0)
    throw Error('SNES : uniquement LoROM lente, ROM seule, sans RAM ni puce additionnelle.');
  const exp=bytes[0x7fd7];
  if(exp<5||exp>12||1024*2**exp!==bytes.length)throw Error('SNES : taille déclarée incorrecte.');
  if(![0,1].includes(bytes[0x7fd9]))throw Error('SNES : uniquement régions NTSC Japon/Amérique du Nord.');
  const word=i=>bytes[i]|(bytes[i+1]<<8);
  const complement=word(0x7fdc),checksum=word(0x7fde);
  let sum=0;for(const value of bytes)sum=(sum+value)&0xffff;
  if((checksum^complement)!==0xffff||sum!==checksum)throw Error('SNES : somme de contrôle incorrecte.');
  if(word(0x7ffc)<0x8000)throw Error('SNES : vecteur de démarrage incorrect.');
  return Object.freeze({mode:'lorom',romBytes:bytes.length,audio:false});
}
