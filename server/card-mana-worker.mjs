import { parentPort, workerData, isMainThread } from 'node:worker_threads';
import { measureBytes } from '../packages/card-mana/node.js';
if (isMainThread || workerData?.role !== 'card-mana-decoder') throw Error('Expected a decoder thread');
parentPort.on('message', async bytes => {
  try { parentPort.postMessage({profile:await measureBytes(bytes)}); }
  catch (err) {
    const reason = /No visible/.test(err.message) ? 'transparent' :
      /pixel limit|encoded length/i.test(err.message) ? 'size-limit' :
      /still image/.test(err.message) ? 'not-still' : 'image-decode-failed';
    parentPort.postMessage({reason});
  }
});
