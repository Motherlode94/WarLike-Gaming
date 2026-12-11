import {DurableObject} from 'cloudflare:workers';
import {seedGames,validateGame,validRevision} from './domain.mjs';
import {html,css,js} from './ui.mjs';

const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const asset=(body,type)=>new Response(body,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});
const idOk=id=>typeof id==='string'&&/^[a-z0-9-]{1,100}$/.test(id);
async function authorized(request,secret){
 if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(secret))return false;
 const supplied=request.headers.get('Authorization')||'';if(supplied.length>512)return false;
 const encode=new TextEncoder(),digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',encode.encode(s)));
 const [a,b]=await Promise.all([digest(supplied),digest('Basic '+btoa('admin:'+secret))]);let difference=0;for(let i=0;i<a.length;i++)difference|=a[i]^b[i];return difference===0;
}
async function bodyOf(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw Error('JSON requis.');
 const reader=request.body?.getReader();if(!reader)throw Error('Corps requis.');let total=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512*1024){await reader.cancel();throw Error('Fiche trop volumineuse.');}chunks.push(value);}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
const unpack=row=>({...JSON.parse(row.data),id:row.id,revision:row.revision,updatedAt:row.updated_at});
export class DesignCatalog extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;ctx.blockConcurrencyWhile(async()=>{ctx.storage.transactionSync(()=>{this.sql.exec('CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY)');if(!this.sql.exec("SELECT key FROM meta WHERE key='seed-v1'").toArray().length){for(const {id,...g} of seedGames)this.sql.exec('INSERT OR IGNORE INTO games VALUES (?, ?, 1, ?)',id,JSON.stringify(g),new Date().toISOString());this.sql.exec("INSERT INTO meta VALUES ('seed-v1')");}});});}
 list(){return this.sql.exec('SELECT * FROM games ORDER BY updated_at DESC,id').toArray().map(unpack);}
 create(input){const data=validateGame(input),id=crypto.randomUUID(),now=new Date().toISOString();return unpack(this.sql.exec('INSERT INTO games VALUES (?, ?, 1, ?) RETURNING *',id,JSON.stringify(data),now).one());}
 update(id,input){if(!idOk(id)||!validRevision(input?.revision))throw Error('Révision invalide.');const data=validateGame(input);const row=this.sql.exec('UPDATE games SET data=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? RETURNING *',JSON.stringify(data),new Date().toISOString(),id,input.revision).toArray()[0];return row?unpack(row):null;}
 remove(id,revision){if(!idOk(id)||!validRevision(revision))throw Error('Révision invalide.');return this.sql.exec('DELETE FROM games WHERE id=? AND revision=? RETURNING id',id,revision).toArray().length===1;}
}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 // Fail closed on missing credentials. No seed data or static UI before auth.
 if(typeof env.DESIGN_PASSWORD!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(env.DESIGN_PASSWORD))return json({error:'Espace privé non configuré.'},503);
 if(!await authorized(request,env.DESIGN_PASSWORD))return new Response('Authentification requise.',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="WarLike Game Design", charset="UTF-8"'}});
 if(method==='GET'){if(path==='/')return asset(html,'text/html');if(path==='/design.css')return asset(css,'text/css');if(path==='/design.js')return asset(js,'text/javascript');}
 if(method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Origine refusée.'},403);
 if(!env.DESIGN_DB)return json({error:'Stockage non configuré.'},503);
 const store=env.DESIGN_DB.getByName('studio-design-v1');
 if(path==='/api/games'&&method==='GET')return json(await store.list());
 try{
  if(path==='/api/games'&&method==='POST')return json(await store.create(validateGame(await bodyOf(request))),201);
  const match=path.match(/^\/api\/games\/([a-z0-9-]{1,100})$/);
  if(match&&method==='PUT'){const input=await bodyOf(request);if(!validRevision(input?.revision))return json({error:'Révision invalide.'},400);const row=await store.update(match[1],{...validateGame(input),revision:input.revision});return row?json(row):json({error:'Fiche modifiée ou supprimée ailleurs. Recharge avant de réessayer.'},409);}
  if(match&&method==='DELETE'){const input=await bodyOf(request);if(!validRevision(input?.revision))return json({error:'Révision invalide.'},400);return await store.remove(match[1],input.revision)?json({ok:true}):json({error:'Fiche modifiée ou supprimée ailleurs. Recharge avant de réessayer.'},409);}
 }catch(error){return json({error:'Requête refusée : vérifie les champs et la disponibilité du stockage.'},400);}
 return json({error:'Route inconnue.'},404);
}};
