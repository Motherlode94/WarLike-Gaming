// Local cartridge battery saves. ROM data never enters the storage record.
import {validateRtcState} from './gb-rtc.mjs';
export const MAX_SAVE_BYTES=220*1024;
export const SAVE_PREFIX='warlike.retro.gb.save.v1:';
export async function gbSaveIdentity(bytes,details){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return {romSha256:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''),type:details.type,ramBytes:details.ramBytes,rtc:details.rtc};
}
function encodeRam(ram){
  let binary='';for(let i=0;i<ram.length;i+=16384)binary+=String.fromCharCode(...ram.subarray(i,i+16384));
  return btoa(binary);
}
function timestamp(value){if(!Number.isSafeInteger(value)||value<0)throw Error('Date de sauvegarde invalide.');return value;}
function validateSnapshot(state,identity){
  if(!(state?.ram instanceof Uint8Array)||state.ram.length!==identity.ramBytes||
     (identity.type===6&&state.ram.some(v=>v>15)))throw Error('SRAM de sauvegarde incompatible.');
  const rtc=identity.rtc?validateRtcState(state.rtc):null;
  if(!identity.rtc&&state.rtc!==null)throw Error('Horloge RTC inattendue.');
  return {ram:state.ram,rtc};
}
export function encodeGbSave(identity,state,savedAt){
  const {ram,rtc}=validateSnapshot(state,identity);
  return JSON.stringify({format:'warlike-gb-save',version:1,romSha256:identity.romSha256,type:identity.type,ramBytes:identity.ramBytes,savedAt:timestamp(savedAt),ram:encodeRam(ram),rtc});
}
export function decodeGbSave(text,identity){
  if(typeof text!=='string'||text.length>MAX_SAVE_BYTES)throw Error('Fichier de sauvegarde trop volumineux.');
  let record;try{record=JSON.parse(text);}catch{throw Error('Fichier de sauvegarde JSON invalide.');}
  if(!record||record.format!=='warlike-gb-save'||record.version!==1||record.romSha256!==identity.romSha256||
     record.type!==identity.type||record.ramBytes!==identity.ramBytes)throw Error('Sauvegarde d’une autre ROM ou version incompatible.');
  if(typeof record.ram!=='string'||record.ram.length!==4*Math.ceil(identity.ramBytes/3))throw Error('Taille SRAM de sauvegarde invalide.');
  let binary;try{binary=atob(record.ram);}catch{throw Error('SRAM de sauvegarde illisible.');}
  const ram=Uint8Array.from(binary,c=>c.charCodeAt(0));
  if(encodeRam(ram)!==record.ram)throw Error('Encodage SRAM invalide.');
  return {...validateSnapshot({ram,rtc:record.rtc},identity),savedAt:timestamp(record.savedAt)};
}
// Use an exclusive per-ROM Web Lock for the entire session. Without it, no
// writes are permitted: a second tab must never overwrite active progress.
async function acquire(locks,key){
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
function browserStorage(){try{return globalThis.localStorage??null;}catch{return null;}}
export async function prepareGbSave({bytes,details,backup,onStatus=()=>{},storage=browserStorage(),locks=globalThis.navigator?.locks,wallNow=()=>Date.now()}){
  if(!details.battery){
    if(backup!==null&&backup!==undefined)throw Error('Cette cartouche ne dispose pas de sauvegarde avec pile.');
    onStatus({available:false,message:'Cartouche sans pile : sauvegarde persistante indisponible.'});return null;
  }
  const identity=await gbSaveIdentity(bytes,details),key=SAVE_PREFIX+identity.romSha256;
  const release=storage?await acquire(locks,key):null;
  let writable=Boolean(release),previous=null,restored=null,imported=false,load={};
  const status=message=>onStatus({available:true,writable,message});
  try{
    if(storage){try{previous=storage.getItem(key);}catch{writable=false;}}
    if(backup!==undefined&&backup!==null){restored=decodeGbSave(backup,identity);imported=true;}
    else if(previous!==null)restored=decodeGbSave(previous,identity);
    if(restored)load={restore:{ram:restored.ram,rtc:restored.rtc},elapsed:Math.max(0,timestamp(wallNow())-restored.savedAt)};
    status((imported?'Sauvegarde importée. ':restored?'Sauvegarde locale chargée. ':'Nouvelle partie. ')+(writable?'Sauvegarde automatique active.':'Stockage en lecture seule ou indisponible : export manuel uniquement.'));
  }catch(error){release?.();throw error;}
  return {
    load,
    checkpoint(state){
      const savedAt=timestamp(wallNow()),text=encodeGbSave(identity,state,savedAt);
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
