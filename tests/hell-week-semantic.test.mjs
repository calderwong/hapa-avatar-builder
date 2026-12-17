import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {createHellWeekGeneration}=require('../electron/hell-week-generation.cjs');
const {createHellWeekStorage,treeBytes}=require('../electron/hell-week-storage.cjs');
const {createSourceReader}=require('../electron/hell-week-source.cjs');
const grammar=require('../electron/hell-week-json-stream.cjs');
const png=Buffer.alloc(30);Buffer.from('89504e470d0a1a0a','hex').copy(png);png.writeUInt32BE(1024,16);png.writeUInt32BE(1536,20);
function design(key,extra={}){return{title:key,concept_key:key,duplicate_of:null,kind:'skill',summary:'Preserve a distinct idea.',facts:[],desires:[],uncertainties:[],lore:'A branching garden.',skills:[{name:'Trace',type:'Active',description:'Keep evidence.'}],evidence_quote_ids:['excerpt-1'],visual_thesis:'A seed vault',image_prompt:'A seed vault unfolds into a vast branching landscape.',tags:['memory'],...extra};}
async function fixture(t,extra={}){
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'hw-semantic-')));t.after(()=>fs.rm(root,{recursive:true,force:true}));const input=path.join(root,'notes.md');await fs.writeFile(input,extra.text||'Seeds survive. Keep the original seed archive.');let online=true;
 const mediaStore=createHellWeekStorage({config:{mount:root,volumeUUID:'fixture',directory:'external',storeId:'fixture',maxBytes:extra.storageBytes??64*1024**2,maxObjectBytes:2*1024**2},probeImpl:async()=>{if(!online)throw Error('registered drive offline')}});
 const calls=[],registered=new Map();let hook=extra.hook;
 const options={userDataPath:path.join(root,'private'),mediaStore,credentialStore:{read:async()=> 'fixture-key'},registerCard:async data=>{registered.set(data.card.id,data);return{cardId:data.card.id,uri:data.card.image.storage.path}},...extra.options,fetchImpl:async(url,opts)=>{
  const body=opts.body instanceof FormData?opts.body:JSON.parse(opts.body);calls.push({url,body});if(hook){const response=await hook({url,body,calls});if(response)return response;}
  if(url.includes('/images/'))return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}));
  const input=JSON.parse(body.input);const value=input.chunks?{set_name:'Seed Archive',summary:'Retain the source',yarn:'Grow without erasure',preparation:Object.fromEntries(input.chunks.map(c=>[c.chunk_id,{focus:'Seeds',why_it_matters:'Continuity',continuity:'Keep identities',sections:[{title:'Seeds',purpose:'Preservation',relationship_to_other_sections:'Distinct source section'}]}]))}:extra.page?extra.page(input):{cards:[design('seed preservation'),design('experiment records')],has_more:false,coverage_note:'Two distinct useful ideas.'};
  return new Response(JSON.stringify({id:'response-'+calls.length,status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]}));
 }};
 const engine=createHellWeekGeneration(options);
 async function prepare(){const r=await engine.create({filePath:input,name:'notes.md',maxCards:1,...(extra.prepareOptions||{})});await engine._active();return engine.status({id:r.id});}
 return{root,input,mediaStore,calls,registered,options,engine,prepare,setOnline:v=>{online=v},setHook:v=>{hook=v}};
}
async function execute(engine,id,options={}){await engine.start({id,...options});await engine._active();return engine.status({id});}
test('one source section yields multiple paged Cards; image cap pauses only artwork and two resumes reuse designs',async t=>{
 const f=await fixture(t,{page:i=>({cards:i.page===0?[design('seeds'),design('records')]:[design('branching')],has_more:i.page===0,coverage_note:'Distinct ideas, continued across pages.'})});const prepared=await f.prepare();assert.equal(prepared.totalCards,0);assert.equal(prepared.sectionCount,1);assert.equal(f.calls.length,0);
 let r=await execute(f.engine,prepared.id,{imageLimit:1});assert.equal(r.state,'paused');assert.equal(r.pauseReason,'image-budget');assert.equal(r.totalCards,3);assert.equal(r.savedCards,1);assert.equal(r.analysisComplete,true);assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,1);assert.ok(f.calls.slice(0,3).every(c=>c.url.endsWith('/responses')));
 for(let n=2;n<=3;n++){const resumed=createHellWeekGeneration(f.options);r=await execute(resumed,prepared.id,{imageLimit:1});assert.equal(r.savedCards,n);}
 assert.equal(r.state,'complete');assert.equal(f.calls.length,6);assert.equal(f.registered.size,3);assert.equal((await f.engine.status({id:r.id,offset:1,limit:1})).cards.length,1);
});
test('zero-Card sections finish honestly without image requests',async t=>{
 const f=await fixture(t,{page:()=>({cards:[],has_more:false,coverage_note:'This section contains repetition only; no useful distinct Card.'})});const p=await f.prepare(),r=await execute(f.engine,p.id);assert.equal(r.state,'complete');assert.equal(r.totalCards,0);assert.equal(f.calls.length,2);assert.equal(f.registered.size,0);
});
test('repeated concepts across sections retain source occurrences without duplicate images',async t=>{
 const f=await fixture(t,{text:('Seeds survive in the archive.\n\n').repeat(600),page:()=>({cards:[design('seed preservation')],has_more:false,coverage_note:'One repeated concept with another source occurrence.'})});const p=await f.prepare();assert.ok(p.sectionCount>1);const r=await execute(f.engine,p.id);assert.equal(r.totalCards,1);assert.equal(r.duplicateOccurrences,p.sectionCount-1);assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,1);assert.equal([...f.registered.values()][0].card.relatedSourceCount,p.sectionCount-1);
});
test('large UTF-8 source exceeds the old byte and 96-Card ceilings; import resumes twice without copying source payloads',async t=>{
 let clock=0;const source=('A meaningful original paragraph 🙂.\n\n').repeat(40000);const f=await fixture(t,{text:source,options:{now:()=>++clock,importLeaseMs:1}});let r=await f.prepare();assert.equal(r.state,'preparation-paused');const first=r.importOffset;
 await f.engine.prepareMore({id:r.id});await f.engine._active();r=await f.engine.status({id:r.id});assert.ok(r.importOffset>first);
 const resumed=createHellWeekGeneration({...f.options,importLeaseMs:1000000});await resumed.prepareMore({id:r.id});await resumed._active();r=await resumed.status({id:r.id});assert.equal(r.state,'prepared');assert.ok(r.sectionCount>96);assert.equal(r.importOffset,Buffer.byteLength(source));assert.equal(f.calls.length,0);
 const folder=path.join(f.mediaStore.root,'runs-v2',r.id,'sections');const names=(await fs.readdir(folder)).sort();assert.equal(names.length,r.sectionCount);const plan=JSON.parse(await fs.readFile(path.join(f.root,'private','Hell Week Runs',r.id,'source.json')));const reader=createSourceReader();let rebuilt='';for(const name of names)rebuilt+=(await reader.chunk(plan.source,JSON.parse(await fs.readFile(path.join(folder,name))))).text;assert.equal(rebuilt,source);assert.ok(await treeBytes(f.mediaStore.root)<Buffer.byteLength(source)/2);
});
test('streaming JSON survives boundaries and restarts, preserves raw branches, and refuses invalid trailing structure',async t=>{
 const text=JSON.stringify({mapping:{a:{parent:null,message:{author:{role:'user'},content:{parts:['A "quoted" branch 🙂. '.repeat(4000)]}}},b:{parent:'a',message:{content:{parts:['Different answer']}}}}});const f=await fixture(t,{text});const file=path.join(f.root,'conversation.json');await fs.rename(f.input,file);const r=await f.engine.create({filePath:file});await f.engine._active();const done=await f.engine.status({id:r.id});assert.equal(done.state,'prepared');assert.ok(done.sectionCount>1);
 const s=grammar.initial();for(let i=0;i<text.length;i+=17)grammar.feed(s,text.slice(i,i+17),i+17>=text.length);assert.equal(s.root,'done');for(const bad of ['{"a":1,}','[true,]','{"a":"bad\\q"}','{}{}'])assert.throws(()=>grammar.feed(grammar.initial(),bad,true));
});
test('source changes stop before spend; completed designs can be illustrated without rereading moved source',async t=>{
 const f=await fixture(t);const p=await f.prepare();const r=await execute(f.engine,p.id,{mode:'design'});assert.equal(r.state,'designed');await fs.rename(f.input,f.input+'.moved');const done=await execute(createHellWeekGeneration(f.options),p.id);assert.equal(done.state,'complete');
 const g=await fixture(t);const q=await g.prepare();await fs.appendFile(g.input,'Changed');const held=await execute(g.engine,q.id);assert.equal(held.state,'blocked');assert.equal(g.calls.length,0);assert.match(held.error,/changed|moved/);
});
test('accepted discovery receipts replay across two cursor interruptions with no duplicate paid calls or Card identities',async t=>{
 const f=await fixture(t);const p=await f.prepare();const file=path.join(f.root,'private','Hell Week Runs',p.id,'run.json');const initial=JSON.parse(await fs.readFile(file));const r=await execute(f.engine,p.id,{mode:'design'});const ids=r.cards.map(c=>c.id);const calls=f.calls.length;
 for(let i=0;i<2;i++){const cursor=JSON.parse(await fs.readFile(file));Object.assign(cursor,{chunkCursor:0,pageCursor:0,totalCards:0,processedSections:0,analysisComplete:false,phase:'analysis',state:'interrupted',recent:[],duplicateOccurrences:0,continuity:initial.continuity});await fs.writeFile(file,JSON.stringify(cursor));const resumed=createHellWeekGeneration(f.options);const result=await execute(resumed,p.id,{mode:'design'});assert.deepEqual(result.cards.map(c=>c.id),ids);assert.equal(f.calls.length,calls);}
});
test('ambiguous paid request never replays automatically; explicit recovery is one step and pauses',async t=>{
 let fail=true;const f=await fixture(t,{hook:()=>{if(fail)throw Error('connection lost')}});const p=await f.prepare();let r=await execute(f.engine,p.id);assert.equal(r.calls['leo-0'].state,'unknown');fail=false;r=await execute(createHellWeekGeneration(f.options),p.id);assert.equal(f.calls.length,1);
 await assert.rejects(()=>f.engine.start({id:p.id,retryUnknownCallId:'leo-0'}),/Acknowledge/);r=await execute(createHellWeekGeneration(f.options),p.id,{retryUnknownCallId:'leo-0',acknowledgePossibleDuplicateCharge:true});assert.equal(r.state,'paused');assert.equal(f.calls.length,2);assert.equal(r.totalCards,0);r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'design'});assert.equal(r.state,'designed');assert.equal(f.calls.length,3);
});
test('offline external store preserves catalog status and holds new work; insufficient lease dispatches nothing',async t=>{
 const f=await fixture(t);const p=await f.prepare();await execute(f.engine,p.id,{mode:'design'});f.setOnline(false);const r=await f.engine.status({id:p.id});assert.equal(r.totalCards,2);assert.match(r.storageError,/offline/);await assert.rejects(()=>f.engine.start({id:p.id}),/offline/);assert.equal(f.calls.length,2);
 const g=await fixture(t,{options:{leaseMs:100}});const q=await g.prepare();const held=await execute(g.engine,q.id);assert.equal(held.state,'yielded');assert.equal(g.calls.length,0);
});
test('saved image survives an uncertain cursor and repeated recovery without another provider request',async t=>{
 const f=await fixture(t,{page:()=>({cards:[design('only concept')],has_more:false,coverage_note:'One concept.'})});const p=await f.prepare();let r=await execute(f.engine,p.id);const original=r.cards[0].image.sha256;assert.equal(f.calls.length,3);
 const runFile=path.join(f.root,'private','Hell Week Runs',p.id,'run.json');const external=path.join(f.mediaStore.root,'runs-v2',p.id);const cardFile=path.join(external,'cards','000000000000.json');
 for(let n=0;n<2;n++){const card=JSON.parse(await fs.readFile(cardFile));delete card.image;delete card.registration;card.state='designed';await fs.writeFile(cardFile,JSON.stringify(card));const cursor=JSON.parse(await fs.readFile(runFile));Object.assign(cursor,{state:'interrupted',phase:'artwork',imageCursor:0,imageCount:0,savedCards:0,calls:{'image-0':{...JSON.parse(await fs.readFile(path.join(external,'image-0.receipt.json'))),state:'submitted'}}});await fs.writeFile(runFile,JSON.stringify(cursor));r=await execute(createHellWeekGeneration(f.options),p.id);assert.equal(r.state,'complete');assert.equal(r.cards[0].image.sha256,original);assert.equal(f.calls.length,3);assert.equal(f.registered.size,1);}
});
test('non-advancing discovery holds after two empty continuation pages and resume buys nothing',async t=>{
 const f=await fixture(t,{page:()=>({cards:[],has_more:true,coverage_note:'No new concepts yet.'})});const p=await f.prepare();let r=await execute(f.engine,p.id);assert.equal(r.state,'blocked');assert.match(r.error,/continued twice/);assert.equal(f.calls.length,3);r=await execute(createHellWeekGeneration(f.options),p.id);assert.equal(r.state,'blocked');assert.equal(f.calls.length,3);
});
test('full external storage keeps saved designs readable and refuses dispatch',async t=>{
 const f=await fixture(t);const p=await f.prepare();await execute(f.engine,p.id,{mode:'design'});const handle=await fs.open(path.join(f.mediaStore.root,'quota-fixture'),'w');await handle.truncate(63*1024**2);await handle.close();const r=await f.engine.status({id:p.id});assert.equal(r.storageError,null);assert.equal(r.cards.length,2);await assert.rejects(()=>f.engine.start({id:p.id}),/byte ceiling/);assert.equal(f.calls.length,2);
});
test('semantic discovery carries Avatar profiles, uses only chosen image pixels and registers both offered and used lineage',async t=>{
 let pixelReads=0;
 const foundations=[{avatarId:'red',name:'Red',context:{persona:'A seedkeeper'},snapshotHash:'red-profile',image:{sha256:'fixture-image',bytes:png.length,mimeType:'image/png'}},{avatarId:'blue',name:'Blue',context:{persona:'A strategist'},snapshotHash:'blue-profile',image:null}];
 const refs={snapshot:async selections=>{assert.deepEqual(selections.map(s=>s.avatarId),['red','blue']);return foundations;},readImages:async images=>{pixelReads++;assert.equal(images.length,1);return[{bytes:png,mimeType:'image/png',fileName:'red.png'}]}};
 const f=await fixture(t,{options:{avatarReferences:refs},page:()=>({cards:[design('seedkeeper',{avatar_uses:[{avatar_id:'red',role:'gardener',reason:'Protects the archive'}]})],has_more:false,coverage_note:'One useful concept.'}),hook:({url,body})=>{if(url.endsWith('/responses')){assert.equal(JSON.parse(body.input).foundational_avatars.length,2);assert.ok(!body.instructions.includes('Forge one useful Hapa Card'));}}});
 const p=await f.engine.create({filePath:f.input,avatarSelections:[{avatarId:'red'},{avatarId:'blue',assetId:null}]});await f.engine._active();const r=await execute(f.engine,p.id);assert.equal(r.state,'complete');assert.equal(pixelReads,1);const image=f.calls.find(c=>c.url.includes('/images/'));assert.ok(image.url.endsWith('/images/edits'));assert.equal(image.body.getAll('image[]').length,1);assert.deepEqual(Buffer.from(await image.body.get('image[]').arrayBuffer()),png);const card=[...f.registered.values()][0].card;assert.equal(card.avatarLineage.foundations.length,2);assert.equal(card.avatarLineage.used.length,1);assert.equal(card.avatarLineage.used[0].avatarId,'red');assert.equal(card.sourceSpans[0].offsetUnit,'utf8-byte');
});
test('one section can discover 105 distinct Cards through continuation pages without images or the legacy ceiling',async t=>{
 const f=await fixture(t,{page:i=>({cards:Array.from({length:i.page<13?8:1},(_,n)=>design(`Distinct archive technique ${i.page*8+n}`)),has_more:i.page<13,coverage_note:'Each technique has a distinct purpose; continue until exhausted.'})});const p=await f.prepare();assert.equal(p.sectionCount,1);const r=await execute(f.engine,p.id,{mode:'design'});assert.equal(r.state,'designed');assert.equal(r.totalCards,105);assert.equal(r.cards.length,24);const tail=await f.engine.status({id:p.id,offset:96,limit:24});assert.equal(tail.cards.length,9);assert.equal(tail.page.hasMore,false);assert.equal(f.calls.length,15);assert.ok(f.calls.every(c=>c.url.endsWith('/responses')));assert.equal(f.registered.size,0);
});
test('shared private-control cap holds before paid dispatch and resumes when temporary pressure clears',async t=>{
 const f=await fixture(t);const p=await f.prepare();const controls=path.join(f.root,'private','Hell Week Runs');const pressure=path.join(controls,'test-only-pressure');const h=await fs.open(pressure,'w');await h.truncate(128*1024**2);await h.close();await assert.rejects(()=>f.engine.start({id:p.id}),/shared storage ceiling/);assert.equal(f.calls.length,0);assert.equal((await f.engine.status({id:p.id})).state,'prepared');await fs.unlink(pressure);const r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'design'});assert.equal(r.state,'designed');assert.equal(f.calls.length,2);
});

