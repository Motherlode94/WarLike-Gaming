export const NES_WIDTH=256, NES_HEIGHT=240;
export const MAX_NES_BYTES=4*1024*1024;
export function validateNes(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MAX_NES_BYTES||
      ![0x4e,0x45,0x53,0x1a].every((v,i)=>bytes[i]===v)) throw Error('ROM NES invalide (4 Mio maximum).');
  if((bytes[7]&0x0f)!==0||bytes.slice(8,16).some(v=>v!==0)) throw Error('Ce lot prend uniquement en charge les images iNES 1.0 NTSC à en-tête standard.');
  if(bytes[6]&4) throw Error('Images avec trainer non prises en charge.');
  const prg=bytes[4],chr=bytes[5],mapper=(bytes[6]>>4)|(bytes[7]&0xf0);
  if(!prg||bytes.length!==16+prg*16384+chr*8192) throw Error('ROM NES tronquée ou longueur incorrecte.');
  // Begin with the original fixed-bank mapper only; other mappers need their own certification.
  if(mapper!==0||prg>2||chr>1) throw Error('Mapper ou taille de cartouche non certifié : NROM uniquement.');
  return {mapper,prg,chr};
}
