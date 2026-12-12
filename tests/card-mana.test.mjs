import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {getMana,scan,measureImage,exportMana} from '../server/card-mana.mjs';
import {createCardMana,cardManaResponse} from '../server/card-mana-auto.mjs';
import {whole,split} from '../packages/card-mana/index.js';

const swatch=color=>`<svg xmlns="http://www.w3.org/2000/svg" width="3" height="1"><rect fill="${color}" width="2" height="1"/><rect fill="#71BE83" x="2" width="1" height="1"/></svg>`;
const face=(id,uri)=>({kind:'item',id,uri});
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hapa-card-mana-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'data/media'),{recursive:true});
  const art=path.join(root,'data/media/art.svg');
  fs.writeFileSync(art,swatch('#EF6A5B'));
  return {root,art};
}
test('one bounded worker closes and preserves exact fractions, shared bytes and separate identities',async t=>{
  const {root,art}=fixture(t);
  const rows=[face('a','/media/art.svg'),face('b','/media/art.svg'),face('c','')];
  const before=process.getActiveResourcesInfo().filter(n=>n==='MessagePort').length;
  const job=await scan(root,{rows});
  assert.equal(process.getActiveResourcesInfo().filter(n=>n==='MessagePort').length,before);
  assert.deepEqual([job.total,job.uniqueImages,job.ready,job.run.measured,job.run.reused],[3,1,2,1,1]);
  const a=getMana(root,'item','a');
  assert.equal(a.digest,(await measureImage(art)).digest);
  const snapshot=exportMana(root);
  assert.deepEqual(Object.keys(snapshot.images),[a.digest]);
  assert.deepEqual(snapshot.images[a.digest].profile,a.profile);
  assert.deepEqual(snapshot.cards.map(c=>c.digest),[a.digest,a.digest,undefined]);
  assert.equal(snapshot.cards[2].reason,'no-still');
  assert.equal(a.profile.weights.red*3,a.profile.denominator*2);
  assert.equal(whole(a.profile,4).mana.red,3);
  const craft=split(a.profile,'0.125');
  assert.equal(BigInt(craft.numerators.red)*12n,BigInt(craft.denominator));
  assert.equal(getMana(root,'item','c').profile,undefined);
  await scan(root,{rows:rows.slice(0,1)});
  assert.equal(getMana(root).total,3);
  await assert.rejects(scan(root,{rows:[rows[0],rows[0]]}),/Duplicate/);
  await assert.rejects(scan(root,{rows,concurrency:5}),/decoders/);
  assert.equal(getMana(root).run.state,'finished');
});

test('post-commit queue coalesces, detects imports, restores missing art and avoids stale results',async t=>{
  const {root,art}=fixture(t), owner=createCardMana(root);
  const file=path.join(root,'data/item-manager-store.json');
  const save=(ids,notify=true)=>{
    const store={cards:ids.map(id=>({id,imageUri:'/media/art.svg'}))};
    fs.writeFileSync(file,JSON.stringify(store));
    if(notify)owner.changed('item',store);
  };
  const read=async id=>{
    const [code,r]=await cardManaResponse(owner,new URL('http://localhost/api/card-mana?kind=item&id='+id));
    assert.equal(code,200);
    return r;
  };
  assert.equal(owner.status().total,null);
  save(['old']);save(['one']);
  assert.equal((await read('one')).status,'pending');
  await owner.flush();
  const first=await read('one');
  assert.equal(first.status,'ready');
  assert.equal((await read('old')).reason,'not-indexed');
  save(['one']);
  await owner.flush();
  assert.equal(owner.status().run.id,first.telemetry.run.id);
  save(['one','two'],false);
  assert.equal((await read('two')).status,'pending');
  await owner.flush();
  assert.equal((await read('two')).digest,first.digest);
  assert.equal(owner.status().run.reused,1);
  fs.writeFileSync(art,swatch('#58B8F0'));
  assert.equal((await read('one')).profile,undefined);
  await owner.flush();
  assert.equal((await read('one')).profile.ratios.blue,2/3);
  assert.notEqual((await read('two')).digest,first.digest);
  fs.renameSync(art,art+'.held');
  await read('two');await owner.flush();
  assert.equal((await read('two')).reason,'file-missing');
  fs.renameSync(art+'.held',art);
  await read('two');await owner.flush();
  assert.equal((await read('two')).status,'ready');
  save(['two']);await owner.flush();
  assert.equal(owner.status().total,1);
  assert.equal((await read('one')).reason,'not-indexed');
  const [code]=await cardManaResponse(owner,new URL('http://localhost/api/card-mana?kind=path&id=/secret'));
  assert.equal(code,400);
  const [success,status]=await cardManaResponse(owner,new URL('http://localhost/api/card-mana/status'));
  assert.equal(success,200);
  assert.equal(status.ready,1);
  assert.equal(JSON.stringify(await read('two')).includes(root),false);
});

test('blocked source, hidden pixels and corrupt bytes yield reasons without inventing mana',async t=>{
  const {root}=fixture(t);
  fs.writeFileSync(path.join(root,'private.svg'),swatch('#000'));
  fs.symlinkSync(path.join(root,'private.svg'),path.join(root,'data/media/link.svg'));
  fs.writeFileSync(path.join(root,'data/media/empty.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="3" height="1"/>');
  const rows=[face('a','/media/link.svg'),face('b','/media/../private.svg'),face('c','https://example.invalid/x.jpg'),
    face('d','data:image/png;base64,AAAA'),face('e','/media/empty.svg')];
  const status=await scan(root,{rows});
  assert.equal(status.ready,0);
  assert.deepEqual(rows.map(r=>getMana(root,r.kind,r.id).reason),
    ['outside-media-roots','outside-media-roots','no-local-art','image-decode-failed','transparent']);
});
