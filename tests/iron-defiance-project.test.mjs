import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const archive=JSON.parse(await readFile(new URL('../games/iron-defiance/iron-defiance.project.json',import.meta.url),'utf8'));
test('Iron Defiance is a single native Hub backup project',()=>{
 assert.equal(archive.format,'warlike.hub.backup.v1');
 assert.equal(archive.projects.length,1);
 const {meta,scene}=archive.projects[0];
 assert.equal(meta.id,'iron-defiance');
 assert.equal(scene.version,5);
 assert.equal(scene.workspaceMode,'3d');
 for(const mode of ['2d','3d']){
  const slot=scene.workspaces[mode];
  assert.ok(Array.isArray(slot.entities)&&Array.isArray(slot.selected));
  assert.equal(slot.game.id,meta.id);
  assert.equal(slot.game.runtimeBackend,'web');
  assert.equal(slot.game.physics3d,'rapier');
  assert.ok(slot.nextId>Math.max(0,...slot.entities.map(e=>e.id)));
  assert.ok(slot.camera.zoom>0);
 }
 const slot=scene.workspaces['3d'];
 assert.equal(slot.game.startupSceneId,'cendre-01');
 assert.equal(slot.game.activeSceneId,'cendre-01');
 assert.deepEqual(slot.game.scenes.find(s=>s.id==='cendre-01').entities,slot.entities);
 assert.deepEqual(scene.entities,slot.entities);
});
