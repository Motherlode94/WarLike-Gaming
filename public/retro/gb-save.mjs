// Local cartridge battery saves. ROM data never enters the storage record.
import {validateRtcState} from './gb-rtc.mjs';
import {romSha256,encodeBytes,decodeBytes,timestamp,parseSave,openSaveSlot,browserStorage} from './save-store.mjs';
export const MAX_SAVE_BYTES=220*1024;
export const SAVE_PREFIX='warlike.retro.gb.save.v1:';
export async function gbSaveIdentity(bytes,details){
  return {romSha256:await romSha256(bytes),type:details.type,ramBytes:details.ramBytes,rtc:details.rtc};
}
function validateSnapshot(state,identity){
  if(!(state?.ram instanceof Uint8Array)||state.ram.length!==identity.ramBytes||
     (identity.type===6&&state.ram.some(v=>v>15)))throw Error('SRAM de sauvegarde incompatible.');
  const rtc=identity.rtc?validateRtcState(state.rtc):null;
  if(!identity.rtc&&state.rtc!==null)throw Error('Horloge RTC inattendue.');
  return {ram:state.ram,rtc};
}
export function encodeGbSave(identity,state,savedAt){
  const {ram,rtc}=validateSnapshot(state,identity);
  return JSON.stringify({format:'warlike-gb-save',version:1,romSha256:identity.romSha256,type:identity.type,ramBytes:identity.ramBytes,savedAt:timestamp(savedAt),ram:encodeBytes(ram),rtc});
}
export function decodeGbSave(text,identity){
  const record=parseSave(text,MAX_SAVE_BYTES);
  if(!record||record.format!=='warlike-gb-save'||record.version!==1||record.romSha256!==identity.romSha256||
     record.type!==identity.type||record.ramBytes!==identity.ramBytes)throw Error('Sauvegarde d’une autre ROM ou version incompatible.');
  const ram=decodeBytes(record.ram,identity.ramBytes);
  return {...validateSnapshot({ram,rtc:record.rtc},identity),savedAt:timestamp(record.savedAt)};
}
export async function prepareGbSave({bytes,details,backup,onStatus=()=>{},storage=browserStorage(),locks=globalThis.navigator?.locks,wallNow=()=>Date.now()}){
  if(!details.battery){
    if(backup!==null&&backup!==undefined)throw Error('Cette cartouche ne dispose pas de sauvegarde avec pile.');
    onStatus({available:false,message:'Cartouche sans pile : sauvegarde persistante indisponible.'});return null;
  }
  const identity=await gbSaveIdentity(bytes,details);
  const slot=await openSaveSlot({key:SAVE_PREFIX+identity.romSha256,backup,onStatus,storage,locks,wallNow,
    decode:text=>decodeGbSave(text,identity),encode:(state,savedAt)=>encodeGbSave(identity,state,savedAt)});
  const restored=slot.restored;
  // The RTC keeps running while the game is closed: the elapsed wall-clock time is replayed.
  const load=restored?{restore:{ram:restored.ram,rtc:restored.rtc},elapsed:Math.max(0,timestamp(wallNow())-restored.savedAt)}:{};
  return {load,checkpoint:slot.checkpoint,dispose:slot.dispose};
}
