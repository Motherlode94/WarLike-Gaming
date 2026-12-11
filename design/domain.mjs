// Only internal design data. Never copy this module into the public build.
export const statuses=['concept','a-confirmer','preproduction','production','prototype','validation','archive'];
export const fields=[
 ['title','Titre',160],['genre','Genre',160],['perspective','Perspective / dimension',120],['universe','Univers',300],
 ['synopsis','Synopsis et direction artistique',8000],['gameplay','Gameplay principal et secondaire',16000],['loop','Boucle de gameplay',8000],
 ['modes','Modes de jeu',4000],['characters','Personnages / factions / créatures',10000],['worlds','Mondes / biomes / niveaux',8000],
 ['progression','Progression / compétences / économie',8000],['assets','Assets 2D / 2.5D / 3D',10000],['animations','Animations',8000],
 ['scripts','Scripts et systèmes',10000],['dependencies','Besoins WarLike Engine',8000],['roadmap','Roadmap et critères de validation',12000],
 ['controls','Commandes et touches (clavier, souris, manette)',10000],['camera','Caméra et perspectives',6000],['behaviors','Comportements attendus et règles de simulation',16000],['scriptContracts','Contrats des scripts (responsabilité, entrées, sorties, événements)',16000],['uiHud','Interface / HUD et feedback',8000],['audio','Audio et musique',6000],['acceptance','Scénarios de test et résultats attendus',12000],['saveRules','Sauvegarde et persistance',6000],
 ['references','Références de gameplay',4000],['engineProject','Lien ou identifiant du projet Engine',2000],['notes','Notes et décisions',8000]
];
export function validateGame(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Fiche invalide.');
 if(!statuses.includes(input.status))throw Error('Statut invalide.');
 const data={status:input.status};
 for(const [key,label,max] of fields){const value=input[key]??'';if(typeof value!=='string'||value.length>max)throw Error(label+' : texte invalide ou trop long.');data[key]=value.trim();}
 if(!data.title)throw Error('Le titre est obligatoire.');
 return data;
}
export function validRevision(value){return Number.isSafeInteger(value)&&value>=1;}
// Actual design records are inserted by an authenticated administrator, never built into a public repo.
export function validateImport(input){
 const list=Array.isArray(input)?input:input?.games;
 if(!Array.isArray(list)||list.length<1||list.length>100)throw Error('Import : 1 à 100 fiches requises.');
 return list.map(validateGame);
}

export const sections=[['Identité',['title','genre','perspective','universe','synopsis','engineProject','references']],['Gameplay',['gameplay','loop','modes','progression','characters','worlds']],['Commandes & caméra',['controls','camera','uiHud']],['Comportements',['behaviors','saveRules']],['Scripts & moteur',['scripts','scriptContracts','dependencies']],['Assets & audio',['assets','animations','audio']],['Production & validation',['roadmap','acceptance','notes']]];
// Initial records arrive from deployment-only configuration, never the public build.
export function readInitialCatalog(env){const records=[];const ids=new Set();for(let i=1;i<=12;i++){const raw=env['DESIGN_SEED_'+i];if(raw==null||raw==='')continue;const row=JSON.parse(raw);if(!row||typeof row.id!=='string'||!/^starter-[a-z0-9-]{1,80}$/.test(row.id)||ids.has(row.id))throw Error('Initial catalog ID invalid');ids.add(row.id);records.push({id:row.id,data:validateGame(row)});}return records;}

// One-time rename of the initial racing record; preserve all authored fields.
export function renameRacingStarter(record){return record?.id==='starter-velocity-circuit'&&record.data?.title==='Velocity Circuit'?{...record,data:{...record.data,title:'Overtake'}}:record;}
