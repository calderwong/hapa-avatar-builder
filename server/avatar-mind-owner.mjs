import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {normalizeAvatarMind} from '../src/domain/avatar.js';

const MAX=8*1024**2+262144;
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
function refused(code){const e=new Error(code);e.code=code;e.statusCode=409;throw e;}

// Explicit private deployment binding. No browser supplied paths, credentials,
// namespace IDs or grants. Missing binding never revives a cut-over legacy Mind.
export class AvatarMindOwner {
  constructor(configPath,{authorize=()=>true}={}){this.configPath=configPath;this.pending=null;this.active=false;this.authorize=authorize;}
  async config(){
    let s;try{s=await stat(this.configPath);}catch(e){if(e.code==='ENOENT')return null;throw e;}
    if(!s.isFile()||s.size>16384||(s.mode&0o077))refused('mind_owner_private_config_required');
    const c=JSON.parse(await readFile(this.configPath,'utf8'));
    if(c.contract!=='hapa.builder-memory-service/v1'||typeof c.avatarId!=='string'||c.namespaceId!==`avatar:${c.avatarId}`)refused('mind_owner_binding_invalid');
    for(const k of ['python','script','db','accessFile'])if(typeof c[k]!=='string'||!path.isAbsolute(c[k]))refused('mind_owner_absolute_owner_path_required');
    if(path.basename(c.script)!=='builder_memory.py')refused('mind_owner_script_mismatch');
    if(!this.authorize())refused('mind_owner_local_access_required');
    return c;
  }
  async call(c,command,request){
    const input=JSON.stringify(request);if(Buffer.byteLength(input)>MAX)refused('mind_owner_request_bound');
    return new Promise((resolve,reject)=>{
      const child=spawn(c.python,['-B',c.script,command,'--access-file',c.accessFile,'--db',c.db],{
        stdio:['pipe','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',PYTHONDONTWRITEBYTECODE:'1'}});
      const chunks=[];let size=0,diagnostic=0,failure=null,killTimer;
      const stop=code=>{if(failure)return;failure=new Error(code);child.kill('SIGTERM');killTimer=setTimeout(()=>child.kill('SIGKILL'),750);};
      const timer=setTimeout(()=>stop(command==='replace'?'mind_owner_outcome_unknown':'mind_owner_timeout'),15000);
      child.stdout.on('data',b=>{size+=b.length;if(size>MAX)stop('mind_owner_output_bound');else chunks.push(b);});
      child.stderr.on('data',b=>{diagnostic+=b.length;if(diagnostic>65536)stop('mind_owner_diagnostic_bound');});
      child.stdin.on('error',()=>{});
      child.on('error',e=>{clearTimeout(timer);clearTimeout(killTimer);reject(e);});
      child.on('close',code=>{clearTimeout(timer);clearTimeout(killTimer);if(failure)return reject(failure);
        try{const r=JSON.parse(Buffer.concat(chunks));if(code!==0||!r.ok||r.contract!=='hapa.builder-memory/v1')refused(r.error?.code||'mind_owner_refused');resolve(r);}catch(e){reject(e);}});
      child.stdin.end(input);
    });
  }
  async snapshot(c){
    // Concurrent reads share one finite owner process; never retain a TTL cache
    // across requests or use failed observation as permission for a restart.
    if(this.pending)return this.pending;
    this.pending=this.call(c,'snapshot',{namespace_id:c.namespaceId,avatar_id:c.avatarId});
    try{return await this.pending;}finally{this.pending=null;}
  }
  async read(store){
    const c=await this.config();
    if(!c){if(store.avatars?.some(a=>a.mindOwner?.owner==='hapa-second-brain'))refused('mind_owner_unavailable');return store;}
    const avatar=store.avatars?.find(a=>a.id===c.avatarId);if(!avatar)refused('mind_owner_avatar_missing');
    const r=await this.snapshot(c);
    return {...store,avatars:store.avatars.map(a=>a.id===c.avatarId?{...a,mind:r.mind,mindOwner:r.owner}:a)};
  }
  async write(store,previous){
    const c=await this.config();
    if(!c){if([...store.avatars||[],...previous.avatars||[]].some(a=>a.mindOwner?.owner==='hapa-second-brain'))refused('mind_owner_unavailable');return store;}
    if(this.active)refused('mind_owner_write_busy');this.active=true;
    try{
      const avatar=store.avatars?.find(a=>a.id===c.avatarId);if(!avatar)refused('canonical_mind_avatar_removal_requires_owner');
      const current=await this.snapshot(c);
      const desired=normalizeAvatarMind(avatar.mind,avatar);
      const actual=normalizeAvatarMind(current.mind,avatar);
      let owner=current.owner;
      if(digest(desired)!==digest(actual)){
        if(avatar.mindOwner?.owner!=='hapa-second-brain'||avatar.mindOwner.avatar_id!==c.avatarId)refused('mind_owner_revision_required');
        const occurred=desired.updatedAt;
        if(!Number.isFinite(Date.parse(occurred)))refused('mind_owner_occurrence_required');
        const operation='builder:'+digest({avatar:c.avatarId,revision:avatar.mindOwner.revision,mind:desired});
        const r=await this.call(c,'replace',{namespace_id:c.namespaceId,avatar_id:c.avatarId,operation_id:operation,
          expected_revision:avatar.mindOwner.revision,mind:desired,occurred_at:occurred});
        owner={...current.owner,revision:r.receipt.owner_revision,projection_digest:r.receipt.projection_digest,receipt_digest:r.receipt.digest};
      }
      avatar.mindOwner=owner;
      // The returned application object stays hydrated. The durable visual card
      // stores only an owner reference, never another authoritative memory copy.
      return {...store,avatars:store.avatars.map(a=>a.id===c.avatarId?{...a,mind:{schemaVersion:actual.schemaVersion,canonicalOwner:'hapa-second-brain'},mindOwner:owner}:a)};
    }finally{this.active=false;}
  }
}
