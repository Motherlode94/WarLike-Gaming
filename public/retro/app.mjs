import {RuntimeManager} from './manager.mjs';
import {createDiagnosticAdapter} from './diagnostic.mjs';
import {createNesAudio} from './nes-audio.mjs';
import {createNesAdapter} from './nes-adapter.mjs';
import {createGbAdapter,createGbAudio} from './gb-adapter.mjs';
import {createSnesAdapter,createSnesAudio} from './snes-adapter.mjs';
import {createMdAdapter,createMdAudio} from './md-adapter.mjs';
const $=id=>document.getElementById(id);
const manager=new RuntimeManager();
manager.register(createDiagnosticAdapter());
let audioSink=null,muted=false,audioGeneration=0;
const audioLabels={inactive:'Son prêt au démarrage',ready:'Audio prêt',muted:'Son coupé',blocked:'Audio bloqué par le navigateur',unavailable:'Audio non disponible'};
const setAudioStatus=state=>{$('audio-status').textContent=audioLabels[state==='inactive'&&muted?'muted':state]||audioLabels.unavailable;};
const audioFactory=createSound=>()=>{
  const generation=++audioGeneration;
  audioSink=createSound({muted,onStatus:state=>{if(generation===audioGeneration)setAudioStatus(state);}});
  return audioSink;
};
if(typeof Worker==='function'){
  manager.register(createNesAdapter({audioFactory:audioFactory(createNesAudio)}));
  manager.register(createGbAdapter({audioFactory:audioFactory(createGbAudio)}));
  manager.register(createSnesAdapter({audioFactory:audioFactory(createSnesAudio)}));
  manager.register(createMdAdapter({audioFactory:audioFactory(createMdAudio)}));
}
$('audio-toggle').addEventListener('click',()=>{
  muted=!muted;audioSink?.setMuted(muted);
  $('audio-toggle').textContent=muted?'Activer le son':'Couper le son';
  $('audio-toggle').setAttribute('aria-pressed',String(muted));
  if(!audioSink)setAudioStatus(muted?'muted':'inactive');
});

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
    button.lastElementChild.textContent=s.installed?({diagnostic:'Diagnostic installé',nes:'Moteur installé · 6 mappers',gb:'Moteur installé · MBC3 RTC inclus',snes:'Expérimental · LoROM/HiROM + audio',megadrive:'Moteur installé · PAL/NTSC · SRAM'}[s.id]):s.family+' · Moteur non installé';
    button.setAttribute('aria-pressed',String(s.id===state.systemId));button.disabled=state.busy||active;
  }
  $('selected-title').textContent=selected.label;
  $('selected-detail').textContent=selected.installed?({diagnostic:'Test du gestionnaire, pas un émulateur.',nes:'JSNES 2.0.0 · NTSC · vidéo, audio et clavier.',gb:'GameBoy-Online · GB / Color, mode automatique · vidéo, audio, clavier et RTC MBC3. Sauvegardes locales pour les cartouches avec pile.',snes:'SnesJs · LoROM/HiROM NTSC · vidéo, audio et SRAM volatile · expérimental.',megadrive:'mdcore 0.1.0 · PAL/NTSC automatique ou choisi · SRAM sauvegardée · manettes 3/6 boutons, clavier et manettes physiques.'}[selected.id]):'Aucun moteur installé pour ce système.';
  $('phase').textContent=state.busy?'Opération en cours':({idle:'Prêt',running:'En cours',paused:'En pause',error:'Erreur'})[state.phase];
  $('start').disabled=state.busy||active||!selected.installed||(selected.id!=='diagnostic'&&!state.file?.candidates.includes(selected.id));
  $('pause').disabled=state.busy||state.phase!=='running';
  $('resume').disabled=state.busy||state.phase!=='paused';
  $('step').disabled=state.busy||state.phase!=='paused';
  $('stop').disabled=state.busy||(!active&&state.phase!=='error');
  $('clear').disabled=state.busy||active||!state.file;
  $('file').disabled=state.busy||active;
  const saveSystem=['gb','megadrive'].includes(selected.id);
  $('save-controls').hidden=!saveSystem;
  $('save-title').textContent=selected.id==='megadrive'?'Sauvegardes Mega Drive (SRAM)':'Sauvegardes Game Boy / Color';
  $('save-help').textContent=selected.id==='megadrive'?'Sauvegarde d’abord dans le jeu. WarLike conserve la SRAM de la cartouche sur cet appareil (pas l’état complet de la console). Les cartouches à EEPROM série ne sont pas prises en charge.':'Sauvegarde d’abord dans le jeu. WarLike conserve la mémoire de cartouche et l’horloge RTC sur cet appareil (pas l’état complet de la console).';
  const md=selected.id==='megadrive'&&selected.installed;
  $('md-options').hidden=!md;
  for(const id of ['md-region','md-pad1','md-pad2'])$(id).disabled=state.busy||active;
  if(md)$('md-info').textContent=describeMd(state);
  $('save-now').disabled=state.busy||!active||!state.save?.writable;
  $('save-export').disabled=state.busy||!active||!state.save?.available;
  $('save-import').disabled=state.busy||active||!saveSystem||!state.file?.candidates.includes(selected.id);
  $('save-clear').disabled=state.busy||active||!state.backup;
  $('save-status').textContent=state.backup?'Sauvegarde à importer au prochain démarrage (après vérification de la ROM).':state.save?.message||(selected.id==='megadrive'?'Sauvegarde automatique après démarrage d’une cartouche avec SRAM.':'Sauvegarde automatique après démarrage d’une cartouche avec pile.');
  if(!state.backup)$('save-import').value='';
  $('game-controls').hidden=!['nes','gb','snes','megadrive'].includes(selected.id)||!selected.installed;
  $('game-controls').textContent=selected.id==='megadrive'?'Clavier (manette 1) : flèches · X (A) · Z (B) · C (C) · Q (X) · W (Y) · E (Z) · Entrée (Start) · Maj droite (Mode). Manettes physiques : 1re = port 1, 2e = port 2 ; A B C = gauche, bas, droite · X Y Z = LB, haut, RB · Start · Select (Mode). Clique sur l’écran pour jouer.':selected.id==='snes'?'Clavier : flèches · X (A) · Z (B) · S (X) · A (Y) · Q (L) · E (R) · Entrée (Start) · Maj droite (Select). Clique sur l’écran pour jouer.':'Clavier : flèches · X (A) · Z (B) · Entrée (Start) · Maj droite (Select). Clique sur l’écran pour jouer.';
  $('audio-controls').hidden=!['nes','gb','snes','megadrive'].includes(selected.id)||!selected.installed;
  $('screen').setAttribute('aria-label',selected.id==='diagnostic'?'Écran du diagnostic':'Écran '+selected.label);
  $('screen').classList.toggle('nes-screen',selected.id==='nes'&&active);
  $('screen').classList.toggle('gb-screen',selected.id==='gb'&&active);
  $('screen').classList.toggle('snes-screen',selected.id==='snes'&&active);
  $('screen').classList.toggle('md-screen',selected.id==='megadrive'&&active);
  $('file-info').textContent=state.file ? state.file.name+' · '+Math.ceil(state.file.size/1024)+' Kio · '+(state.file.evidence==='header'?'En-tête reconnu':'Extension seulement, format non certifié') : 'Aucun fichier sélectionné.';
  if(state.error)showError(state.error);
};
const regionSources={header:'d’après l’en-tête','file-name':'d’après le nom du fichier',manual:'choisie',default:'par défaut'};
function describeMd(state){
  const d=state.details;
  if(!d||!['running','paused'].includes(state.phase))return 'Région, vidéo et mémoire de cartouche affichées au démarrage.';
  const parts=[d.regionName+' · '+(d.pal?'PAL 50 Hz':'NTSC 60 Hz')+' ('+regionSources[d.regionSource]+')',
    d.sramBytes?'SRAM '+Math.round(d.sramBytes/1024*10)/10+' Kio':'sans SRAM',
    'manettes '+d.pads.map(p=>p==='six'?'6':'3').join(' / ')+' boutons'];
  if(d.format==='smd')parts.push('vidage .smd converti');
  if(d.mapper==='ssf2')parts.push('mapper SSF2');
  return parts.join(' · ')+(d.warnings.length?' — '+d.warnings.join(' '):'');
}
const mdOptions=()=>({region:$('md-region').value,pads:[$('md-pad1').value,$('md-pad2').value]});
for(const id of ['md-region','md-pad1','md-pad2'])$(id).addEventListener('change',()=>run(()=>manager.setOptions(mdOptions())));
function gamepadStatus(){
  let pads=[];try{pads=Array.from(navigator.getGamepads?.()??[]).filter(p=>p&&p.connected!==false);}catch{/* Gamepad API unavailable */}
  $('gamepad-status').textContent=pads.length?pads.slice(0,2).map((p,i)=>'Port '+(i+1)+' : '+p.id.slice(0,60)+(p.mapping==='standard'?'':' (disposition non standard, boutons approximatifs)')).join(' · '):'Aucune manette physique détectée : branche-la puis appuie sur un bouton.';
}
addEventListener('gamepadconnected',gamepadStatus);addEventListener('gamepaddisconnected',gamepadStatus);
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
$('save-now').addEventListener('click',()=>run(()=>manager.saveNow()));
$('save-export').addEventListener('click',()=>run(async()=>{
  const text=await manager.saveNow(),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const md=manager.snapshot.systemId==='megadrive';
  const link=document.createElement('a');link.href=url;link.download='warlike-'+(md?'md-':'gb-')+JSON.parse(text).romSha256.slice(0,12)+(md?'.wlmd.json':'.wlgb.json');
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}));
$('save-import').addEventListener('change',()=>run(async()=>{
  const file=$('save-import').files[0];if(!file)return;
  if(!window.confirm('Importer cette sauvegarde au prochain démarrage ? Elle remplacera la progression locale de cette ROM si l’écriture est disponible. Exporte d’abord ta sauvegarde actuelle si nécessaire.')){$('save-import').value='';return;}
  try{await manager.stageBackup(file);}catch(e){$('save-import').value='';throw e;}
}));
$('save-clear').addEventListener('click',()=>run(()=>manager.clearBackup()));
window.addEventListener('pagehide',()=>{if(['running','paused','error'].includes(manager.snapshot.phase)&&!manager.snapshot.busy)manager.stop().catch(()=>{});});
