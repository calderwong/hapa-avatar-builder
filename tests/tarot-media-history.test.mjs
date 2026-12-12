import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTarotStore, attachTarotCardMedia } from '../src/domain/tarot.js';

test('attaching a loop preserves creation dates throughout the existing library', () => {
  const first = '2026-01-01T00:00:00.000Z';
  const second = '2026-02-02T00:00:00.000Z';
  const input = {cards: [
    {id:'a',title:'A',assets:[{id:'image-a',uri:'/a.png',type:'image',createdAt:first}]},
    {id:'b',title:'B',assets:[{id:'image-b',uri:'/b.png',type:'image',createdAt:second}]}
  ]};
  const before = normalizeTarotStore(input);
  const attached = attachTarotCardMedia(before,'a',{id:'loop-a',uri:'/a.mp4',type:'video'},'loop_video');
  const roundTrip = normalizeTarotStore(JSON.parse(JSON.stringify(attached)));
  for (const [id,when] of [['a',first],['b',second]]) {
    const card=roundTrip.cards.find(c=>c.id===id);
    assert.equal(card.asset.createdAt,when);
    assert.equal(card.assets.find(a=>a.type==='image').createdAt,when);
  }
  assert.deepEqual(roundTrip.cards.find(c=>c.id==='b'),before.cards.find(c=>c.id==='b'));
  const loop=roundTrip.cards.find(c=>c.id==='a').assets.find(a=>a.type==='video');
  assert.ok(loop.createdAt);
  assert.equal(loop.createdAt,attached.cards.find(c=>c.id==='a').assets.find(a=>a.type==='video').createdAt);
});
