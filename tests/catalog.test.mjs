import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {validateGames,renderCatalog,escapeHtml} from '../scripts/catalog.mjs';
const games=JSON.parse(await readFile('data/games.json','utf8'));
test('six distinct planned projects',()=>{assert.equal(validateGames(games).length,6);assert.deepEqual(games.map(g=>g.id),['slime-adventure','warlike-racing','horror-paranormal','iron-defiance','the-eight-fragments','rise-of-empires']);});
test('reject duplicate IDs and invalid metadata',()=>{assert.throws(()=>validateGames([...games,games[0]]));assert.throws(()=>validateGames([{...games[0],genre:'invalid'}]));});
test('render every project without false availability',()=>{const html=renderCatalog(games);assert.equal((html.match(/class="game-card"/g)||[]).length,6);assert.equal((html.match(/En développement/g)||[]).length,4);assert.equal((html.match(/En conception/g)||[]).length,2);assert.doesNotMatch(html,/Télécharger|Acheter/);});
test('escape untrusted catalog text',()=>{assert.equal(escapeHtml('<script>'), '&lt;script&gt;');assert.doesNotMatch(renderCatalog([{...games[0],title:'<script>'}]),/<script>/);});

test('renamed public titles keep stable IDs',()=>{assert.equal(games[1].title,'Velocity Circuit');assert.equal(games[2].title,'The Unseen');});
