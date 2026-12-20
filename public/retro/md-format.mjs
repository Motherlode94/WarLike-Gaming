export const MD_WIDTH=640,MD_HEIGHT=480,MIN_MD_BYTES=32768,MD_SMD_HEADER=0x200;
// mdcore keeps up to 8 MiB of cartridge (MD_ROM_MAX), banked with the SSF2 mapper above 4 MiB.
export const MAX_MD_ROM=8*1024*1024,MAX_MD_BYTES=MAX_MD_ROM+MD_SMD_HEADER,MD_MAX_AUDIO_FLOATS=2400;
export const MD_NTSC_AUDIO_RATE=53267,MD_PAL_AUDIO_RATE=52781;
export const MD_NTSC_FRAME_MS=1000000/59923,MD_PAL_FRAME_MS=1000000/49701;
export const MD_SRAM_MAX=0x10000;
export const MD_REGIONS=Object.freeze({jp:1,us:2,eu:3});
const REGION_NAMES=Object.freeze({1:'Japon (NTSC)',2:'Amérique (NTSC)',3:'Europe (PAL)'});
export const mdHeaderName=bytes=>String.fromCharCode(...bytes.slice(0x100,0x110)).trim();
// The console's own security check only looks for "SEGA" at 0x100; mdcore loads any such header.
export const isMdHeader=bytes=>bytes.length>=0x110&&/^ ?SEGA/.test(mdHeaderName(bytes))&&!/32X/.test(mdHeaderName(bytes));

// Interleaved .smd dumps: 512-byte copier header (bytes 8–9 = AA BB), then 16 KiB blocks
// holding the odd bytes followed by the even bytes. Returns plain cartridge bytes.
export const isSmd=bytes=>bytes.length>MD_SMD_HEADER&&(bytes.length-MD_SMD_HEADER)%0x4000===0&&bytes[8]===0xaa&&bytes[9]===0xbb;
export function deinterleaveSmd(bytes,blocks=Infinity){
  const n=Math.min(blocks,(bytes.length-MD_SMD_HEADER)/0x4000),out=new Uint8Array(n*0x4000);
  for(let b=0;b<n;b++){
    const src=MD_SMD_HEADER+b*0x4000,dst=b*0x4000;
    for(let i=0;i<0x2000;i++){out[dst+i*2+1]=bytes[src+i];out[dst+i*2]=bytes[src+0x2000+i];}
  }
  return out;
}
export function normalizeMd(bytes){
  if(!(bytes instanceof Uint8Array))throw Error('Mega Drive : données de ROM invalides.');
  return isSmd(bytes)?{bytes:deinterleaveSmd(bytes),format:'smd'}:{bytes,format:'raw'};
}

// Header regions: letters J/U/E (old headers) or one hex digit of flags (bit0 J, bit2 U, bit3 E).
export function headerRegions(bytes){
  const code=String.fromCharCode(...bytes.slice(0x1f0,0x1f3));
  let j=false,u=false,e=false;
  for(const c of code){if(c==='J')j=true;else if(c==='U')u=true;else if(c==='E')e=true;}
  const first=code[0];
  if(!(j||u||e)&&/^[0-9A-F]$/.test(first)){const n=parseInt(first,16);j=Boolean(n&1);u=Boolean(n&4);e=Boolean(n&8);}
  return Object.freeze([...(j?['jp']:[]),...(u?['us']:[]),...(e?['eu']:[])]);
}
// A dump's file name often says which release it is ("(Europe)", "(E)", "PAL"); used only to pick
// among regions the header itself allows, never to force one it does not declare.
export function regionHint(name=''){
  const tags=[...String(name).matchAll(/[([]([^)\]]{1,40})[)\]]/g)].flatMap(m=>m[1].split(/[,\s]+/)).map(t=>t.toUpperCase());
  const eu=tags.some(t=>['E','EUR','EUROPE','PAL'].includes(t)),us=tags.some(t=>['U','USA','US'].includes(t)),jp=tags.some(t=>['J','JPN','JAPAN'].includes(t));
  // A name listing several markets says nothing about which one this dump is.
  return eu+us+jp===1?(eu?'eu':us?'us':'jp'):null;
}
export function chooseRegion(declared,{region='auto',fileName=''}={}){
  if(region!=='auto'){
    if(!Object.hasOwn(MD_REGIONS,region))throw Error('Mega Drive : région demandée inconnue.');
    return {region:MD_REGIONS[region],source:'manual'};
  }
  const hint=regionHint(fileName);
  if(hint&&declared.includes(hint))return {region:MD_REGIONS[hint],source:'file-name'};
  // Same priority as the core and the console's usual market: U, then J, then E.
  const pick=declared.includes('us')?'us':declared.includes('jp')?'jp':declared.includes('eu')?'eu':null;
  return pick?{region:MD_REGIONS[pick],source:'header'}:{region:MD_REGIONS.us,source:'default'};
}

