// Only internal design data. Never copy this module into the public build.
export const statuses=['concept','a-confirmer','preproduction','production','prototype','validation','archive'];
export const fields=[
 ['title','Titre',160],['genre','Genre',160],['perspective','Perspective / dimension',120],['universe','Univers',300],
 ['synopsis','Synopsis et direction artistique',8000],['gameplay','Gameplay principal et secondaire',16000],['loop','Boucle de gameplay',8000],
 ['modes','Modes de jeu',4000],['characters','Personnages / factions / créatures',10000],['worlds','Mondes / biomes / niveaux',8000],
 ['progression','Progression / compétences / économie',8000],['assets','Assets 2D / 2.5D / 3D',10000],['animations','Animations',8000],
 ['scripts','Scripts et systèmes',10000],['dependencies','Besoins WarLike Engine',8000],['roadmap','Roadmap et critères de validation',12000],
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
export const initialGames=[
 {id:'iron-defiance',title:'Iron Defiance',status:'prototype',genre:'RTS tactique',perspective:'3D',universe:'Guerre moderne',synopsis:'Projet de stratégie tactique et de contrôle direct.',gameplay:'Commandement d’unités, factions, escouades, qualifications des équipages, transport, récupération et logistique.',notes:'Prototype identifié dans les échanges. Les fonctionnalités décrites sont des objectifs de conception, pas une certification du jeu.'},
 {id:'the-eight-fragments',title:'The Eight Fragments',status:'concept',genre:'Action-RPG / invocation',universe:'Fantastique spirituel',gameplay:'Invocation, compagnons évolutifs, pouvoirs surnaturels.',notes:'Concept retenu pour exploration. Créer une identité originale ; personnages et lore à définir.'},
 {id:'rise-of-empires',title:'Rise of Empires',status:'concept',genre:'Action-stratégie / RPG',universe:'Antiquité',gameplay:'Général, légions, formations, recrutement, conquêtes et campagnes.',references:'Blood of Rome : principe de commandement collectif, sans copie.',notes:'Concept retenu ; civilisations, époque exacte et règles à valider.'},
 {id:'the-unseen',title:'The Unseen',status:'a-confirmer',genre:'Survival Horror',universe:'Paranormal',notes:'Univers évoqué. Fiche à confirmer ; aucun état de production déduit.'},
 {id:'last-bastion',title:'Last Bastion',status:'a-confirmer',notes:'Titre évoqué. Genre, gameplay et projet Engine à confirmer.'},
 {id:'after-the-fall',title:'After the Fall',status:'a-confirmer',genre:'Survie / exploration',universe:'Post-apocalyptique',notes:'Orientation proposée ; projet Engine à confirmer.'},
 {id:'red',title:'Red',status:'a-confirmer',notes:'Titre évoqué ; univers et gameplay à définir.'},
 {id:'slime-quest',title:'Slime Quest',status:'a-confirmer',genre:'Action-RPG / évolution',universe:'Fantasy / isekai',notes:'Concept évoqué ; ne pas assimiler automatiquement à Slime Adventure du catalogue public.'}
];
export const seedGames=initialGames.map(({id,...g})=>({id,...validateGame(g)}));
