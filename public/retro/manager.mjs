import { SYSTEMS, findSystem, inspectLocalFile } from './systems.mjs';
const methods = ['start','pause','resume','step','stop','dispose'];
const currentStates = new Set(['running','paused']);
export class RuntimeManager {
  #adapters = new Map(); #file = null; #runtime = null; #busy = false; #listeners = new Set();
  #state = { phase:'idle', systemId:'diagnostic', file:null, error:null };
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
    this.#set({systemId,error:null,phase:'idle'});
  }
  async stageFile(file) {
    this.#available(); this.#busy=true; this.#emit();
    try {
      const metadata = await inspectLocalFile(file);
      this.#file=file;
      this.#set({file:metadata,systemId:metadata.candidates.length===1 ? metadata.candidates[0] : this.#state.systemId,error:null});
      return metadata;
    } catch (error) {
      this.#set({error:error.message}); throw error;
    } finally { this.#busy=false; this.#emit(); }
  }
  clearFile() { this.#available(); this.#file=null; this.#set({file:null,error:null}); }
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
      runtime=await adapter.create({surface,file:id==='diagnostic'?null:this.#file,metadata:id==='diagnostic'?null:this.#state.file,onFault});
      this.#runtime=runtime;
      if (!runtime || methods.some(m=>typeof runtime[m]!=='function')) throw new Error('Contrat de moteur incomplet.');
      await runtime.start();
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
