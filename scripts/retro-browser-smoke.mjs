// Optional local smoke test; requires Playwright and installed Chromium.
// Serves only the built public directory with the actual deployment CSP.
// All cartridge bytes are synthetic local test programs.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {snesFixture,snesToneFixture} from '../tests/fixtures/snes-rom.mjs';
import {gbSaveFixture} from '../tests/fixtures/gb-save-rom.mjs';
import {mdFixture,mdSramFixture,mdPadFixture,toSmd} from '../tests/fixtures/md-rom.mjs';
const require=createRequire(import.meta.url);
let chromium;
try{({chromium}=require('playwright'));}catch{throw Error('Playwright manquant : voir README (certification navigateur facultative).');}
const root=resolve('dist');
const headerText=await readFile(resolve(root,'_headers'),'utf8'),headers={};
for(const line of headerText.split('\n')){const m=line.match(/^\s+([^:]+):\s*(.*)$/);if(m)headers[m[1]]=m[2];}
assert.ok(headers['Content-Security-Policy']);
const mime={'.html':'text/html;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
const server=createServer(async(req,res)=>{
  try{
    let file=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname));
    if(file!==root&&!file.startsWith(root+sep))throw Error('Invalid path');
    if((await stat(file)).isDirectory())file=resolve(file,'index.html');
    const bytes=await readFile(file);res.writeHead(200,{...headers,'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404,headers);res.end('Not found');}
});
const nes=()=>{const b=new Uint8Array(16+16384+8192);b.set([0x4e,0x45,0x53,0x1a,1,1]);b.set([0x78,0xd8,0x4c,0x02,0x80],16);b.set([0,0x80,0,0x80,0,0x80],16+0x3ffa);return Buffer.from(b);};
const gb=flag=>{const b=new Uint8Array(32768);b.set([0xc3,0x50,1],0x100);b[0x143]=flag;b.set([0xf3,0x18,0xfe],0x150);let sum=0;for(let i=0x134;i<=0x14c;i++)sum=(sum-b[i]-1)&255;b[0x14d]=sum;return Buffer.from(b);};
let browser;
try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const base='http://127.0.0.1:'+server.address().port;
  const path=process.env.CHROMIUM_PATH;
  browser=await chromium.launch({...(path?{executablePath:path}:{}),headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage();
  const errors=[],external=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('request',req=>{if(!req.url().startsWith(base+'/'))external.push(req.url());});
  await page.addInitScript(()=>{window.retroCsp=[];document.addEventListener('securitypolicyviolation',e=>window.retroCsp.push(e.violatedDirective));});
  await page.goto(base+'/retro/');
  const screen=page.locator('#screen'),phase=page.locator('#phase');
  const currentFrame=async()=>Number(await screen.getAttribute('data-frame'));
  async function checkSession(name,bytes,system,width,height,audio=true){
    await page.locator('#file').setInputFiles({name,buffer:bytes,mimeType:'application/octet-stream'});
    await page.waitForFunction(([name,id])=>document.querySelector('#file-info').textContent.includes(name)&&document.querySelector('#system-'+id).getAttribute('aria-pressed')==='true',[name,system]);
    assert.equal(await page.locator('#start').isEnabled(),true);
    await page.locator('#start').click();await page.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);
    assert.deepEqual(await screen.evaluate(c=>[c.width,c.height]),[width,height]);
    if(audio){await page.locator('#audio-toggle').click();assert.equal(await page.locator('#audio-toggle').getAttribute('aria-pressed'),'true');}
    else assert.equal(await page.locator('#audio-controls').isVisible(),false);
    if((system==='snes'&&['fixture.sfc','copier.smc'].includes(name))||system==='megadrive'){
      await screen.focus();await page.keyboard.down('KeyZ');
      await page.waitForFunction(()=>{const c=document.querySelector('#screen');return c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data[1]>200;});
      await page.keyboard.up('KeyZ');
    }
    await page.locator('#pause').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='En pause');
    const frame=await currentFrame();await page.waitForTimeout(100);assert.equal(await currentFrame(),frame);
    await page.locator('#step').click();await page.waitForFunction(n=>Number(document.querySelector('#screen').dataset.frame)===n+1,frame);
    await page.locator('#resume').click();await page.waitForFunction(n=>Number(document.querySelector('#screen').dataset.frame)>n+1,frame);
    await page.locator('#stop').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');assert.equal(await currentFrame(),0);
    if(audio){await page.locator('#audio-toggle').click();assert.equal(await page.locator('#audio-toggle').getAttribute('aria-pressed'),'false');}
    await page.locator('#clear').click();
    assert.equal(await phase.textContent(),'Prêt');console.log('PASS '+name+' : démarrage, pause, pas, reprise, arrêt'+(audio?' et contrôle audio.':' et entrée clavier.'));
  }
  await checkSession('fixture.nes',nes(),'nes',256,240);
  await checkSession('fixture.gb',gb(0),'gb',160,144);
  await checkSession('fixture.gbc',gb(0x80),'gb',160,144);
  await checkSession('fixture.sfc',Buffer.from(snesFixture()),'snes',512,480,true);
  // RETRO.03c: a copier dump (512-byte header) of the same original ROM.
  await checkSession('copier.smc',Buffer.concat([Buffer.alloc(512),Buffer.from(snesFixture())]),'snes',512,480,true);
  await checkSession('tone.sfc',Buffer.from(snesToneFixture()),'snes',512,480,true);
  await checkSession('ntsc.bin',Buffer.from(mdFixture({region:'U'})),'megadrive',640,480,true);
  await checkSession('pal.md',Buffer.from(mdFixture({region:'E'})),'megadrive',640,480,true);
  await checkSession('interleaved.smd',Buffer.from(toSmd(mdFixture())),'megadrive',640,480,true);
  // Actual browser storage and worker restart, not a mock of the save layer.
  const battery=Buffer.from(gbSaveFixture()),romFile={name:'battery.gbc',buffer:battery,mimeType:'application/octet-stream'};
  const stageBattery=async p=>{
    await p.locator('#file').setInputFiles(romFile);await p.waitForFunction(()=>document.querySelector('#file-info').textContent.includes('battery.gbc'));
  };
  const startBattery=async p=>{
    await stageBattery(p);await p.locator('#start').click();await p.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);
  };
  const record=()=>page.evaluate(()=>{
    const key=Object.keys(localStorage).find(k=>k.startsWith('warlike.retro.gb.save.v1:'));
    return key?localStorage.getItem(key):null;
  });
  await startBattery(page);await screen.focus();await page.keyboard.down('KeyX');
  await page.waitForFunction(()=>{
    const key=Object.keys(localStorage).find(k=>k.startsWith('warlike.retro.gb.save.v1:'));
    return key&&atob(JSON.parse(localStorage.getItem(key)).ram).charCodeAt(0)===0x5a;
  });
  await page.keyboard.up('KeyX');await page.locator('#pause').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='En pause');
  const first=await record();assert.equal(atob(JSON.parse(first).ram).charCodeAt(1),0);
  const tab=await page.context().newPage();
  tab.on('pageerror',error=>errors.push(String(error)));tab.on('request',req=>{if(!req.url().startsWith(base+'/'))external.push(req.url());});
  await tab.goto(base+'/retro/');await startBattery(tab);
  assert.match(await tab.locator('#save-status').textContent(),/lecture seule/);
  assert.equal(await tab.locator('#save-now').isEnabled(),false);assert.equal(await tab.locator('#save-export').isEnabled(),true);
  await tab.locator('#stop').click();await tab.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');assert.equal(await record(),first);
  await tab.close();
  // Reload after an automatic checkpoint. Same ROM must restore SRAM before CPU boot.
  await page.reload();await startBattery(page);await page.locator('#save-now').click();
  await page.waitForFunction(()=>!document.querySelector('#save-now').disabled);
  assert.equal(atob(JSON.parse(await record()).ram).charCodeAt(1),0x5a);
  const downloadPromise=page.waitForEvent('download');await page.locator('#save-export').click();
  const download=await downloadPromise,exported=await readFile(await download.path(),'utf8');
  assert.match(download.suggestedFilename(),/^warlike-gb-[0-9a-f]{12}\.wlgb\.json$/);
  const exportedRecord=JSON.parse(exported);assert.equal(atob(exportedRecord.ram).charCodeAt(0),0x5a);
  await page.locator('#stop').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');
  const importedRam=Buffer.from(exportedRecord.ram,'base64');importedRam[0]=0x35;exportedRecord.ram=importedRam.toString('base64');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#save-import').setInputFiles({name:'backup.wlgb.json',buffer:Buffer.from(JSON.stringify(exportedRecord)),mimeType:'application/json'});
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('prochain démarrage'));
  await page.locator('#start').click();await page.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);
  await page.locator('#stop').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');
  const imported=JSON.parse(await record());assert.equal(atob(imported.ram).charCodeAt(0),0x35);assert.equal(atob(imported.ram).charCodeAt(1),0x35);
  console.log('PASS SRAM/RTC : sauvegarde automatique, verrou multi-onglet, restauration après rechargement, export et import réels.');
  // RETRO.04b — Mega Drive: SRAM saved and restored after a reload, export/import, PAL/NTSC, 3/6-button pads, Gamepad API.
  const centre=p=>p.evaluate(()=>{const c=document.querySelector('#screen');return Array.from(c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data);});
  const waitColour=(p,channel)=>p.waitForFunction(ch=>{const c=document.querySelector('#screen');const d=c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;return d[ch]>200&&[0,1,2].filter(i=>i!==ch).every(i=>d[i]<60);},channel);
  const startMd=async(p,name,bytes)=>{
    await p.locator('#file').setInputFiles({name,buffer:Buffer.from(bytes),mimeType:'application/octet-stream'});
    await p.waitForFunction(n=>document.querySelector('#file-info').textContent.includes(n),name);
    await p.locator('#start').click();await p.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);
  };
  const stopMd=async p=>{await p.locator('#stop').click();await p.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');await p.locator('#clear').click();};
  const mdRecord=()=>page.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('warlike.retro.md.save.v1:'));return k?JSON.parse(localStorage.getItem(k)):null;});
  await startMd(page,'sram.md',mdSramFixture());await waitColour(page,0);
  assert.match(await page.locator('#md-info').textContent(),/SRAM 16 Kio/);assert.equal(await page.locator('#save-controls').isVisible(),true);
  await page.waitForFunction(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('warlike.retro.md.save.v1:'));return k&&atob(JSON.parse(localStorage.getItem(k)).sram).charCodeAt(1)===0x5a;},null,{timeout:20000});
  await stopMd(page);
  await page.reload();await startMd(page,'sram.md',mdSramFixture());await waitColour(page,2);
  assert.match(await page.locator('#save-status').textContent(),/Sauvegarde locale chargée/);
  const mdDownload=page.waitForEvent('download');await page.locator('#save-export').click();
  const mdFile=await mdDownload;assert.match(mdFile.suggestedFilename(),/^warlike-md-[0-9a-f]{12}\.wlmd\.json$/);
  const mdExport=JSON.parse(await readFile(await mdFile.path(),'utf8'));assert.equal(mdExport.format,'warlike-md-save');
  await page.locator('#stop').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');
  const blank=Buffer.from(mdExport.sram,'base64');blank.fill(0xff);mdExport.sram=blank.toString('base64');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#save-import').setInputFiles({name:'blank.wlmd.json',buffer:Buffer.from(JSON.stringify(mdExport)),mimeType:'application/json'});
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('prochain démarrage'));
  await page.locator('#start').click();await page.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);await waitColour(page,0);
  // The lab rewrites its marker on every boot; its boot counter restarted from the imported blank SRAM (0xFF + 1).
  await stopMd(page);const afterImport=atob((await mdRecord()).sram);assert.equal(afterImport.charCodeAt(1),0x5a);assert.equal(afterImport.charCodeAt(3),0x00,'the imported save replaced the local one');
  console.log('PASS Mega Drive SRAM : sauvegarde automatique, restauration après rechargement, export et import réels.');
  await startMd(page,'Region lab (Europe).md',mdFixture({region:'JUE'}));
  assert.match(await page.locator('#md-info').textContent(),/Europe \(PAL\) · PAL 50 Hz \(d’après le nom du fichier\)/);
  await page.locator('#stop').click();await page.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');
  await page.locator('#md-region').selectOption('jp');await page.locator('#start').click();await page.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);
  assert.match(await page.locator('#md-info').textContent(),/Japon \(NTSC\) · NTSC 60 Hz \(choisie\)/);
  await stopMd(page);await page.locator('#md-region').selectOption('auto');
  console.log('PASS Mega Drive PAL/NTSC : détection par en-tête et nom de fichier, choix manuel.');
  const padPage=await page.context().newPage();
  padPage.on('pageerror',error=>errors.push(String(error)));padPage.on('request',req=>{if(!req.url().startsWith(base+'/'))external.push(req.url());});
  await padPage.addInitScript(()=>{
    window.retroCsp=[];document.addEventListener('securitypolicyviolation',e=>window.retroCsp.push(e.violatedDirective));
    // A simulated standard controller: the page reads it through the real Gamepad API entry point.
    window.fakePad={id:'WarLike test pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(Navigator.prototype,'getGamepads',{configurable:true,value:()=>[window.fakePad]});
  });
  await padPage.goto(base+'/retro/');
  await startMd(padPage,'pad.md',mdPadFixture());await waitColour(padPage,1);
  await padPage.evaluate(()=>{window.fakePad.buttons[4].pressed=true;});await waitColour(padPage,2);
  await padPage.evaluate(()=>{window.fakePad.buttons[4].pressed=false;});await waitColour(padPage,1);
  await padPage.locator('#stop').click();await padPage.waitForFunction(()=>document.querySelector('#phase').textContent==='Prêt');
  await padPage.locator('#md-pad1').selectOption('three');await padPage.locator('#start').click();
  await padPage.waitForFunction(()=>Number(document.querySelector('#screen').dataset.frame)>=3);await waitColour(padPage,0);
  assert.match(await padPage.locator('#md-info').textContent(),/manettes 3 \/ 6 boutons/);
  await stopMd(padPage);assert.deepEqual(await padPage.evaluate(()=>window.retroCsp),[],'CSP manette');await padPage.close();
  console.log('PASS Mega Drive manettes : protocole 6 boutons, bouton X par l’API Gamepad, mode 3 boutons.');
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Débordement mobile');
  assert.deepEqual(await page.evaluate(()=>window.retroCsp),[],'CSP');assert.deepEqual(errors,[],'Erreurs JavaScript');assert.deepEqual(external,[],'Réseau externe');
  console.log('PASS Chromium : NES, GB, GBC, SNES (dont en-tête copieur) et Mega Drive (PAL/NTSC, .smd, SRAM, manettes), mobile, CSP et réseau local.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