test('catalog skips external-volume AppleDouble sidecars without losing cards',async t=>{
 const f=await fixture(t,{text:('Seeds survive in the archive.\n\n').repeat(600),page:()=>({cards:[design('seed preservation')],has_more:false,coverage_note:'A repeated concept.'})});
 const p=await f.prepare();assert.ok(p.sectionCount>1);
 f.setHook(async({url,body,calls})=>{
  if(!url.endsWith('/responses')||calls.length!==2)return;
  const catalog=path.join(f.mediaStore.root,'runs-v2',p.id,'catalog');
  await fs.writeFile(path.join(catalog,'._'+ 'a'.repeat(64)+'.json'),Buffer.from('00051607000200004d6163','hex'));
 });
 const r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.state,'designed');assert.equal(r.totalCards,1);
 assert.equal(r.duplicateOccurrences,p.sectionCount-1);
 assert.ok(f.calls.every(c=>c.url.endsWith('/responses')));
});

test('normalizes quoted null without accepting an invented duplicate ID',async t=>{
 for(const [value,state] of [['null','designed'],['unknown-card-id','blocked']]){
  const f=await fixture(t,{page:()=>({cards:[design('literal null',{duplicate_of:value})],has_more:false,coverage_note:'One concept.'})});
  const p=await f.prepare();const r=await execute(f.engine,p.id,{mode:'design'});
  assert.equal(r.state,state);assert.equal(f.calls.length,2);
  if(state==='designed')assert.equal(r.totalCards,1);
  else assert.match(r.error,/unknown duplicate Card/);
 }
});

