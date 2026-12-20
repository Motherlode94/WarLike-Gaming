export const SNES_WIDTH=512,SNES_HEIGHT=480,SNES_FRAME_MS=1000/60;
export const SNES_AUDIO_RATE=32040,SNES_MAX_AUDIO_FLOATS=2048;
export const MIN_SNES_BYTES=32768,MAX_SNES_ROM=4*1024*1024,SNES_COPIER_HEADER=512,MAX_SNES_BYTES=MAX_SNES_ROM+SNES_COPIER_HEADER;
const kib=n=>Math.round(n/1024)+' Kio';
// Copier dumps (.smc, .swc, .fig) carry a 512-byte header before the cartridge data.
export function normalizeSnes(bytes){
  if(!(bytes instanceof Uint8Array))throw Error('SNES : données de ROM invalides.');
  const copier=bytes.length%0x8000===SNES_COPIER_HEADER;
  const rom=copier?bytes.subarray(SNES_COPIER_HEADER):bytes;
  if(rom.length%0x8000)throw Error('SNES : taille de fichier inattendue ('+bytes.length+' octets) : ni ROM brute (multiple de 32 Kio) ni ROM avec en-tête copieur de 512 octets.');
  if(rom.length<MIN_SNES_BYTES)throw Error('SNES : ROM trop petite (32 Kio minimum).');
  if(rom.length>MAX_SNES_ROM)throw Error('SNES : ROM de '+kib(rom.length)+' : plus de 4 Mio (ExHiROM) non pris en charge.');
  return {bytes:rom,copier};
}
// Checksum over the ROM as the cartridge bus sees it: a size that is not a power of two has its
// upper part repeated to fill the next power of two (same rule as the SnesJs loader).
export function snesChecksum(bytes){
  let size=1;while(size<bytes.length)size*=2;
  let sum=0;
  if(size===bytes.length){for(const value of bytes)sum=(sum+value)&0xffff;return {sum,size};}
  const half=size/2,extra=bytes.length-half;
  for(let i=0;i<half;i++)sum=(sum+bytes[i])&0xffff;
  for(let i=half;i<size;i++)sum=(sum+bytes[half+(i%extra)])&0xffff;
  return {sum,size};
}
// Cartridge region codes using PAL timing (Europe, Nordic countries, France, Germany, Australia…).
const PAL_REGIONS=new Set([2,3,4,5,6,7,8,9,10,11,12,17]);
const SPECIAL_MAPS={0x22:'S-DD1 / ExLoROM',0x23:'SA-1',0x25:'ExHiROM',0x32:'SA-1 / ExLoROM',0x35:'ExHiROM',0x2a:'SPC7110',0x3a:'SPC7110'};
function readHeader(bytes,offset,mode){
  if(bytes.length<offset+64)return null;
  const word=i=>bytes[i]|(bytes[i+1]<<8);
  const map=bytes[offset+0x15],type=bytes[offset+0x16],exp=bytes[offset+0x17],ramExp=bytes[offset+0x18],region=bytes[offset+0x19];
  const mapOk=(mode==='lorom'&&[0x20,0x30].includes(map))||(mode==='hirom'&&[0x21,0x31].includes(map));
  const vectorOk=word(offset+0x3c)>=0x8000;
  const checksumPair=(word(offset+0x1c)^word(offset+0x1e))===0xffff;
  return {mode,offset,map,type,exp,ramExp,region,mapOk,vectorOk,checksumPair,checksum:word(offset+0x1e),plausible:mapOk&&vectorOk};
}
export function validateSnes(input){
  const {bytes,copier}=normalizeSnes(input);
  const {sum,size}=snesChecksum(bytes);
  const headers=[readHeader(bytes,0x7fc0,'lorom'),readHeader(bytes,0xffc0,'hirom')].filter(Boolean);
  const plausible=headers.filter(h=>h.plausible),matching=plausible.filter(h=>h.checksumPair&&h.checksum===sum);
  let header=matching.length===1?matching[0]:matching.length===0&&plausible.length===1?plausible[0]:null;
  if(!header){
    const special=headers.find(h=>SPECIAL_MAPS[h.map]&&h.vectorOk);
    if(special)throw Error('SNES : carte mémoire '+SPECIAL_MAPS[special.map]+' non émulée.');
    throw Error(plausible.length>1?'SNES : en-têtes LoROM et HiROM tous deux plausibles, sans somme de contrôle pour trancher.':'SNES : aucun en-tête LoROM/HiROM reconnu (carte mémoire, vecteur reset).');
  }
  const warnings=[];
  if(copier)warnings.push('En-tête copieur de 512 octets retiré.');
  if(!(header.checksumPair&&header.checksum===sum))warnings.push('Somme de contrôle de l’en-tête incorrecte (sans effet sur la console).');
  if(PAL_REGIONS.has(header.region))throw Error('SNES : cartouche PAL (code région '+header.region+') ; seul le NTSC est émulé.');
  if(header.region>20)warnings.push('Code région inconnu ('+header.region+') : NTSC utilisé.');
  if(header.type>2)throw Error('SNES : coprocesseur de cartouche (DSP, Super FX, SA-1, S-DD1… type '+header.type.toString(16)+') non émulé.');
  if(header.type===0?header.ramExp!==0:header.ramExp<1||header.ramExp>5)throw Error('SNES : taille de SRAM déclarée non prise en charge.');
  const declared=header.exp>=5&&header.exp<=13?1024*2**header.exp:0;
  if(!declared)throw Error('SNES : taille de ROM déclarée invalide.');
  if(declared>=2*bytes.length)throw Error('SNES : en-tête déclarant '+kib(declared)+' pour '+kib(bytes.length)+' de données (ROM incomplète).');
  if(declared!==size)warnings.push('Taille déclarée ('+kib(declared)+') différente du fichier ('+kib(bytes.length)+').');
  return Object.freeze({mode:header.mode,fastRom:Boolean(header.map&16),romBytes:bytes.length,copierHeader:copier,ramBytes:header.type===0?0:1024*2**header.ramExp,battery:header.type===2,audio:true,warnings:Object.freeze(warnings)});
}
