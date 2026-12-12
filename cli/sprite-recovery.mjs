// Avatar Builder media + card metadata rollback. No network, no workers launched.
// SQLite online backup shares origin's committed snapshot including WAL.
// Existing objects remain in place. Only immutable digest references are retained.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {gzipSync,gunzipSync} from 'node:zlib'
import {DatabaseSync,backup} from 'node:sqlite'
export const data=path.resolve(import.meta.dirname,'../data')
export const originDB=data+'/overwind/origin-outbox.sqlite3'
export const storeNames=['avatar-store.json','media-library.json']
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export const read=f=>fs.readFileSync(f)
export const json=f=>JSON.parse(read(f))
const cap=1024**2,deadline=Date.now()+300000
const buffer=Buffer.allocUnsafe(2*cap)
export function digest(f){
 const h=createHash('sha256'),fd=fs.openSync(f,'r')
 try{
  for(let len;(len=fs.readSync(fd,buffer,0,buffer.length,null));)h.update(buffer.subarray(0,len))
  return h.digest('hex')
 }finally{fs.closeSync(fd)}
}
export function put(f,b){
 fs.writeFileSync(f,b,{mode:0o600,flag:'wx',flush:true})
 assert.equal(digest(f),sha(b))
}
export function save(p,o){put(p,JSON.stringify(o)+'\n')}
function promote(p,dest){
 fs.renameSync(p,dest)
 const dir=fs.openSync(path.dirname(dest),'r')
 try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
}
function resolve(uri){
 if(uri.startsWith('/media/')){
  const file=path.resolve(data,uri.slice(1));assert(file.startsWith(data+'/media/'));return file
 }
 assert(uri.startsWith('/api/local-file?path='))
 const p=new URL(uri,'http://localhost').searchParams.get('path')
 assert(path.isAbsolute(p));return p
}
function statKey(file){
 const s=fs.statSync(file,{bigint:true})
 assert(s.isFile());return [s.dev,s.ino,s.size,s.mtimeNs].join('-')
}
function dbCheck(db){
 assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok')
 assert.equal(db.prepare("SELECT count(*) n FROM mutations WHERE state!='committed'").get().n,0,'unsettled owner mutation')
 return db.prepare('SELECT count(*) n,max(origin_sequence) seq FROM outbox').get()
}
export const dir=data+'/backups/avatar-game-sprites'
export function begin(run){
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const candidate=dir+'/pending'
 assert(!fs.existsSync(dir+'/cleanup.json')&&!fs.existsSync(dir+'/select.json'),'Finish earlier retention before a fresh import')
 if(fs.existsSync(dir+'/retained.json')){
  const last=retained()
  verifyRecovery(last)
  assert(!fs.existsSync(last+'/pin'),'Retained point pinned')
  assert(fs.readdirSync(last).every(n=>owned.includes(n)),'Unknown earlier payload or pin')
 }
 // mkdir is the exclusion and persistent stop. Never retry an ambiguous write.
 fs.mkdirSync(candidate,{mode:0o700})
 save(candidate+'/start.json',{run,at:new Date().toISOString()})
 return candidate
}
export function stable(hashes){
 storeNames.forEach((name,i)=>assert.equal(digest(data+'/'+name),hashes[i],'Owner changed '+name))
}
export async function capture(point,before,stores){
 const [cards,lib]=stores
 const refs=new Set(),add=uri=>{if(uri)refs.add(uri)}
 for(const a of cards.avatars)for(const b of a.assets){add(b.uri);add(b.metadata?.thumbnailUri)}
 for(const r of lib.records){add(r.uri);add(r.thumbnailUri)}
 const objects={},byStat=new Map()
 for(const uri of refs){
  assert(Date.now()<deadline,'recovery budget')
  const f=resolve(uri),s=statKey(f)
  if(!byStat.has(s))byStat.set(s,digest(f))
  assert.equal(statKey(f),s)
  objects[uri]={key:s,sha256:byStat.get(s)}
  if(byStat.size%2500===0)console.error('Recovery refs',byStat.size)
 }
 for(const [i,name] of storeNames.entries()){
  const bytes=read(data+'/'+name)
  assert.equal(sha(bytes),before[i])
  const compressed=gzipSync(bytes,{level:1})
  assert(compressed.length<90*cap)
  put(point+'/'+name+'.gz',compressed)
 }
 const db=new DatabaseSync(originDB,{readOnly:true})
 let seq
 try{
  assert(db.prepare('PRAGMA page_count').get().page_count*db.prepare('PRAGMA page_size').get().page_size<384*cap)
  seq=dbCheck(db)
  const v=db.prepare('PRAGMA data_version').get().data_version
  await backup(db,point+'/origin.db',{rate:4096})
  assert.equal(db.prepare('PRAGMA data_version').get().data_version,v)
 }finally{db.close()}
 const manifest={schema:'hapa.avatar-sprite-rollback.v1',before,objects,seq,origin:digest(point+'/origin.db'),
  versions:['src/domain/avatar.js','src/domain/mediaRelationshipSync.js','server/avatar-overwind-origin.mjs','cli/attach-sprite-atlases.mjs','cli/sprite-recovery.mjs'].map(f=>[f,digest(path.resolve(data,'..',f))])}
 save(point+'/preimage.json',manifest)
 verifyRecovery(point)
 stable(before)
 return {refs:refs.size,seq,manifest:digest(point+'/preimage.json')}
}
export function verifyRecovery(point,rehash=false){
 const m=json(point+'/preimage.json')
 for(const [i,name] of storeNames.entries()){
  const doc=gunzipSync(read(point+'/'+name+'.gz'),{maxOutputLength:384*cap})
  assert.equal(sha(doc),m.before[i])
  assert(Array.isArray(JSON.parse(doc)[i?'records':'avatars']))
 }
 assert.equal(digest(point+'/origin.db'),m.origin)
 const db=new DatabaseSync(point+'/origin.db',{readOnly:true})
 try{assert.deepEqual({...dbCheck(db)},m.seq)}finally{db.close()}
 for(const [uri,meta] of Object.entries(m.objects)){
  const f=resolve(uri)
  if(rehash||statKey(f)!==meta.key)assert.equal(digest(f),meta.sha256)
 }
 return m.before
}
export function publishSources(point,before,after,origin,seq){
 assert.equal(origin.nextSequence(),seq.seq+1+after.events,'Unexpected origin change')
 stable(before)
 for(const i of [1,0]){
  const name=storeNames[i]
  assert.equal(digest(point+'/'+name+'.next'),after.hashes[i])
  assert.equal(digest(data+'/'+name),before[i])
  promote(point+'/'+name+'.next',data+'/'+name)
 }
 stable(after.hashes)
}
// Retire only a previous generation of this exact writer after the new
// verified recovery point was promoted. All live media remain referenced.
const owned=['avatar-store.json.gz','media-library.json.gz','origin.db','origin.db-shm','origin.db-wal','intent.json','start.json','preimage.json','confirmed.json']
export function finishRetention(){
 const current=retained()
 const work=dir+'/cleanup.json'
 const {next,previous}=json(work)
 assert.equal(path.basename(current),next)
 assert(!fs.existsSync(dir+'/pending'))
 if(previous){
  assert(/^generation-[a-f0-9]{64}$/.test(previous)&&previous!==next)
  const old=dir+'/'+previous
  if(fs.existsSync(old)){
   const names=fs.readdirSync(old)
   assert(names.every(n=>owned.includes(n)&&fs.lstatSync(old+'/'+n).isFile()),'unrecognized payload or pin')
   // These files are exclusively owned rollback bytes. No reference targets.
   for(const n of names)fs.unlinkSync(old+'/'+n)
   fs.rmdirSync(old)
  }
 }
 promote(work,dir+'/retirement-'+next+'.json')
}
export function confirm(point,receipt){
 const target=dir+'/generation-'+receipt.run_id
 save(point+'/confirmed.json',receipt)
 const retained=dir+'/retained.json'
 const previous=fs.existsSync(retained)?json(retained):null
 save(dir+'/cleanup.json',{next:path.basename(target),previous:previous?.generation||null})
 fs.renameSync(point,target)
 save(dir+'/select.json',{generation:path.basename(target),confirmed:digest(target+'/confirmed.json')})
 promote(dir+'/select.json',retained)
 finishRetention()
}
export function retained(){
 const ref=json(dir+'/retained.json')
 assert(/^generation-[a-f0-9]{64}$/.test(ref.generation))
 const p=dir+'/'+ref.generation
 assert.equal(digest(p+'/confirmed.json'),ref.confirmed)
 return p
}
