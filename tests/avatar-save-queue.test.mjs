import test from 'node:test';
import assert from 'node:assert/strict';
import {createAvatarSaveQueue} from '../src/domain/avatarSaveQueue.js';
test('queued edits reuse only their own preceding receipts and stop after conflict', async()=>{
  const sent=[];let resolve;
  const gate=new Promise(r=>{resolve=r;});
  const save=createAvatarSaveQueue(async avatar=>{sent.push(avatar);if(sent.length===1)await gate;return {...avatar,mindOwner:{revision:sent.length},updatedAt:String(sent.length)};});
  const base={id:'red',mindOwner:{revision:0}};
  const a=save({...base,value:'first'});const b=save({...base,value:'second'});const c=save({...base,value:'third'});
  resolve();await Promise.all([a,b,c]);
  assert.deepEqual(sent.map(x=>x.mindOwner.revision),[0,1,2]);assert.deepEqual(sent.map(x=>x.value),['first','second','third']);
  let attempts=0;
  const fail=createAvatarSaveQueue(async()=>{attempts++;throw Error('revision_conflict');});
  const results=await Promise.allSettled([fail(base),fail(base)]);
  assert.equal(attempts,1);assert.equal(results.every(r=>r.status==='rejected'),true);
});
