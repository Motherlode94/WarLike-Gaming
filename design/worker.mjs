import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers';
import {validateGame,validRevision,validateImport,readInitialCatalog,renameRacingStarter} from './domain.mjs';
import {html,css,js} from './ui.mjs';

const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const asset=(body,type)=>new Response(body,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});
const idOk=id=>typeof id==='string'&&/^[a-z0-9-]{1,100}$/.test(id);
async function bodyOf(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw Error('JSON requis.');
 const reader=request.body?.getReader();if(!reader)throw Error('Corps requis.');let total=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512*1024){await reader.cancel();throw Error('Fiche trop volumineuse.');}chunks.push(value);}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
const unpack=row=>({...JSON.parse(row.data),id:row.id,revision:row.revision,updatedAt:row.updated_at});
export class DesignCatalog extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;ctx.blockConcurrencyWhile(async()=>{ctx.storage.transactionSync(()=>{this.sql.exec('CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS design_meta (key TEXT PRIMARY KEY)');if(!this.sql.exec("SELECT key FROM design_meta WHERE key='initial-catalog-v2'").toArray().length){const seed=readInitialCatalog(env);if(seed.length){const titles=new Set(this.sql.exec('SELECT data FROM games').toArray().map(row=>JSON.parse(row.data).title.trim().toLowerCase()));for(const {id,data} of seed){const title=data.title.trim().toLowerCase();if(titles.has(title))continue;this.sql.exec('INSERT OR IGNORE INTO games VALUES (?, ?, 1, ?)',id,JSON.stringify(data),new Date().toISOString());titles.add(title);}this.sql.exec("INSERT INTO design_meta VALUES ('initial-catalog-v2')");}}if(!this.sql.exec("SELECT key FROM design_meta WHERE key='racing-title-overtake-v1'").toArray().length&&this.sql.exec("SELECT key FROM design_meta WHERE key='initial-catalog-v2'").toArray().length){const row=this.sql.exec("SELECT * FROM games WHERE id='starter-velocity-circuit'").toArray()[0];if(row){const record={id:row.id,data:JSON.parse(row.data)},next=renameRacingStarter(record);const duplicate=this.sql.exec("SELECT data FROM games WHERE id!=?",row.id).toArray().some(other=>JSON.parse(other.data).title.trim().toLowerCase()==='overtake');if(next!==record&&!duplicate)this.sql.exec('UPDATE games SET data=?,revision=revision+1,updated_at=? WHERE id=?',JSON.stringify(next.data),new Date().toISOString(),row.id);}this.sql.exec("INSERT INTO design_meta VALUES ('racing-title-overtake-v1')");}});});}
 importGames(input){const games=validateImport(input);return this.ctx.storage.transactionSync(()=>{for(const data of games)this.create(data);return {created:games.length};});}
 list(){return this.sql.exec('SELECT * FROM games ORDER BY updated_at DESC,id').toArray().map(unpack);}
 create(input){const data=validateGame(input),id=crypto.randomUUID(),now=new Date().toISOString();return unpack(this.sql.exec('INSERT INTO games VALUES (?, ?, 1, ?) RETURNING *',id,JSON.stringify(data),now).one());}
 update(id,input){if(!idOk(id)||!validRevision(input?.revision))throw Error('Révision invalide.');const data=validateGame(input);const row=this.sql.exec('UPDATE games SET data=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? RETURNING *',JSON.stringify(data),new Date().toISOString(),id,input.revision).toArray()[0];return row?unpack(row):null;}
 remove(id,revision){if(!idOk(id)||!validRevision(revision))throw Error('Révision invalide.');return this.sql.exec('DELETE FROM games WHERE id=? AND revision=? RETURNING id',id,revision).toArray().length===1;}
}
// The ordinary HTTP endpoint never serves private data. Only the named service
// entrypoint is bound to the authenticated WarLike Server gateway.
export default {fetch(){return new Response('Not found',{status:404,headers});}};
export class GameDesignGateway extends WorkerEntrypoint {
 async fetch(request){const env=this.env;
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(url.origin!=='https://warlike-server.pages.dev')return json({error:'Origine du service refusée.'},403);
 if(method==='GET'){if(path==='/')return asset(html,'text/html');if(path==='/design.css')return asset(css,'text/css');if(path==='/design.js')return asset(js,'text/javascript');}
 if(method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Origine refusée.'},403);
 if(!env.DESIGN_DB)return json({error:'Stockage non configuré.'},503);
 const store=env.DESIGN_DB.getByName('studio-design-v1');
 if(path==='/api/games'&&method==='GET')return json(await store.list());
 try{
  if(path==='/api/games/import'&&method==='POST')return json(await store.importGames(await bodyOf(request)),201);
  if(path==='/api/games'&&method==='POST')return json(await store.create(validateGame(await bodyOf(request))),201);
  const match=path.match(/^\/api\/games\/([a-z0-9-]{1,100})$/);
  if(match&&method==='PUT'){const input=await bodyOf(request);if(!validRevision(input?.revision))return json({error:'Révision invalide.'},400);const row=await store.update(match[1],{...validateGame(input),revision:input.revision});return row?json(row):json({error:'Fiche modifiée ou supprimée ailleurs. Recharge avant de réessayer.'},409);}
  if(match&&method==='DELETE'){const input=await bodyOf(request);if(!validRevision(input?.revision))return json({error:'Révision invalide.'},400);return await store.remove(match[1],input.revision)?json({ok:true}):json({error:'Fiche modifiée ou supprimée ailleurs. Recharge avant de réessayer.'},409);}
 }catch(error){return json({error:'Requête refusée : vérifie les champs et la disponibilité du stockage.'},400);}
 return json({error:'Route inconnue.'},404);
}}
