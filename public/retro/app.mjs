import {RuntimeManager} from './manager.mjs';
import {createDiagnosticAdapter} from './diagnostic.mjs';
import {createNesAdapter} from './nes-adapter.mjs';
const $=id=>document.getElementById(id);
const manager=new RuntimeManager();
manager.register(createDiagnosticAdapter());
if(typeof Worker==='function')manager.register(createNesAdapter());
const controls=['start','pause','resume','step','stop','clear'];
const render=state=>{
  const active=['running','paused'].includes(state.phase);
  const selected=state.systems.find(s=>s.id===state.systemId);
  for(const s of state.systems){
    let button=document.getElementById('system-'+s.id);
    if(!button){
      const li=document.createElement('li');button=document.createElement('button');button.type='button';button.id='system-'+s.id;
      const label=document.createElement('strong');label.textContent=s.label;button.append(label,document.createElement('span'));
      button.addEventListener('click',()=>run(()=>manager.selectSystem(s.id)));li.append(button);$('system-list').append(li);
    }
    button.lastElementChild.textContent=s.installed?(s.id==='diagnostic'?'Diagnostic installé':'Moteur installé · NROM'):s.family+' · Moteur non installé';
    button.setAttribute('aria-pressed',String(s.id===state.systemId));button.disabled=state.busy||active;
  }
  $('selected-title').textContent=selected.label;
  $('selected-detail').textContent=selected.id==='diagnostic'?'Test du gestionnaire, pas un émulateur.':selected.installed?'JSNES 2.0.0 · NROM NTSC · vidéo et clavier, sans audio.':'Aucun moteur installé pour ce système.';
  $('phase').textContent=state.busy?'Opération en cours':({idle:'Prêt',running:'En cours',paused:'En pause',error:'Erreur'})[state.phase];
  $('start').disabled=state.busy||active||!selected.installed||(selected.id!=='diagnostic'&&!state.file?.candidates.includes(selected.id));
  $('pause').disabled=state.busy||state.phase!=='running';
  $('resume').disabled=state.busy||state.phase!=='paused';
  $('step').disabled=state.busy||state.phase!=='paused';
  $('stop').disabled=state.busy||(!active&&state.phase!=='error');
  $('clear').disabled=state.busy||active||!state.file;
  $('file').disabled=state.busy||active;
  $('nes-controls').hidden=selected.id!=='nes'||!selected.installed;
  $('screen').setAttribute('aria-label',selected.id==='diagnostic'?'Écran du diagnostic':'Écran '+selected.label);
  $('screen').classList.toggle('nes-screen',selected.id==='nes'&&active);
  $('file-info').textContent=state.file ? state.file.name+' · '+Math.ceil(state.file.size/1024)+' Kio · '+(state.file.evidence==='header'?'En-tête reconnu':'Extension seulement, format non certifié') : 'Aucun fichier sélectionné.';
  if(state.error)showError(state.error);
};
function showError(message){$('error').textContent=message;$('error').hidden=!message;}
const run=async fn=>{showError('');try{await fn();}catch(e){showError(e.message||'Opération impossible.');}};
manager.subscribe(render);
const actions={start:()=>manager.start($('screen')),pause:()=>manager.pause(),resume:()=>manager.resume(),step:()=>manager.step(),stop:()=>manager.stop(),clear:()=>{manager.clearFile();$('file').value='';}};
for(const name of controls)$(name).addEventListener('click',()=>run(actions[name]));
$('file').addEventListener('change',()=>run(async()=>{
  const file=$('file').files[0];
  if(!file)return;
  try{await manager.stageFile(file);}
  catch(e){$('file').value='';throw e;}
}));
window.addEventListener('pagehide',()=>{if(['running','paused','error'].includes(manager.snapshot.phase)&&!manager.snapshot.busy)manager.stop().catch(()=>{});});
