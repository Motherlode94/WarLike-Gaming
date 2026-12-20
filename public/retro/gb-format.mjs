export const GB_WIDTH=160,GB_HEIGHT=144,GB_FRAME_MS=70224/4194304*1000;
export const MAX_GB_BYTES=512*1024,MIN_GB_BYTES=32768;
export function validateGb(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<MIN_GB_BYTES||bytes.length>MAX_GB_BYTES)throw Error('ROM Game Boy invalide (32 à 512 Kio).');
  let checksum=0;for(let i=0x134;i<=0x14c;i++)checksum=(checksum-bytes[i]-1)&255;
  if(checksum!==bytes[0x14d])throw Error('Somme de contrôle de l’en-tête Game Boy incorrecte.');
  const size=bytes[0x148],type=bytes[0x147],ram=bytes[0x149],flag=bytes[0x143];
  if(size>4||bytes.length!==32768*(2**size))throw Error('Taille de cartouche Game Boy invalide.');
  // ROM-only and basic MBC1 boards: no RTC, rumble, external BIOS or persistent RAM.
  const boardOk=(type===0&&size===0&&ram===0)||(type===1&&ram===0)||([2,3].includes(type)&&[2,3].includes(ram));
  if(!boardOk)throw Error('Cartouche non prise en charge : ROM seule ou MBC1 avec RAM 0/8/32 Kio.');
  if(bytes[0x146]!==0)throw Error('Super Game Boy non pris en charge.');
  const mode=flag===0x80||flag===0xc0?'gbc':'gb';
  return {mode,type,romBytes:bytes.length,ramBytes:ram===2?8192:ram===3?32768:0};
}
