// Adapt Node's worker_threads to the production browser Worker protocol.
// No game assets, browser polyfills or emulator mocks are used.
import {parentPort,workerData} from 'node:worker_threads';
globalThis.addEventListener=(type,fn)=>{if(type==='message')parentPort.on('message',data=>fn({data}));};
globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
await import(workerData);