test('Tarot guide uses exact UTF-8 chapter evidence, LEO planning, and frozen Thor slot/cast order through artwork',async t=>{
 const text='A source about roots and growth. 🍃';
 const prefix='A distinct source talks about navigating tides. \n\n';
 const use=avatar_id=>({avatar_id,role:'guide',reason:'Supports the story'});
 const f=await fixture(t,{text:prefix+text,options:{avatarReferences:{
  snapshot:async selections=>selections.map(({avatarId},i)=>({avatarId,name:i?'Leo':'Falka',snapshotHash:'fixture-'+avatarId,image:{path:avatarId,mimeType:'image/png',sha256:'fixture'}})),
  readImages:async references=>references.map((r,i)=>({bytes:Buffer.concat([png,Buffer.from(r.path)]),fileName:i+'-ref.png',mimeType:'image/png'}))
 }},page:i=>({
  cards:[...i.tarot_goals].reverse().map(goal=>design(goal.slot,{title:goal.title,avatar_uses:goal.cast.map(use)})),
  has_more:false,coverage_note:'All planned slots are grounded.'
 })});
 const first={slot:'major-00',arcana:'The Fool',title:'New Passage',cast:['avatar-46'],intention:'Take a first step.'};
 const second={slot:'major-01',arcana:'The Magician',title:'Root Weaver',cast:['avatar-8','avatar-46'],intention:'Understand how roots grow.'};
 const tarotGuide={chapters:[{bytes:Buffer.byteLength(prefix),slots:[first]},{bytes:Buffer.byteLength(text),slots:[second]}]};
 const selections=[{avatarId:'avatar-8'},{avatarId:'avatar-46'}];
 const p=await f.engine.create({filePath:f.input,avatarSelections:selections,tarotGuide});
 await f.engine._active();
 assert.equal((await f.engine.status({id:p.id})).sectionCount,2);
 assert.equal(p.targetCards,2);
 assert.equal(f.calls.length,0);
 const r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.state,'designed',r.error);
 assert.deepEqual(r.cards.map(c=>c.tarot),[first,second]);
 assert.equal(f.calls.length,3);
 const leo=JSON.parse(f.calls[0].body.input),thor=JSON.parse(f.calls[2].body.input);
 assert.deepEqual(leo.tarot_goals_by_section,{'section-1':[first],'section-2':[second]});
 assert.deepEqual(thor.tarot_goals,[second]);
 assert.equal(thor.primary_source[0].text,text);
 assert.equal(thor.primary_source[0].start,Buffer.byteLength(prefix));
 assert.ok(thor.source_excerpts.every(x=>text.includes(x.text)));
 assert.ok(r.cards[1].design.evidence_quotes.every(q=>text.includes(q)));
 const done=await execute(f.engine,p.id);
 assert.equal(done.state,'complete',done.error);
 const images=f.calls.filter(c=>c.url.endsWith('/images/edits'));
 assert.equal(images.length,2);
 assert.deepEqual(images.map(c=>c.body.getAll('image[]').length),[1,2]);
 assert.deepEqual(Buffer.from(await images[1].body.getAll('image[]')[0].arrayBuffer()),Buffer.concat([png,Buffer.from('avatar-8')]));
 assert.deepEqual([...f.registered.values()][1].card.avatarLineage.used.map(x=>x.avatarId),second.cast);
});

