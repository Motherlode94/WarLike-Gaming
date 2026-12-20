// Local cartridge save slots shared by every system: one record per ROM (SHA-256 key), written only
// while this tab holds the ROM's exclusive Web Lock. ROM data never enters the storage record.
export async function romSha256(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export function encodeBytes(bytes){
  let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}
// Strict base64: the text must be exactly what encodeBytes would produce for the expected length.
export function decodeBytes(text,length,label='SRAM'){
  if(typeof text!=='string'||text.length!==4*Math.ceil(length/3))throw Error('Taille '+label+' de sauvegarde invalide.');
  let binary;try{binary=atob(text);}catch{throw Error(label+' de sauvegarde illisible.');}
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  if(bytes.length!==length||encodeBytes(bytes)!==text)throw Error('Encodage '+label+' invalide.');
  return bytes;
}
export function timestamp(value){if(!Number.isSafeInteger(value)||value<0)throw Error('Date de sauvegarde invalide.');return value;}
export function parseSave(text,maxBytes){
  if(typeof text!=='string'||text.length>maxBytes)throw Error('Fichier de sauvegarde trop volumineux.');
  try{return JSON.parse(text);}catch{throw Error('Fichier de sauvegarde JSON invalide.');}
}
// Use an exclusive per-ROM Web Lock for the entire session. Without it, no
// writes are permitted: a second tab must never overwrite active progress.
export async function acquire(locks,key){
  if(!locks?.request)return null;
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  let settle;
  const ready=new Promise(resolve=>{settle=resolve;});
  try{Promise.resolve(locks.request(key,{ifAvailable:true},async lock=>{
    settle(lock?release:null);if(lock)await held;
  })).catch(()=>settle(null));}catch{settle(null);}
  return ready;
}
export function browserStorage(){try{return globalThis.localStorage??null;}catch{return null;}}
// One save slot: restore (imported backup first, else the local record), then periodic and manual
// checkpoints that refuse to overwrite a record changed elsewhere.
export async function openSaveSlot({key,backup,decode,encode,onStatus=()=>{},storage=browserStorage(),locks=globalThis.navigator?.locks,wallNow=()=>Date.now()}){
  const release=storage?await acquire(locks,key):null;
  let writable=Boolean(release),previous=null,restored=null,imported=false;
  const status=message=>onStatus({available:true,writable,message});
  try{
    if(storage){try{previous=storage.getItem(key);}catch{writable=false;}}
    if(backup!==undefined&&backup!==null){restored=decode(backup);imported=true;}
    else if(previous!==null)restored=decode(previous);
    status((imported?'Sauvegarde importée. ':restored?'Sauvegarde locale chargée. ':'Nouvelle partie. ')+(writable?'Sauvegarde automatique active.':'Stockage en lecture seule ou indisponible : export manuel uniquement.'));
  }catch(error){release?.();throw error;}
  return {
    restored,
    checkpoint(state){
      const savedAt=timestamp(wallNow()),text=encode(state,savedAt);
      if(writable){
        try{
          if(storage.getItem(key)!==previous)throw Error('La sauvegarde locale a changé.');
          storage.setItem(key,text);previous=text;
          status('Sauvegarde locale enregistrée · '+new Date(savedAt).toLocaleTimeString());
        }catch{writable=false;status('Écriture locale impossible ou conflit : exporte ta sauvegarde.');}
      }
      return text;
    },
    dispose(){release?.();}
  };
}
