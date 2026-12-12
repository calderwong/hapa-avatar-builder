// Derived local index only. The native store, media, outbox and signed cards stay read-only.
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import fs from 'node:fs';
import {readFile,stat,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import path from 'node:path';
import {recipe, profile} from '../packages/card-mana/index.js';
import {decoder,maxBytes,measureBytes} from '../packages/card-mana/node.js';
import {loadCardSources,loadExtraCardSources} from './card-mana-sources.mjs';

const version = recipe + ':' + decoder;
const now = () => new Date().toISOString();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
// Fixture and alternate libraries must never retire the canonical identities.
function dbPath(root){
  const overrides=['HAPA_AVATAR_STORE','HAPA_ITEM_STORE','HAPA_SCENE_STORE','HAPA_SONG_STORE','HAPA_TAROT_STORE','HAPA_MEDIA_DIR','HAPA_DEV_PROTO_DB','HAPA_SONG_REGISTRY_DATA','HAPA_SONG_REGISTRY_ROOT']
    .filter(k=>process.env[k]).map(k=>[k,path.resolve(process.env[k])]);
  const file=overrides.length?'alternate-'+hash(JSON.stringify(overrides)).slice(0,20):'index';
  return path.join(root,'data','card-mana',file+'.sqlite');
}
const within = (dir,file) => file.startsWith(path.resolve(dir)+path.sep);
const issue = reason => Object.assign(Error(reason),{reason});
const reasonFor = e => e.reason || ({ENOENT:'file-missing',EACCES:'not-readable',EPERM:'not-readable'})[e.code] || 'source-unreadable';
const stamp = info => [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join(':');
function openIndex(root,write=false) {
  const filename=dbPath(root);
  if(!write && !fs.existsSync(filename)) return null;
  if(write)fs.mkdirSync(path.dirname(filename),{recursive:true,mode:0o700});
  const db=new DatabaseSync(filename,{readOnly:!write});
  db.exec('PRAGMA busy_timeout=5000; PRAGMA temp_store=MEMORY;');
  if(write)db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA max_page_count=32768;
    CREATE TABLE IF NOT EXISTS measures(version TEXT, digest TEXT, bytes INTEGER, result TEXT, at TEXT, ms INTEGER, PRIMARY KEY(version,digest));
    CREATE TABLE IF NOT EXISTS cards(kind TEXT,id TEXT,source TEXT,stamp TEXT,version TEXT,digest TEXT,status TEXT,reason TEXT,at TEXT,run INTEGER,active INTEGER,PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS changes(kind TEXT,id TEXT,source TEXT,version TEXT,digest TEXT,status TEXT,reason TEXT,at TEXT,run INTEGER);
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY,started TEXT,updated TEXT,planned INTEGER,checked INTEGER,measured INTEGER,reused INTEGER,state TEXT,omitted TEXT);
    CREATE INDEX IF NOT EXISTS cards_by_state ON cards(active,status);
    CREATE INDEX IF NOT EXISTS cards_by_digest ON cards(digest);
    CREATE TRIGGER IF NOT EXISTS record_face_insert AFTER INSERT ON cards BEGIN
      INSERT INTO changes VALUES(NEW.kind,NEW.id,NEW.source,NEW.version,NEW.digest,NEW.status,NEW.reason,NEW.at,NEW.run);END;
    CREATE TRIGGER IF NOT EXISTS record_face_update AFTER UPDATE ON cards
       WHEN NEW.source IS NOT OLD.source OR NEW.digest IS NOT OLD.digest OR NEW.status IS NOT OLD.status
        OR NEW.version IS NOT OLD.version OR NEW.reason IS NOT OLD.reason OR NEW.active IS NOT OLD.active BEGIN
      INSERT INTO changes VALUES(NEW.kind,NEW.id,NEW.source,NEW.version,NEW.digest,NEW.status,NEW.reason,NEW.at,NEW.run);END;`);
  return db;
}

function telemetry(db) {
  if(!db)return {total:null,ready:null,unavailable:null,pending:null,error:null,running:false,reason:'not-indexed'};
  const run=db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 1').get();
  const byKind={};
  const totals={total:0,ready:0,unavailable:0,error:0,pending:0,stale:0};
  for(const {kind,status,n} of db.prepare(`SELECT kind,CASE WHEN version<>? THEN 'stale' ELSE status END status,count(*) n
       FROM cards WHERE active=1 GROUP BY 1,2`).all(version)){
    const group=byKind[kind]??={total:0,ready:0,unavailable:0,error:0,pending:0,stale:0};
    group.total+=n;group[status]+=n;totals.total+=n;totals[status]+=n;
  }
  const uniqueImages=db.prepare("SELECT count(distinct digest) n FROM cards WHERE active=1 AND version=? AND status='ready'").get(version).n;
  const running=run?.state==='running' && Date.now()-Date.parse(run.updated)<90000;
  return {...totals,uniqueImages,byKind,updatedAt:run?.updated,running,
    run:run?{...run,omitted:JSON.parse(run.omitted),state:!running&&run.state==='running'?'interrupted':run.state}:null,
    reasons:db.prepare("SELECT reason,count(*) n FROM cards WHERE active=1 AND reason IS NOT NULL GROUP BY reason ORDER BY n DESC").all()};
}

export function getMana(root,kind,id) {
  const db=openIndex(root);
  try {
    const t=telemetry(db);
    if(!kind)return t;
    const row=db?.prepare(`SELECT c.status,c.version,c.reason,c.digest,m.result,m.ms,m.at FROM cards c
      LEFT JOIN measures m ON m.digest=c.digest AND m.version=c.version
      WHERE c.active=1 AND c.kind=? AND c.id=?`).get(kind,id);
    if(!row)return {kind,id,status:t.running?'pending':'unavailable',reason:'not-indexed',telemetry:t};
    if(row.version!==version)return {kind,id,status:'stale',reason:'recipe-changed',telemetry:t};
    if(row.status!=='ready')return {kind,id,status:row.status,reason:row.reason,telemetry:t};
    const data=JSON.parse(row.result);
    return {kind,id,status:'ready',digest:row.digest,analyzedAt:row.at,durationMs:row.ms,
      profile:{...profile(data),format:data.format,decoder:data.decoder},telemetry:t};
  } finally {db?.close();}
}

export function localRoots(root) {
  root=fs.realpathSync(root);
  const home=homedir();
  return [process.env.HAPA_MEDIA_DIR || path.join(root,'data/media'),path.join(root,'public-static'),
    path.join(root,'data/tarot-draw-forge-runs'),
    process.env.HAPA_AVATAR_GENERATED_MEDIA_ROOT || path.join(home,'Library/Application Support/Hapa Avatar Builder/generated-media'),
    path.join(path.dirname(process.env.HAPA_DEV_PROTO_DB || path.join(home,'Library/Application Support/hapa-ag/persistence.db')),'wormhole/card-images'),
    path.join(home,'Desktop/suno-library/playlists'),
    ...[process.env.HAPA_CARD_INPUT_RUNS].filter(Boolean)];
}
// Only follow Builder's curated /media/ links into these specific collections.
// A raw card URI cannot ask for an arbitrary file in the user's home directory.
function linkedArt(file){
  const home=homedir();
  const roots=['Desktop/scroll-site-skill/prototype/assets','Desktop/scroll-site-skill/analysis/full-cross-cohort/frames',
    'comics/Episodes','comics/Dear Papa - Album/card-deck'];
  return roots.some(name=>within(path.join(home,name),file));
}
function allowed(file,dirs){
  return dirs.some(dir=>within(dir,file)) ||
    /^\/Volumes\/[^/]+\/Hapa-Avatar-Builder\/HellWeek\/objects\//.test(file) ||
    /^\d{4}-\d\d-\d\d\/[^/]+\/outputs\/hapa-card-input-standard-app\/runs\//.test(path.relative(path.join(homedir(),'Documents/Codex'),file));
}
async function locate(uri,dirs) {
  if(!uri)throw issue('no-still');
  if(/^data:image\//i.test(uri)){
    if(uri.length>maxBytes*2)throw issue('size-limit');
    const i=uri.indexOf(',');
    if(i<0)throw issue('invalid-data');
    const bytes=/;base64$/i.test(uri.slice(0,i))?Buffer.from(uri.slice(i+1),'base64'):Buffer.from(decodeURIComponent(uri.slice(i+1)));
    if(bytes.length>maxBytes)throw issue('size-limit');
    return {bytes,stamp:hash(bytes)};
  }
  let name;
  if(uri.startsWith('/media/'))name=path.join(dirs[0],decodeURIComponent(uri.split(/[?#]/)[0].slice(7)));
  else if(uri.startsWith('file:'))name=fileURLToPath(uri);
  else if(uri.startsWith('/api/local-file?'))name=new URL(uri,'http://localhost').searchParams.get('path');
  else if(uri.startsWith('/api/')||/^https?:/.test(uri))throw issue('no-local-art');
  else if(uri.startsWith('/Volumes/')||uri.startsWith('/Users/'))name=uri;
  else if(uri.startsWith('/'))name=path.join(dirs[1],decodeURIComponent(uri.split(/[?#]/)[0]));
  if(!name || !path.isAbsolute(name) || !allowed(path.resolve(name),dirs))throw issue('outside-media-roots');
  const file=await realpath(name);
  if(!allowed(file,dirs) && !(uri.startsWith('/media/') && linkedArt(file)))throw issue('outside-media-roots');
  if(file.startsWith('/Volumes/') && (await stat(file)).dev===(await stat('/Volumes')).dev)throw issue('external-unmounted');
  const info=await stat(file,{bigint:true});
  if(!info.isFile())throw issue('not-file');
  if(info.size>maxBytes)throw issue('size-limit');
  return {file,stamp:stamp(info)};
}
export async function measureImage(file) {
  const info=await stat(file);
  if(!info.isFile()||info.size>maxBytes)throw issue('size-limit');
  const bytes=await readFile(file);
  return {digest:hash(bytes),profile:await measureBytes(bytes)};
}

// At most one pending request per lane. A decoder cannot start a new thread.
function makeLane(){
  const worker=new Worker(new URL('./card-mana-worker.mjs',import.meta.url),{
    execArgv:[],env:{PATH:'/usr/bin:/bin',VIPS_CONCURRENCY:'1',HOME:homedir()},workerData:{role:'card-mana-decoder'}
  });
  let failure;
  worker.on('error',e=>{failure=e});
  return {stop:()=>worker.terminate(),decode(bytes){
    if(failure)throw failure;
    return new Promise((resolve,reject)=>{
      function done(f,value){clearTimeout(timer);worker.off('message',success);worker.off('error',fail);worker.off('exit',exit);f(value);}
      const success=m=>done(resolve,m),fail=e=>done(reject,e),exit=()=>fail(Error('Unexpected decoder exit'));
      const timer=setTimeout(()=>fail(Error('Decoder deadline exceeded')),45000);
      worker.once('message',success);worker.once('error',fail);worker.once('exit',exit);
      worker.postMessage(bytes);
    });
  }};
}

export async function catalog(root,options={}) {
  const omitted=[];
  const main=await loadCardSources(root,options);
  const extra=await loadExtraCardSources(root,{...options,onUnavailable:kind=>omitted.push(kind)});
  return {rows:main.concat(extra),omitted};
}
// Compare the selected file, including replacement at the same URI. Keep only
// changed work in the queue. An absent family is never treated as an empty list.
async function unchanged(row,previous,dirs) {
  if(!previous?.active || previous.version!==version || previous.source!==hash(row.uri||'') ||
     previous.status==='pending')return false;
  try{
    const loc=await locate(row.uri,dirs);
    return previous.stamp===loc.stamp;
  }catch(e){return previous.status==='unavailable' && previous.reason===reasonFor(e);}
}
export async function currentFace(root,row) {
  const db=openIndex(root);
  let prev;
  try{prev=db?.prepare('SELECT * FROM cards WHERE kind=? AND id=?').get(row.kind,row.id);}
  finally{db?.close();}
  return unchanged(row,prev,localRoots(root));
}

export async function reconcile(root,rows,kinds){
  const db=openIndex(root),dirs=localRoots(root),before=new Map();
  const key=r=>JSON.stringify([r.kind,r.id]);
  try{
    if(db){
      const select=db.prepare('SELECT * FROM cards WHERE active=1 AND kind=?');
      for(const kind of kinds)for(const r of select.all(kind))before.set(key(r),r);
    }
  }finally{db?.close();}
  const changed=[],seen=new Set();
  for(const r of rows){
    const id=key(r);
    if(!kinds.includes(r.kind) || seen.has(id))throw Error('Invalid card identity');
    seen.add(id);
    if(!await unchanged(r,before.get(id),dirs))changed.push(r);
    before.delete(id);
  }
  if(changed.length || before.size)return scan(root,{rows:changed,kinds:[],removed:[...before.values()]});
}

export async function scan(root,{rows,omitted=[],kinds,removed=[],concurrency=1,onProgress,deadline=Date.now()+3_600_000,force=false}={}) {
  if(rows && !kinds)kinds=[]; // An explicit subset has no authority to retire other records.
  if(!rows)({rows,omitted}=await catalog(root));
  const families=kinds||['avatar','avatar-tarot','item','scene','place','tarot','song','reference','hell-week'].filter(k=>!omitted.includes(k));
  const dirs=localRoots(root);
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>4)throw RangeError('Use 1–4 decoders');
  const db=openIndex(root,true),lanes=[],inFlight=new Map();
  let run,measured=0,reused=0,checked=0,cursor=0,failed=false;
  function tx(fn){ db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;} }
  try{
    const old=db.prepare('SELECT * FROM cards WHERE kind=? AND id=?');
    const exists=db.prepare('SELECT 1 FROM measures WHERE version=? AND digest=?');
    const cache=db.prepare('INSERT OR IGNORE INTO measures VALUES(?,?,?,?,?,?)');
    const put=db.prepare(`INSERT INTO cards VALUES(?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(kind,id) DO UPDATE SET
      source=excluded.source,stamp=excluded.stamp,version=excluded.version,digest=excluded.digest,
      status=excluded.status,reason=excluded.reason,at=excluded.at,run=excluded.run,active=1 WHERE cards.run<=excluded.run`);
    const progress=db.prepare('UPDATE runs SET checked=?,measured=?,reused=?,updated=?,state=? WHERE id=?');
    const keys=new Set();
    const queue=[];
    tx(()=>{
      const latest=db.prepare('SELECT state,updated FROM runs ORDER BY id DESC LIMIT 1').get();
      if(latest?.state==='running' && Date.now()-Date.parse(latest.updated)<90000)throw Error('Another mana scan is active');
      const date=now();
      run=db.prepare('INSERT INTO runs(started,updated,planned,checked,measured,reused,state,omitted) VALUES(?,?,?,0,0,0,?,?)').run(date,date,rows.length,'running',JSON.stringify(omitted)).lastInsertRowid;
      for(const row of rows){
        const key=JSON.stringify([row.kind,row.id]);
        if(keys.has(key))throw Error('Duplicate face identity in '+row.kind);
        keys.add(key);
        const prev=old.get(row.kind,row.id);
        const source=hash(String(row.uri||''));
        if(!prev?.active||source!==prev.source||prev.version!==version||prev.status!=='ready'){
          put.run(row.kind,row.id,source,null,version,null,'pending',null,date,run);
        }
        queue.push({...row,source,prev});
      }
    });
    async function processRow({kind,id,source,uri,prev},lane){
      let reason=null,status='ready',digest=null,signature=null,bytes;
      try{
        const loc=await locate(uri,dirs);
        signature=loc.stamp;
        if(!force && prev?.version===version && prev.source===source && prev.stamp===signature && prev.status==='ready' && exists.get(version,prev.digest)){
          digest=prev.digest;
        } else {
          bytes=loc.bytes||await readFile(loc.file);
          if(loc.file&&stamp(await stat(loc.file,{bigint:true}))!==signature)throw issue('source-changed');
          digest=hash(bytes);
        }
      }catch(e){reason=reasonFor(e);status='unavailable';}
      if(digest){
        if(exists.get(version,digest))reused++;
        else {
          let pending=inFlight.get(digest);
          if(!pending){
            const start=performance.now();
            pending=lane.decode(bytes).then(result=>{
              if(result.profile){
                profile(result.profile);
                cache.run(version,digest,bytes.length,JSON.stringify(result.profile),now(),Math.round(performance.now()-start));
                measured++;
              }
              return result;
            }).finally(()=>inFlight.delete(digest));
            inFlight.set(digest,pending);
          }else reused++;
          const result=await pending;
          if(result.reason){reason=result.reason;status=reason==='image-decode-failed'?'error':'unavailable';}
        }
      }
      checked++;
      tx(()=>{
        put.run(kind,id,source,signature,version,digest,status,reason,now(),run);
        progress.run(checked,measured,reused,now(),'running',run);
      });
      if(checked%500===0)onProgress?.({run,checked,total:rows.length,measured,reused});
    }
    async function work(lane){
      while(!failed&&cursor<queue.length){
        if(Date.now()+50000>=deadline)throw Error('Insufficient time to admit the next image');
        try{await processRow(queue[cursor++],lane);}catch(e){failed=true;throw e;}
      }
    }
    for(let i=0;i<Math.min(queue.length,concurrency);i++)lanes.push(makeLane());
    const jobs=await Promise.allSettled(lanes.map(work));
    const error=jobs.find(job=>job.status==='rejected');
    if(error)throw error.reason;
    tx(()=>{
      const retire=db.prepare("UPDATE cards SET active=0,status='retired',at=?,run=? WHERE active=1 AND kind=? AND run<?");
      const hide=db.prepare("UPDATE cards SET active=0,status='retired',at=?,run=? WHERE active=1 AND kind=? AND id=? AND run=?");
      for(const row of removed)hide.run(now(),run,row.kind,row.id,row.run);
      for(const kind of families)retire.run(now(),run,kind,run);
      progress.run(checked,measured,reused,now(),omitted.length?'partial':'finished',run);
    });
    return telemetry(db);
  }catch(err){
    if(run)db.prepare("UPDATE runs SET state='interrupted',updated=? WHERE id=?").run(now(),run);
    throw err;
  }finally{
    await Promise.allSettled(lanes.map(lane=>lane.stop()));
    db.close();
  }
}

// A single consistent snapshot for crafting, game engines and other consumers.
// Occurrences retain their own keys. Each distinct measured image travels once.
export function exportMana(root){
  const db=openIndex(root);
  if(!db)throw Error('No mana index');
  try{
    db.exec('BEGIN');
    const summary=telemetry(db);
    const cards=[],images={};
    const measure=db.prepare('SELECT result,at FROM measures WHERE version=? AND digest=?');
    for(const entry of db.prepare('SELECT kind,id,status,reason,version,digest FROM cards WHERE active=1 ORDER BY kind,id').iterate()){
      const {kind,id,status,reason,digest}=entry;
      if(entry.version!==version){cards.push({kind,id,status:'stale',reason:'recipe-changed'});continue;}
      if(status!=='ready'){cards.push({kind,id,status,reason});continue;}
      if(!/^[0-9a-f]{64}$/.test(digest))throw Error('Invalid source digest');
      if(!images[digest]){
        const row=measure.get(version,digest);
        const data=JSON.parse(row.result);
        images[digest]={analyzedAt:row.at,profile:{...profile(data),decoder:data.decoder,format:data.format}};
      }
      cards.push({kind,id,status,digest});
    }
    return {schema:'hapa.card-mana-library/v1',recipe,decoder,summary,cards,images};
  }finally{db.close();}
}
