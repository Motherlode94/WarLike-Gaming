import {MAX_SAVE_BYTES} from './gb-save.mjs';
import { SYSTEMS, findSystem, inspectLocalFile } from './systems.mjs';
const methods = ['start','pause','resume','step','stop','dispose'];
const currentStates = new Set(['running','paused']);
export class RuntimeManager {
  #adapters = new Map(); #file = null; #backup = null; #runtime = null; #busy = false; #listeners = new Set();
  #state = { phase:'idle', systemId:'diagnostic', file:null, error:null, backup:false, save:null };
  register(adapter) {
    if (!adapter || !findSystem(adapter.systemId) || typeof adapter.create !== 'function') throw new TypeError('Adaptateur invalide.');
    if (this.#adapters.has(adapter.systemId)) throw new Error('Adaptateur déjà enregistré.');
    this.#adapters.set(adapter.systemId, adapter);
    this.#emit();
  }
  get snapshot() {
    return Object.freeze({...this.#state,busy:this.#busy,
      systems:Object.freeze(SYSTEMS.map(s=>Object.freeze({...s,installed:this.#adapters.has(s.id)})))});
  }
  subscribe(listener) { this.#listeners.add(listener); listener(this.snapshot); return ()=>this.#listeners.delete(listener); }
  #emit() { for (const listener of this.#listeners) { try { listener(this.snapshot); } catch { /* observers are isolated */ } } }
  #set(next) { this.#state = {...this.#state,...next}; this.#emit(); }
  #available() { if (this.#busy || currentStates.has(this.#state.phase)) throw new Error('Arrête la session avant de changer de système ou de fichier.'); }
  selectSystem(systemId) {
    this.#available();
    if (!findSystem(systemId)) throw new Error('Système inconnu.');
    this.#backup=null;this.#set({systemId,error:null,phase:'idle',backup:false,save:null});
  }
  async stageFile(file) {
    this.#available(); this.#busy=true; this.#emit();
    try {
      const metadata = await inspectLocalFile(file);
      this.#file=file;this.#backup=null;
      this.#set({file:metadata,backup:false,save:null,systemId:metadata.candidates.length===1 ? metadata.candidates[0] : this.#state.systemId,error:null});
      return metadata;
    } catch (error) {
      this.#set({error:error.message}); throw error;
    } finally { this.#busy=false; this.#emit(); }
  }
  clearFile() { this.#available(); this.#file=null; this.#backup=null; this.#set({file:null,error:null,backup:false,save:null}); }
  async stageBackup(file){
    this.#available();
    if(this.#state.systemId!=='gb'||!this.#state.file?.candidates.includes('gb'))throw Error('Choisis d’abord une ROM Game Boy.');
    if(!file||file.size<1||file.size>MAX_SAVE_BYTES)throw Error('Fichier de sauvegarde invalide (220 Kio maximum).');
    this.#busy=true;this.#emit();
    try{this.#backup=await file.text();this.#set({backup:true,error:null});}
    finally{this.#busy=false;this.#emit();}
  }
  clearBackup(){this.#available();this.#backup=null;this.#set({backup:false,error:null});}
  async saveNow(){
    if(!this.#runtime?.saveNow)throw Error('Sauvegarde indisponible pour cette cartouche.');
    let result;await this.#operate(['running','paused'],this.#state.phase,async()=>{result=await this.#runtime.saveNow();},false);
    return result;
  }
  async #operate(allowed, next, action, cleanup = false) {
    if (this.#busy || !allowed.includes(this.#state.phase)) throw new Error('Action indisponible dans cet état.');
    this.#busy=true; this.#set({error:null});
    try { await action(); this.#set({phase:next}); }
    catch (error) {
      if (cleanup && this.#runtime) {
        try { await this.#runtime.dispose(); } catch { /* preserve original failure */ }
        this.#runtime=null;
      }
      this.#set({phase:cleanup ? 'error' : this.#state.phase,error:String(error.message || error)});
      throw error;
    } finally { this.#busy=false; this.#emit(); }
  }
  async start(surface) {
    const id=this.#state.systemId, adapter=this.#adapters.get(id);
    if (!adapter) throw new Error('Moteur non installé. Aucun jeu ne peut être exécuté.');
    if (id!=='diagnostic' && (!this.#file || !this.#state.file?.candidates.includes(id))) throw new Error('Sélectionne un fichier associé à ce système.');
    return this.#operate(['idle','error'],'running',async ()=>{
      let runtime;
      const onFault=error=>{
        if(this.#runtime!==runtime||this.#busy||!currentStates.has(this.#state.phase))return;
        this.#operate(['running','paused'],'error',()=>{throw error;},true).catch(()=>{});
      };
      this.#set({save:null});
      runtime=await adapter.create({surface,backup:this.#backup,onSaveStatus:save=>this.#set({save}),file:id==='diagnostic'?null:this.#file,metadata:id==='diagnostic'?null:this.#state.file,onFault});
      this.#runtime=runtime;
      if (!runtime || methods.some(m=>typeof runtime[m]!=='function')) throw new Error('Contrat de moteur incomplet.');
      await runtime.start();this.#backup=null;this.#set({backup:false});
    },true);
  }
  pause() { return this.#operate(['running'],'paused',()=>this.#runtime.pause(),true); }
  resume() { return this.#operate(['paused'],'running',()=>this.#runtime.resume(),true); }
  step() { return this.#operate(['paused'],'paused',()=>this.#runtime.step(),true); }
  stop() {
    return this.#operate(['running','paused','error'],'idle',async ()=>{
      const runtime=this.#runtime;
      if (!runtime) return;
      try { await runtime.stop(); } finally { try { await runtime.dispose(); } finally { this.#runtime=null; } }
    },true);
  }
}