// Battery RAM as the core maps it: "RA" at 0x1B0, start at 0x1B4 (even), end at 0x1B8 (odd),
// within 0x200000–0x3FFFFF, at most 64 KiB. Serial EEPROM carts declare a one- or two-byte range
// there and need an I²C chip the core does not emulate: they are refused rather than run unsaved.
export function sramInfo(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=String.fromCharCode(bytes[0x1b0],bytes[0x1b1]);
  if(tag!=='RA'){
    const blank=[...bytes.slice(0x1b0,0x1bc)].every(v=>v===0x20||v===0);
    return {sram:null,warning:blank?null:'Déclaration de mémoire de cartouche non standard ignorée : pas de sauvegarde.'};
  }
  const rawStart=view.getUint32(0x1b4),rawEnd=view.getUint32(0x1b8),type=bytes[0x1b2];
  if(rawEnd>=rawStart&&rawEnd-rawStart<2)throw Error('Mega Drive : EEPROM série (I²C) non émulée par le moteur ; cartouche refusée pour ne pas perdre de progression.');
  let start=rawStart&0xfffffe,end=rawEnd|1;
  if(start<0x200000||start>=0x400000||end<=start)return {sram:null,warning:'SRAM déclarée avec une plage invalide : pas de sauvegarde.'};
  if(end-start>=MD_SRAM_MAX)end=start+MD_SRAM_MAX-1;
  const lanes=type===0xf8||type===0xb8?'odd':type===0xf0||type===0xb0?'even':'both';
  return {sram:Object.freeze({start,end,bytes:end-start+1,lanes,type}),warning:null};
}

export function validateMd(input,options={}){
  const {bytes,format}=normalizeMd(input);
  if(bytes.length<MIN_MD_BYTES||bytes.length>MAX_MD_ROM||bytes.length%2)throw Error('Mega Drive : ROM de 32 Kio à 8 Mio, taille paire requise (.md, .gen, .bin ou .smd).');
  if(!isMdHeader(bytes))throw Error('Mega Drive : en-tête « SEGA » attendu à 0x100, pas de 32X ni de CD.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const stack=view.getUint32(0),pc=view.getUint32(4);
  // The 68000 ignores the top address byte: the stack must point into work RAM (or be set later, 0).
  const sp=stack&0xffffff;
  if(stack%2||(sp!==0&&sp<0xff0000)||pc<0x200||pc>=bytes.length||pc%2)throw Error('Mega Drive : vecteurs 68000 invalides.');
  const warnings=[];
  // Real consoles never verify these fields; many valid dumps, hacks and translations get them wrong.
  if(view.getUint32(0x1a0)!==0||view.getUint32(0x1a4)!==bytes.length-1)warnings.push('Plage ROM déclarée différente de la taille du fichier.');
  let sum=0;for(let i=0x200;i<bytes.length;i+=2)sum=(sum+view.getUint16(i))&65535;
  if(sum!==view.getUint16(0x18e))warnings.push('Somme de contrôle de l’en-tête incorrecte (sans effet sur la console).');
  const {sram,warning}=sramInfo(bytes);if(warning)warnings.push(warning);
  const io=String.fromCharCode(...bytes.slice(0x190,0x1a0)).replace(/\0/g,' ').trim();
  if(/C/.test(io)&&!/J/.test(io))throw Error('Mega Drive : jeu Mega-CD, non pris en charge.');
  if(io&&!/J/.test(io))warnings.push('L’en-tête ne déclare pas la manette standard ; périphérique spécial non émulé.');
  const unsupported=[...new Set(io.replace(/[J6 ]/g,''))];
  if(unsupported.length)warnings.push('Périphériques déclarés non émulés : '+unsupported.join(', ')+'.');
  const declared=headerRegions(bytes);
  if(!declared.length)warnings.push('Aucune région déclarée : Amérique (NTSC) par défaut.');
  const {region,source}=chooseRegion(declared,options);
  const regionKey=Object.keys(MD_REGIONS).find(k=>MD_REGIONS[k]===region);
  if(source==='manual'&&declared.length&&!declared.includes(regionKey))warnings.push('Région choisie absente de l’en-tête : le jeu peut refuser de démarrer.');
  const pal=region===3;
  return Object.freeze({mode:'megadrive',format,romBytes:bytes.length,mapper:bytes.length>0x400000?'ssf2':'none',
    region,regionName:REGION_NAMES[region],regionSource:source,declaredRegions:declared,pal,
    sram,battery:Boolean(sram),warnings:Object.freeze(warnings),
    frameMs:pal?MD_PAL_FRAME_MS:MD_NTSC_FRAME_MS,sampleRate:pal?MD_PAL_AUDIO_RATE:MD_NTSC_AUDIO_RATE});
}
