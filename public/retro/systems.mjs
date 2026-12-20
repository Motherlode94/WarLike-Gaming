import {isMdHeader,deinterleaveSmd,MD_SMD_HEADER} from './md-format.mjs';
const entries = [
  ['diagnostic','Diagnostic WarLike','Test local du gestionnaire',[]],
  ['nes','NES / Famicom','8 bits',['nes']],
  ['snes','Super Nintendo','16 bits',['sfc','smc']],
  ['gb','Game Boy / Color','Portable',['gb','gbc']],
  ['gba','Game Boy Advance','Portable',['gba']],
  ['megadrive','Mega Drive / Genesis','16 bits',['md','gen','bin','smd']],
  ['n64','Nintendo 64','3D',['n64','z64','v64']],
  ['ps1','PlayStation','3D',['cue','bin','iso','chd']],
  ['nds','Nintendo DS','Portable',['nds']],
  ['psp','PlayStation Portable','Portable',['iso','cso']],
  ['arcade','Arcade','Bornes',['rom','bin']],
  ['dos','DOS','PC',['img','ima','iso']],
  ['x86','PC x86','Systèmes anciens',['img','ima','iso']]
];
export const SYSTEMS = Object.freeze(entries.map(([id,label,family,extensions]) =>
  Object.freeze({id,label,family,extensions:Object.freeze(extensions)})));
export const MAX_INPUT_BYTES = 1024 * 1024 * 1024;
const getExtension = name => name.toLowerCase().split('.').pop();
const matches = (bytes, expected) => expected.every((value, i) => bytes[i] === value);
export function findSystem(id) { return SYSTEMS.find(system => system.id === id); }

// These are identification hints only, never a proof that a core can run the ROM.
export function detectHeader(bytes) {
  if (matches(bytes,[0x4e,0x45,0x53,0x1a])) return 'nes';
  if ([[0x80,0x37,0x12,0x40],[0x37,0x80,0x40,0x12],[0x40,0x12,0x37,0x80]].some(m=>matches(bytes,m))) return 'n64';
  if(bytes.length>=0x110&&isMdHeader(bytes))return 'megadrive';
  // Interleaved .smd: copier header marker, then the cartridge header inside the first 16 KiB block.
  if(bytes.length>=MD_SMD_HEADER+0x4000&&bytes[8]===0xaa&&bytes[9]===0xbb&&isMdHeader(deinterleaveSmd(bytes,1)))return 'megadrive';
  return null;
}
export async function inspectLocalFile(file) {
  if (!file || typeof file.name !== 'string' || !file.name.trim() ||
      file.name.length > 255 || !Number.isSafeInteger(file.size) ||
      file.size <= 0 || file.size > MAX_INPUT_BYTES || typeof file.slice !== 'function') {
    throw new Error('Choisis un fichier local non vide de 1 Gio maximum.');
  }
  const extension = getExtension(file.name);
  if (['zip','7z','rar','gz'].includes(extension)) throw new Error('Les archives ne sont pas prises en charge dans ce lot.');
  const headerLimit=extension==='smd'?MD_SMD_HEADER+0x4000:['md','gen','bin'].includes(extension)?0x110:64;
  const bytes = new Uint8Array(await file.slice(0,headerLimit).arrayBuffer());
  if (!bytes.length || bytes.length > headerLimit) throw new Error('En-tête de fichier illisible.');
  const identified = detectHeader(bytes);
  const candidates = identified ? [identified] : SYSTEMS.filter(s=>s.extensions.includes(extension)).map(s=>s.id);
  if (!candidates.length) throw new Error('Format non identifié. Aucun moteur ne sera lancé.');
  // A contradictory known header is rejected rather than relying on an extension.
  const extensionCandidates = SYSTEMS.filter(s=>s.extensions.includes(extension)).map(s=>s.id);
  if (identified && extensionCandidates.length && !extensionCandidates.includes(identified)) {
    throw new Error('L’en-tête du fichier ne correspond pas à son extension.');
  }
  return Object.freeze({name:file.name,size:file.size,extension,identified,candidates:Object.freeze(candidates),
    evidence:identified ? 'header' : 'extension-only'});
}