test('Tarot guide rejects malformed bounds, duplicated slots, and a wrong Thor cast before painting',async t=>{
 const text='A source about roots.';
 const goal={slot:'major-00',arcana:'The Fool',title:'New Passage',cast:['avatar-8'],intention:'Take a first step.'};
 const f=await fixture(t,{text,options:{avatarReferences:{snapshot:async()=>[{avatarId:'avatar-8',name:'Falka'}]}},page:()=>({cards:[design(goal.slot,{title:goal.title,avatar_uses:[]})],has_more:false,coverage_note:'A distinct idea.'})});
 const prepare=chapters=>f.engine.create({filePath:f.input,avatarSelections:[{avatarId:'avatar-8'}],tarotGuide:{chapters}});
 await assert.rejects(()=>prepare([{bytes:1,slots:[goal]}]),/exactly/);
 await assert.rejects(()=>prepare([{bytes:Buffer.byteLength(text),slots:[goal,goal]}]),/unique lowercase slug/);
 const p=await prepare([{bytes:Buffer.byteLength(text),slots:[goal]}]);await f.engine._active();
 const result=await execute(f.engine,p.id);
 assert.equal(result.state,'blocked');
 assert.match(result.error,/Avatar cast/);
 assert.equal(f.calls.length,2);
 assert.equal(f.registered.size,0);
});

