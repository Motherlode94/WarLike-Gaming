export const NES_WIDTH=256, NES_HEIGHT=240;
export const NES_AUDIO_RATE=48000, MAX_AUDIO_FLOATS=4096;
export const NES_MAPPERS=Object.freeze({0:"NROM",1:"MMC1",2:"UxROM",3:"CNROM",4:"MMC3",7:"AxROM"});
const powerOfTwo=n=>n>0&&(n&(n-1))===0;
const capped=(n,max)=>powerOfTwo(n)&&n<=max;
const fits=(mapper,prg,chr)=>{switch(mapper){
  case 0:return prg<=2&&chr<=1;
  case 1:return capped(prg,16)&&(chr===0||capped(chr,16));
  case 2:return prg>=2&&capped(prg,16)&&chr===0;
  case 3:return prg<=2&&capped(chr,4);
  case 4:return prg>=2&&capped(prg,32)&&capped(chr,32);
  case 7:return prg>=2&&capped(prg,16)&&chr===0;
  default:return false;
}};
export const MAX_NES_BYTES=4*1024*1024;
export function validateNes(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MAX_NES_BYTES||
      ![0x4e,0x45,0x53,0x1a].every((v,i)=>bytes[i]===v)) throw Error('ROM NES invalide (4 Mio maximum).');
  if((bytes[7]&0x0f)!==0||bytes.slice(8,16).some(v=>v!==0)) throw Error('Ce lot prend uniquement en charge les images iNES 1.0 NTSC à en-tête standard.');
  if(bytes[6]&4) throw Error('Images avec trainer non prises en charge.');
  const prg=bytes[4],chr=bytes[5],mapper=(bytes[6]>>4)|(bytes[7]&0xf0);
  if(!prg||bytes.length!==16+prg*16384+chr*8192) throw Error('ROM NES tronquée ou longueur incorrecte.');
  // Only the boards and bank sizes covered by synthetic bank-switch tests.
  if(!fits(mapper,prg,chr)) throw Error('Mapper ou taille hors périmètre : NROM, MMC1, UxROM, CNROM, MMC3 et AxROM.');
  return {mapper,prg,chr};
}
