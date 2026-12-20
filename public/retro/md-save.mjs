// Mega Drive cartridge battery RAM saved on this device. The record holds the SRAM as the
// cartridge stores it, keyed by the SHA-256 of the cartridge data (a .smd dump and its raw
// equivalent share one save). The console's own state is not saved.
import {normalizeMd,MD_SRAM_MAX} from './md-format.mjs';
import {romSha256,encodeBytes,decodeBytes,timestamp,parseSave,openSaveSlot,browserStorage} from './save-store.mjs';
export const MAX_MD_SAVE_BYTES=4*Math.ceil(MD_SRAM_MAX/3)+1024;
export const MD_SAVE_PREFIX='warlike.retro.md.save.v1:';
export async function mdSaveIdentity(bytes,details){
  if(!details.sram)throw Error('Cartouche sans SRAM.');
  return {romSha256:await romSha256(normalizeMd(bytes).bytes),start:details.sram.start,sramBytes:details.sram.bytes};
}
function validateState(state,identity){
  if(!(state?.ram instanceof Uint8Array)||state.ram.length!==identity.sramBytes)throw Error('SRAM de sauvegarde incompatible.');
  return {ram:state.ram};
}
export function encodeMdSave(identity,state,savedAt){
  const {ram}=validateState(state,identity);
  return JSON.stringify({format:'warlike-md-save',version:1,romSha256:identity.romSha256,start:identity.start,sramBytes:identity.sramBytes,savedAt:timestamp(savedAt),sram:encodeBytes(ram)});
}
export function decodeMdSave(text,identity){
  const record=parseSave(text,MAX_MD_SAVE_BYTES);
  if(!record||record.format!=='warlike-md-save'||record.version!==1||record.romSha256!==identity.romSha256||
     record.start!==identity.start||record.sramBytes!==identity.sramBytes)throw Error('Sauvegarde d’une autre ROM ou version incompatible.');
  return {ram:decodeBytes(record.sram,identity.sramBytes),savedAt:timestamp(record.savedAt)};
}
export async function prepareMdSave({bytes,details,backup,onStatus=()=>{},storage=browserStorage(),locks=globalThis.navigator?.locks,wallNow=()=>Date.now()}){
  if(!details.sram){
    if(backup!==null&&backup!==undefined)throw Error('Cette cartouche ne déclare pas de SRAM : aucune sauvegarde à importer.');
    onStatus({available:false,message:'Cartouche sans SRAM : sauvegarde persistante indisponible.'});return null;
  }
  const identity=await mdSaveIdentity(bytes,details);
  const slot=await openSaveSlot({key:MD_SAVE_PREFIX+identity.romSha256,backup,onStatus,storage,locks,wallNow,
    decode:text=>decodeMdSave(text,identity),encode:(state,savedAt)=>encodeMdSave(identity,state,savedAt)});
  return {load:slot.restored?{restore:{ram:slot.restored.ram}}:{},checkpoint:slot.checkpoint,dispose:slot.dispose};
}