test('Tarot preserves a valid partial page and asks only for remaining planned slots',async t=>{
 const text='A first witness and a separate promise share this page but not the same meaning.';
 const first={slot:'first',arcana:'The Fool',title:'First',cast:[],intention:'Beginning'};
 const second={slot:'second',arcana:'Justice',title:'Second',cast:[],intention:'Witness'};
 const f=await fixture(t,{text,page:i=>({cards:[design(i.tarot_goals[0].slot,{title:i.tarot_goals[0].title})],has_more:false,coverage_note:''})});
 const p=await f.engine.create({filePath:f.input,tarotGuide:{chapters:[{bytes:Buffer.byteLength(text),slots:[first,second]}]}});
 await f.engine._active();
 const r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.state,'designed');assert.deepEqual(r.cards.map(c=>c.tarot.slot),['first','second']);
 const thor=f.calls.filter(c=>JSON.parse(c.body.input).tarot_goals);
 assert.deepEqual(thor.map(c=>JSON.parse(c.body.input).tarot_goals.map(g=>g.slot)),[['first','second'],['second']]);
});

const threeArt = () => ({cards:['alpha','bravo','charlie'].map(name=>design(name,{image_prompt:`A bespoke garden illustration named ${name}.`})),has_more:false,coverage_note:'Three separate concepts.'});
function taggedPng(value){
 const bytes=Buffer.from(png);bytes[29]=value;
 return new Response(JSON.stringify({data:[{b64_json:bytes.toString('base64')}]}));
}
test('parallel results can land C then B across ambiguous A; exact bindings and no replay after restart',async t=>{
 const f=await fixture(t,{page:threeArt});
 const p=await f.prepare();await execute(f.engine,p.id,{mode:'design'});
 const waiting=new Map();
 let ready;const all=new Promise(resolve=>{ready=resolve;});
 f.setHook(({url,body})=>{
  if(!url.includes('/images/'))return;
  const name=/named (\w+)/.exec(body.prompt)[1];
  return new Promise((resolve,reject)=>{waiting.set(name,{resolve,reject});if(waiting.size===3)ready()});
 });
 const run=execute(f.engine,p.id,{mode:'images',imageConcurrency:3});
 const waitTimeout=AbortSignal.timeout(3000);
 await Promise.race([all,new Promise((_,reject)=>waitTimeout.addEventListener('abort',()=>reject(Error('Three requests did not overlap.'))))]);
 waiting.get('alpha').reject(new Error('ambiguous socket loss'));
 waiting.get('charlie').resolve(taggedPng(3));
 // Wait for actual C registrar, not a timing assumption.
 for(let i=0;!f.registered.size&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal([...f.registered.values()][0]?.card.design.title,'charlie');
 waiting.get('bravo').resolve(taggedPng(2));
 let r=await run;assert.equal(r.state,'blocked');assert.equal(r.savedCards,2);assert.equal(r.imageCount,2);assert.equal(r.imageCursor,0);assert.equal(r.heldImageCount,1);
 assert.deepEqual([...f.registered.values()].map(x=>[x.card.design.title,x.imageBytes[29]]),[['charlie',3],['bravo',2]]);
 assert.equal(r.calls['image-0'].state,'unknown');const before=f.calls.length;
 f.setHook(()=>{throw Error('Resume must not call provider');});
 r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'images'});
 assert.equal(r.savedCards,2);assert.equal(r.state,'blocked');assert.equal(f.calls.length,before);
 f.setHook(({url})=>{if(url.includes('/images/'))return taggedPng(1)});
 r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'images',retryUnknownCallId:'image-0',acknowledgePossibleDuplicateCharge:true});
 assert.equal(r.savedCards,3);assert.equal(r.state,'paused');assert.equal(f.calls.length,before+1);
 r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'images'});assert.equal(r.state,'complete');assert.equal(f.calls.length,before+1);
});
test('recovers an attempt-owned PNG committed before result receipt, without a provider replay',async t=>{
 const f=await fixture(t);const p=await f.prepare();await execute(f.engine,p.id,{mode:'design'});
 const real=f.mediaStore.putAttempt;
 f.mediaStore.putAttempt=async(...args)=>{const r=await real(...args);throw Error('synthetic crash at result boundary '+r.requestHash.slice(0,7));};
 let r=await execute(f.engine,p.id,{mode:'images',imageConcurrency:2,imageLimit:1});
 assert.equal(r.savedCards,0);assert.match(r.error,/synthetic crash/);assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,1);
 f.mediaStore.putAttempt=real;
 r=await execute(createHellWeekGeneration(f.options),p.id,{mode:'images',imageConcurrency:2,imageLimit:1});
 assert.equal(r.savedCards,2);assert.equal(r.state,'complete');assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,2);
});
test('three concurrent admissions with capacity for only one send exactly one image request',async t=>{
 const f=await fixture(t,{storageBytes:4*1024**2,page:threeArt,hook:async({url})=>{
  if(url.includes('/images/')){await new Promise(resolve=>setTimeout(resolve,80));return taggedPng(7);}
 }});
 const p=await f.prepare();const r=await execute(f.engine,p.id,{mode:'all',imageConcurrency:3});
 assert.equal(r.state,'blocked');assert.match(r.error,/shared byte ceiling/);assert.equal(r.savedCards,1);
 assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,1);
});
test('429 drains admitted requests and does not retry or open a new cohort',async t=>{
 const f=await fixture(t,{page:threeArt,hook:async({url,body})=>{
  if(!url.includes('/images/'))return;
  if(body.prompt.includes('alpha'))return new Response(null,{status:429});
  return taggedPng(2);
 }});
 const p=await f.prepare();const r=await execute(f.engine,p.id,{mode:'all',imageConcurrency:2});
 assert.equal(r.state,'blocked');assert.match(r.error,/rate limit/);assert.equal(r.savedCards,1);
 assert.equal(f.calls.filter(c=>c.url.includes('/images/')).length,2);
});

