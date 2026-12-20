export const GB_WIDTH=160,GB_HEIGHT=144,GB_FRAME_MS=70224/4194304*1000;
export const GB_AUDIO_RATE=Math.round(4194304/Math.floor(4194304/44100));
export const GB_MAX_AUDIO_FLOATS=4096,MAX_GB_BYTES=8*1024*1024,MIN_GB_BYTES=32768;
const RAM_BYTES={0:0,2:8192,3:32768,4:131072,5:65536};
export function validateGb(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<MIN_GB_BYTES||bytes.length>MAX_GB_BYTES)throw Error('ROM Game Boy invalide (32 Kio à 8 Mio).');
  let checksum=0;for(let i=0x134;i<=0x14c;i++)checksum=(checksum-bytes[i]-1)&255;
  if(checksum!==bytes[0x14d])throw Error('Somme de contrôle de l’en-tête Game Boy incorrecte.');
  const size=bytes[0x148],type=bytes[0x147],ram=bytes[0x149],flag=bytes[0x143];
  if(size>8||bytes.length!==32768*(2**size))throw Error('Taille de cartouche Game Boy invalide.');
  // MBC3 RTC and ordinary MBC3; rumble remains out of scope.
  let boardOk=false,ramBytes=RAM_BYTES[ram];
  if(type===0)boardOk=size===0&&ram===0;
  else if(type===1)boardOk=size<=4&&ram===0;
  else if([2,3].includes(type))boardOk=size<=4&&[2,3].includes(ram);
  else if([5,6].includes(type)){boardOk=size<=3&&ram===0;ramBytes=512;}
  else if([0x0f,0x11].includes(type))boardOk=size<=6&&ram===0;
  else if([0x10,0x12,0x13].includes(type))boardOk=size<=6&&[2,3].includes(ram);
  else if(type===0x19)boardOk=ram===0;
  else if([0x1a,0x1b].includes(type))boardOk=[2,3,4,5].includes(ram);
  if(!boardOk)throw Error('Cartouche non prise en charge : type 0x'+type.toString(16).padStart(2,'0').toUpperCase()+', code ROM 0x'+size.toString(16)+', code RAM 0x'+ram.toString(16)+'. ROM seule, MBC1/2/3 (RTC inclus) ou MBC5 sans rumble.');
  if(![0,3].includes(bytes[0x146]))throw Error('Indicateur Super Game Boy invalide.');
  const mode=flag===0x80||flag===0xc0?'gbc':'gb';
  return {mode,type,romBytes:bytes.length,ramBytes,battery:[3,6,0x0f,0x10,0x13,0x1b].includes(type),rtc:[0x0f,0x10].includes(type),sgbEnhanced:bytes[0x146]===3};
}
