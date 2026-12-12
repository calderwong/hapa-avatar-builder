import test from 'node:test';
import assert from 'node:assert/strict';
import {motionAnchor, selectedDraft, fits} from '../src/domain/npc-role-binding.js';
import {npcRoleResponse} from '../server/npc-role-editor.mjs';
import {open, commit, digest, recipe, startScene, step, generate} from '../src/components/npc-role/director.mjs';

const id='test-visitor', image='b'.repeat(64), pin='a'.repeat(64);
const key='game-sprites-'+id+'-'+image.slice(0,20);
function card(){
  return {id,assets:[{id:key,type:'image',requirementId:'motion_avatar_source',uri:'/media/sprites-'+image+'.png',
    processing:{slotId:'slot'},metadata:{spriteAtlas:{avatarId:id,review:'candidate',sha256:image,provisional:true},
    systemMedia:{latestRelationship:{ownerId:id}}}}],
    slots:[{id:'slot',assetId:key,requirementId:'motion_avatar_source',required:false}]};
}
async function sample(){
  const draft={avatarId:id,vocation:'Guide',want:'Help.',cost:'Time.',limit:'Stay on shore.',voice:'Calm.',question:'Where to?',refusal:'I stay here.',action:'Point.',repair:'Redraw.',signal:'Wave.'};
  const scene={offer:'Can you help?',push:'Cross over.',accept:'Show me.',consequence:'Map ready.',revision:'Wrong turn.',priority:'safety',counter:'speed'};
  const proposal=await digest(draft), revision=await digest({id,pin,proposal,scene,recipe});
  const row={id,pin,key,image,builder:pin,proposal,revision,provisional:true,draft,scene};
  return {schema:'hapa.npc.editor/v1',source:pin,rows:[row]};
}

test('Only one exact full Builder card and optional motion slot qualify for rehearsal', async()=>{
  const packet=await sample(), row=selectedDraft(packet,id,image);
  assert(fits(row,motionAnchor(card(),id)));
  assert.equal(motionAnchor(card(),'other'),null);
  for(const mutate of [c=>c.overwindProjection='compact',c=>c.readOnly=true,c=>c.assets=[],
    c=>c.assets.push(c.assets[0]),c=>c.assets[0].metadata.spriteAtlas.avatarId='other',
    c=>c.slots=[],c=>c.assets[0].uri='/other',c=>c.assets[0].metadata.systemMedia.latestRelationship.ownerId='other']){
    const c=card();mutate(c);assert.equal(motionAnchor(c,id),null);
  }
  assert(!fits({...row,provisional:false},motionAnchor(card(),id)));
  assert.equal(selectedDraft(packet,'other',image),null);
  assert.equal(selectedDraft(packet,id,pin),null);
  packet.rows.push(row);assert.equal(selectedDraft(packet,id,image),null);
});
test('Private editor checks session before loading and returns one local draft',async()=>{
  let reads=0;
  const packet=await sample();packet.rows.push({id:'other',test:'withheld'});
  const req={id,image,load:()=>{reads++;return packet;}};
  for(const trusted of [false,undefined,'true'])assert.equal((await npcRoleResponse({...req,trusted}))[0],403);
  assert.equal((await npcRoleResponse({...req,id:'invalid/label',trusted:true}))[0],404);
  assert.equal(reads,0);
  const [status,body]=await npcRoleResponse({...req,trusted:true});
  assert.equal(status,200);assert.deepEqual(body,{row:packet.rows[0]});
  assert.equal((await npcRoleResponse({...req,load:()=>{throw Error('missing')},trusted:true}))[0],404);
});
test('Role decisions survive regeneration, rejection and restoration without a Mind writer',async()=>{
  const [row]=(await sample()).rows, book=await open(row);
  const values=new Map(), store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const save=(b,kind,data=null)=>commit(b,{kind,data},store);
  await assert.rejects(()=>save(book,'edit',{id:'other'}));
  assert.deepEqual(generate({...row,seedPin:row.pin,pin:image}),generate(row));
  const edited=await save(book,'edit',{question:'On foot?'});
  await assert.rejects(()=>save(book,'accept'));
  const selected=await save(edited,'accept'), next=await save(selected,'regenerate',1);
  assert.equal(next.values.question,'On foot?');assert.equal(next.state.status,'draft');
  const stopped=await save(next,'reject');
  const restored=await save(await open(row,stopped.raw),'restore',0);
  assert.equal(restored.after,book.after);assert.equal(restored.history.length,6);
  const f=restored.values, turn=step(startScene(f),'offer',f);
  assert.equal(step(turn,'push',f).log.at(-1).line,f.refusal);
  assert.deepEqual(step(turn,'stop',f).log,[]);
});