const lessonTexts=[
 'Protect the capital if the commander moves away.',
 'A formation order shares movement and effects.',
 'All sides commit before the tick resolves.',
 'Allocate a card once, or use its distinct ability.',
 'Moving the frontier changes which cards arrive.',
 'Supply pays for distance; speed determines pace.',
 'Facing changes the value of a position.',
];
function modelReply(name,value){
 return new Response(JSON.stringify({id:name,status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]}));
}
function deepFixture(t,reply,extra={}){
 return fixture(t,{text:lessonTexts.join('\n'),prepareOptions:{wisdomDepth:'deep'},hook:({body,url})=>{
  assert.ok(url.endsWith('/responses'),'Tests must never call image transport');
  const i=JSON.parse(body.input);
  if(i.chunks){
   assert.match(body.instructions,/Inspect the whole source/);
   return modelReply('leo-inventory',{set_name:'Seven useful distinctions',summary:'Seven independent decisions',yarn:'Different triggers, different actions.',preparation:Object.fromEntries(i.chunks.map(c=>[c.chunk_id,{
    focus:'Distinct decision rules',why_it_matters:'Each rule changes play.',continuity:'Same board, different triggers.',sections:[],
    wisdom_candidates:c.source_excerpts.map(e=>({lesson:e.text,decision_it_changes:'Pick the correct action when this condition arises.',evidence_excerpt_id:e.id})),
   }]))});
  }
  assert.match(body.instructions,/Check PRIMARY SOURCE independently/);
  return modelReply('thor-'+i.page,reply(i));
 },...extra});
}
function forgeCandidate(c,extra={}){
 return design(c.lesson,{evidence_quote_ids:[c.evidence_excerpt_id],wisdom_candidate_id:c.id,...extra});
}
test('deep wisdom: a false completion flag cannot drop the other six rules',async t=>{
 const f=await deepFixture(t,i=>{
  assert.equal(i.wisdom_candidates_remaining.length,i.page===0?7:6);
  assert.equal(i.wisdom_candidates_resolved.length,i.page===0?0:1);
  return {cards:i.wisdom_candidates_remaining.slice(0,i.page===0?1:6).map(x=>forgeCandidate(x)),has_more:false,coverage_note:'Reviewed the available source.',wisdom_omissions:[]};
 });
 const p=await f.prepare(),r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.wisdomDepth,'deep');assert.equal(r.state,'designed');assert.equal(r.totalCards,7);
 assert.deepEqual(r.wisdomCoverage,{candidates:7,covered:7,omitted:0,omissionsPreview:[]});
 assert.equal(f.calls.length,3);assert.equal(f.registered.size,0);
 const coverage=JSON.parse(await fs.readFile(path.join(f.mediaStore.root,'runs-v2',p.id,'coverage','000000000000.json')));
 assert.equal(coverage.dispositions.length,7);assert.equal(new Set(coverage.dispositions.map(x=>x.cardId)).size,7);
 assert.equal((await execute(createHellWeekGeneration(f.options),p.id,{mode:'design'})).totalCards,7);assert.equal(f.calls.length,3);
});
test('deep wisdom: named exclusions remain auditable without padding the deck',async t=>{
 const f=await deepFixture(t,i=>{
  const [omit,...rest]=i.wisdom_candidates_remaining;
  return {cards:rest.map(x=>forgeCandidate(x)),has_more:false,coverage_note:'One item is not a lesson in this context.',wisdom_omissions:[{candidate_id:omit.id,reason:'not-transferable',explanation:'This is a one-off statement with no action or test in this fixture.'}]};
 });
 const p=await f.prepare(),r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.totalCards,6);assert.equal(r.wisdomCoverage.covered,6);assert.equal(r.wisdomCoverage.omitted,1);assert.equal(r.wisdomCoverage.omissionsPreview.length,1);
 const coverage=JSON.parse(await fs.readFile(path.join(f.mediaStore.root,'runs-v2',p.id,'coverage','000000000000.json')));
 assert.match(coverage.dispositions.find(x=>x.status==='omitted').explanation,/one-off statement/);
});
test('deep wisdom: a card cannot claim a candidate with another passage’s evidence',async t=>{
 const f=await deepFixture(t,i=>{
  const [first,second]=i.wisdom_candidates_remaining;
  return {cards:[forgeCandidate(first,{evidence_quote_ids:[second.evidence_excerpt_id]})],has_more:false,coverage_note:'The quote does not support this candidate.',wisdom_omissions:[]};
 });
 const p=await f.prepare(),r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.state,'blocked');assert.match(r.error,/exact candidate evidence/);assert.equal(r.totalCards,0);
 assert.equal(f.calls.length,2);
});
test('deep wisdom: emptiness cannot silently complete and repeated zero progress halts',async t=>{
 const f=await deepFixture(t,()=>({cards:[],has_more:false,coverage_note:'No cards this page.',wisdom_omissions:[]}));
 const p=await f.prepare(),r=await execute(f.engine,p.id,{mode:'design'});
 assert.equal(r.state,'blocked');assert.equal(r.analysisComplete,false);assert.match(r.error,/continued twice/);assert.equal(f.calls.length,3);
});
