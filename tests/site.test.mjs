import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
const html=await readFile('public/index.html','utf8');
test('homepage has language, viewport and main landmark',()=>{assert.match(html,/<html lang="fr"/);assert.match(html,/name="viewport"/);assert.match(html,/<main id="main">/);assert.match(html,/<h1>/);});
test('all internal anchors resolve',()=>{for(const [,id] of html.matchAll(/href="#([^"]+)"/g))assert.ok(html.includes('id="'+id+'"'),id);});
test('local styles exist and support mobile and reduced motion',async()=>{const css=await readFile('public/assets/site.css','utf8');assert.match(css,/@media\(max-width:/);assert.match(css,/prefers-reduced-motion/);assert.match(css,/:focus-visible/);await access('public/404.html');});
test('security headers are present',async()=>{const headers=await readFile('public/_headers','utf8');assert.match(headers,/Content-Security-Policy:/);assert.match(headers,/X-Content-Type-Options: nosniff/);});
