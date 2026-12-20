export const MD_WIDTH=640,MD_HEIGHT=480,MIN_MD_BYTES=32768,MAX_MD_BYTES=4*1024*1024,MD_MAX_AUDIO_FLOATS=2400;
export const MD_NTSC_AUDIO_RATE=53267,MD_PAL_AUDIO_RATE=52781;
export const MD_NTSC_FRAME_MS=1000000/59923,MD_PAL_FRAME_MS=1000000/49701;
export const mdHeaderName=bytes=>String.fromCharCode(...bytes.slice(0x100,0x110)).trim();
export const isMdHeader=bytes=>['SEGA MEGA DRIVE','SEGA GENESIS'].includes(mdHeaderName(bytes));
export function validateMd(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<MIN_MD_BYTES||bytes.length>MAX_MD_BYTES||bytes.length%2)throw Error('Mega Drive : ROM brute de 32 Kio à 4 Mio, taille paire requise.');
  if(!isMdHeader(bytes))throw Error('Mega Drive : en-tête SEGA MEGA DRIVE / GENESIS attendu, pas de 32X ni de CD.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const stack=view.getUint32(0),pc=view.getUint32(4);
  if(stack<0xff0000||stack>0x1000000||stack%2||pc<0x200||pc>=bytes.length||pc%2)throw Error('Mega Drive : vecteurs 68000 invalides.');
  if(view.getUint32(0x1a0)!==0||view.getUint32(0x1a4)!==bytes.length-1)throw Error('Mega Drive : plage ROM déclarée incorrecte.');
  let sum=0;for(let i=0x200;i<bytes.length;i+=2)sum=(sum+view.getUint16(i))&65535;
  if(sum!==view.getUint16(0x18e))throw Error('Mega Drive : somme de contrôle incorrecte.');
  // A deliberately conservative first release: reject external RAM and
  // unusual peripherals/mappers rather than treating them as ordinary ROM.
  const ram=String.fromCharCode(bytes[0x1b0],bytes[0x1b1]);
  if(ram!=='  '&&ram!=='\0\0')throw Error('Mega Drive : SRAM/EEPROM ou extension de cartouche non prise en charge dans ce lot.');
  const io=String.fromCharCode(...bytes.slice(0x190,0x1a0)).trim();
  if(!/^[J6 ]+$/.test(io)||!io.includes('J'))throw Error('Mega Drive : manette standard requise (J / 6).');
  const code=String.fromCharCode(...bytes.slice(0x1f0,0x1f3)).trim();
  let j=false,u=false,e=false;
  if(/^[JUE]{1,3}$/.test(code)){j=code.includes('J');u=code.includes('U');e=code.includes('E');}
  else if(/^[0-9A-F]$/.test(code)){const n=parseInt(code,16);j=Boolean(n&1);u=Boolean(n&4);e=Boolean(n&8);}
  if(!(j||u||e))throw Error('Mega Drive : région J/U/E ou masque hexadécimal valide requis.');
  const region=u?2:j?1:3,pal=region===3;
  return Object.freeze({mode:'megadrive',romBytes:bytes.length,region,pal,frameMs:pal?MD_PAL_FRAME_MS:MD_NTSC_FRAME_MS,sampleRate:pal?MD_PAL_AUDIO_RATE:MD_NTSC_AUDIO_RATE});
}
