// Optional reproducible offline certification. Only Node instantiates the
// upstream WASM; browser execution uses the translated JS only.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createMdModule} from '../public/retro/vendor/mdcore/core.mjs';
import {mdFixture} from '../tests/fixtures/md-rom.mjs';
import {validateMd} from '../public/retro/md-format.mjs';
if(!process.argv[2])throw Error('Usage: node scripts/mdcore-parity.mjs /path/to/mdcore.wasm');
const manifest=JSON.parse(await readFile(new URL('../public/retro/vendor/mdcore/manifest.json',import.meta.url),'utf8'));
const wasm=await readFile(process.argv[2]);
assert.equal(createHash('sha256').update(wasm).digest('hex'),manifest.upstreamWasmSha256);
function load(core,bytes){const details=validateMd(bytes);core.md_init(1);new Uint8Array(core.memory.buffer).set(bytes,core.md_rom_buffer());assert.equal(core.md_load(bytes.length,details.region),1);core.md_set_six_button(0,1);}
function hash(core,ptr,size){return createHash('sha256').update(new Uint8Array(core.memory.buffer,ptr,size)).digest('hex');}
let frames=0;
for(const region of ['U','J','E'])for(const h32 of [false,true]){
  const upstream=(await WebAssembly.instantiate(wasm,{})).instance.exports,js=createMdModule(),rom=mdFixture({region,h32});
  for(const core of [upstream,js])load(core,rom);
  for(let i=0;i<30;i++){
    for(const core of [upstream,js]){core.md_set_input(0,i>=10&&i<20?16:0);core.md_run_frame();}
    for(const name of ['md_width','md_height','md_is_pal','md_fps_x1000','md_audio_frames','md_audio_rate_x1000'])assert.equal(js[name](),upstream[name](),name);
    assert.equal(hash(js,js.md_framebuffer(),320*js.md_height()*4),hash(upstream,upstream.md_framebuffer(),320*upstream.md_height()*4),'frame '+i);
    assert.equal(hash(js,js.md_audio(),js.md_audio_frames()*4),hash(upstream,upstream.md_audio(),upstream.md_audio_frames()*4),'PCM '+i);
    assert.equal(hash(js,js.md_ram(),65536),hash(upstream,upstream.md_ram(),65536),'RAM '+i);frames++;
  }
}
console.log('PASS '+frames+' frames: JS/WASM video, PCM, RAM and timing identical.');
