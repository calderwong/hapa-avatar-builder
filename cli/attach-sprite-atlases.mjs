// Builder-owned, offline bulk equivalent of POST /api/avatars/:id/assets.
// Only additive optional motion images. No mind hydration, remote flush,
// legacy subscriber fan-out, shell, credentials, GUI or other store updates.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {PNG} from 'pngjs'
import {assignAssetToSlot,normalizeAvatarCard,MOTION_AVATAR_SOURCE_REQUIREMENT_ID as role} from '../src/domain/avatar.js'
import {withMediaAttachmentRelationship,upsertMediaAttachmentRecord} from '../src/domain/mediaRelationshipSync.js'
import {AvatarOverwindOrigin} from '../server/avatar-overwind-origin.mjs'
import {data,originDB,storeNames,begin,capture,confirm,finishRetention,dir,digest,json,publishSources,put,read,retained,save,sha,stable,verifyRecovery} from './sprite-recovery.mjs'
const [mode,input,ticket]=process.argv.slice(2)
const report=o=>console.log(JSON.stringify(o))
const size=1024**2
const now=()=>new Date().toISOString()
function checkPng(b,id){
 assert(b.length<2*size&&b.readUInt32BE(16)===384&&b.readUInt32BE(20)===864,id)
 const sheet=PNG.sync.read(b,{checkCRC:true}),counts=Array(36).fill(0)
 for(let y=0;y<864;y++)for(let x=0;x<384;x++)if(sheet.data[(y*384+x)*4+3]){
  assert(x%96>0&&x%96<95&&y%96>0&&y%96<95,'Clipped '+id)
  counts[Math.floor(y/96)*4+Math.floor(x/96)]++
 }
 assert(counts.every(c=>c>170&&c<8500),id)
}
function verifyBinding(a,m,b){
 const rows=a.assets.filter(x=>x.id===b.id)
 assert.equal(rows.length,1,b.id)
 const asset=rows[0]
 const slots=a.slots.filter(s=>s.assetId===b.id)
 assert.equal(slots.length,1,b.id)
 assert.equal(slots[0].required,false)
 assert.equal(slots[0].requirementId,role)
 assert.equal(slots[0].id,asset.processing.slotId)
 assert.equal(asset.uri,b.uri);assert.equal(asset.metadata.spriteAtlas.sha256,b.metadata.spriteAtlas.sha256)
 assert.equal(asset.metadata.spriteAtlas.sourceId,b.metadata.spriteAtlas.sourceId)
 assert.equal(asset.metadata.spriteAtlas.avatarId,a.id)
 assert.equal(asset.metadata.systemMedia.latestRelationship.ownerId,a.id)
 assert.equal(m.records.filter(r=>r.asset?.id===b.id&&r.uri===b.uri&&r.relationships.some(q=>q.ownerId===a.id&&q.ownerType==='avatar'&&q.role===role)).length,1,b.id)
}
async function run(){
 assert(!process.env.NODE_OPTIONS&&!process.execArgv.length)
 if(mode==='--finish-retention'){finishRetention();return report({ok:true,mode})}
 if(mode==='--check-recovery')return report({ok:true,restored:verifyRecovery(retained(),true)})
 assert(['--dry-run','--apply','--verify'].includes(mode),'usage: --dry-run manifest.json | --apply manifest.json dry-run-ticket | --verify manifest.json | --check-recovery')
 assert(fs.statSync(input).size<2*size)
 const inputDigest=digest(input),manifest=json(input),layout=manifest.layout
 assert.equal(inputDigest,digest(input))
 assert.equal(manifest.schema,'hapa.sprite-import.v1')
 assert.deepEqual(layout.rows,['down','left','up','roll','jump','swipe','hold','pet','wave'])
 assert(layout.frame===96&&layout.columns===4&&layout.schema==='hapa.sprite-atlas.v1')
 assert(manifest.roster.length>0&&manifest.roster.length<=128)
 const before=storeNames.map(k=>digest(data+'/'+k))
 const [original,library]=storeNames.map(k=>json(data+'/'+k))
 const plan=sha(JSON.stringify([inputDigest,...before,digest(import.meta.filename),digest(import.meta.dirname+'/sprite-recovery.mjs')]))
 const actors=original.avatars,scope=actors.filter(a=>!(a.isExternalProjection||a.projection?.readOnly||a.isHellWeek))
 const cards=new Map(scope.map(a=>[a.id,a]))
 assert.equal(scope.length,cards.size)
 const ids=new Set(),bodies=new Map(),hashes=new Set(),attached=[],changed=new Map(),records=[],batches=[]
 const started=now()
 let total=0
 for(const row of manifest.roster){
  const {id,ownerName,sha256,sourceId,sourceSha256,kind,provisional,description}=row
  assert(/^[a-z0-9_-]+$/.test(id)&&!ids.has(id)&&cards.has(id),id)
  ids.add(id)
  const a=cards.get(id)
  assert.equal(a.primaryName,ownerName)
  assert(['GPT Image','Luminati'].includes(kind)&&typeof provisional==='boolean'&&typeof description==='string'&&description.length<512)
  assert.equal(row.src,'sheets/'+id+'.png')
  const f=path.resolve(path.dirname(input),row.src)
  assert(fs.statSync(f).size<2*size)
  const bytes=read(f);total+=bytes.length;assert(total<=36*size)
  assert.equal(sha(bytes),sha256);assert(!hashes.has(sha256),'duplicate sheet');hashes.add(sha256)
  checkPng(bytes,id)
  if(sourceId){
   const sources=a.assets.filter(x=>x.id===sourceId&&x.type==='image'&&!x.metadata?.spriteAtlas)
   assert.equal(sources.length,1,id)
   const u=sources[0].uri;assert(u.startsWith('/media/')&&!u.includes('..'))
   assert.equal(digest(data+u),sourceSha256,id)
  }else assert(provisional&&sourceSha256===null,id+' ungrounded')
  const name=ownerName+' · '+(provisional?'Proposed ':'')+'2D game sprites'
  const uri='/media/sprites-'+sha256+'.png'
  const key='game-sprites-'+id+'-'+sha256.slice(0,20)
  const rel={ownerType:'avatar',ownerId:id,ownerName,role}
  const opts={source:'avatar.asset-attached',sourceKind:'avatar-media',tags:['avatar-media','game-sprites','motion-source','pixel-art',provisional?'design-proposal':'derived-art']}
  const meta={...layout,avatarId:id,sha256,sourceId,sourceSha256,kind,provisional,review:'candidate',manifestDigest:inputDigest}
  const b=withMediaAttachmentRelationship({id:key,name,uri,type:'image',source:'hapa-avatar-sprites',requirementId:role,
    notes:description+' · 96 px × 4 columns. Down, left, up, roll, jump, swipe, hold, pet, wave. Mirror left for right. Game variant for review.',
    metadata:{thumbnailUri:uri,width:384,height:864,mimeType:'image/png',sizeBytes:bytes.length,contentFingerprint:'sha256:'+sha256,spriteAtlas:meta}},rel,opts)
  if(a.assets.some(x=>x.id===key)){
   verifyBinding(normalizeAvatarCard(a),library,b)
   assert.equal(digest(data+uri),sha256)
  }else{
   assert(mode!=='--verify','Not attached '+id)
   assert(!a.assets.some(x=>x.uri===uri)&&!library.records.some(r=>r.uri===uri||r.asset?.id===key))
   const normalized=assignAssetToSlot(a,b)
   const asset=normalized.assets.find(x=>x.id===key),slot=normalized.slots.find(s=>s.assetId===key)
   assert(slot?.required===false&&slot.overfill&&asset?.processing?.attachedToCard,id)
   assert(!a.slots.some(s=>s.id===slot.id))
   // Keep native record fields byte-equivalent, including every old activity,
   // label, slot, owner reference and inline legacy projection. Append only
   // the asset, slot and activity produced by the Builder's own domain writer.
   const next={...a,assets:[...a.assets,asset],slots:[...a.slots,slot],updatedAt:normalized.updatedAt,activity:[normalized.activity[0],...a.activity||[]]}
   const addition=upsertMediaAttachmentRecord({records:[],batches:[]},asset,rel,opts)
   assert(addition.records.length===1&&!library.records.some(r=>r.id===addition.records[0].id))
   records.push(addition.records[0]);batches.push(addition.batches[0])
   verifyBinding(normalizeAvatarCard(next),addition,b)
   assert.equal(next.mind,a.mind)
   changed.set(id,next)
   if(fs.existsSync(data+uri))assert.equal(digest(data+uri),sha256)
   else bodies.set(uri,bytes)
  }
  attached.push({id,key,uri,sha256,sourceId,provisional})
 }
 if(manifest.scope==='all')assert.equal(scope.length,ids.size,'roster changed')
 const summary={run_id:plan,manifest:inputDigest,avatars:ids.size,existing:ids.size-changed.size,add:changed.size,proposals:attached.filter(x=>x.provisional).map(x=>x.id),role,bytes:total}
 stable(before)
 if(!changed.size||mode==='--dry-run')return report({ok:true,mode,...summary})
 assert.equal(ticket,plan,'re-run dry run after any owner or packet change')
 const out=[{...original,avatars:actors.map(a=>changed.get(a.id)||a),updatedAt:now()},{...library,records:[...records,...library.records],batches:[...batches,...library.batches],updatedAt:now()}]
 const estimate=Buffer.byteLength(JSON.stringify([...changed.values()]))
 assert(estimate<245*size)
 assert(!fs.existsSync(dir+'/pending'),'Recovery required')
 const point=begin(plan)
 const recovery=await capture(point,before,[original,library])
 const after={events:changed.size,hashes:out.map((doc,i)=>{
  const bytes=Buffer.from(JSON.stringify(doc,null,2)+'\n')
  assert(bytes.length<370*size)
  put(point+'/'+storeNames[i]+'.next',bytes);return sha(bytes)
 })}
 save(point+'/intent.json',{before,after,attached,recovery,started})
 for(const [uri,b] of bodies)put(data+uri,b)
 stable(before)
 const origin=new AvatarOverwindOrigin({dbPath:originDB})
 let mutation
 try{
  assert.equal(origin.nextSequence(),recovery.seq.seq+1)
  mutation=await origin.commitStoreMutation('avatar',original,out[0],()=>publishSources(point,before,after,origin,recovery.seq))
  assert(mutation.ok&&mutation.events===changed.size)
  const linked=origin.db.prepare('SELECT count(*) n FROM outbox o JOIN heads h ON h.event_id=o.event_id WHERE mutation_id=?').get(mutation.mutationId)
  assert.equal(linked.n,changed.size)
 }finally{origin.close()}
 const [saved,lib]=storeNames.map(k=>json(data+'/'+k))
 for(const item of attached){
  const a=saved.avatars.find(a=>a.id===item.id)
  const asset=a.assets.find(x=>x.id===item.key)
  verifyBinding(normalizeAvatarCard(a),lib,asset)
  assert.equal(digest(data+item.uri),item.sha256)
 }
 stable(after.hashes)
 const receipt={ok:true,...summary,started,finished:now(),actor:'Codex · Avatar Builder sprite import',before,after,mutation,recovery,attached,scope:'Local owner readback. Outbox staged locally. No publication or likeness acceptance.'}
 confirm(point,receipt)
 const reportDir=data+'/merge-reports';fs.mkdirSync(reportDir,{recursive:true})
 save(reportDir+'/sprites-'+plan+'.json',receipt)
 report({ok:true,mode,...summary,recovery,mutation})
}
run().catch(e=>{console.error(JSON.stringify({ok:false,error:e.message.slice(0,300),where:e.stack.split('\n').filter(s=>s.includes('.mjs:')).slice(0,3)}));process.exitCode=1})
