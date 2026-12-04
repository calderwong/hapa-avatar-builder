import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const scheme='hapa.audio-atlas.research-receipt.v1';
const items={
 'tune-studio':{purpose:'sung word and syllable timing',mechanism:'forced alignment and syllable-onset evidence',scope:'noncommercial-research',source:'https://huggingface.co/tuneperfect/tunestudio-aligner',kinds:['word','syllable']},
 nemotron3:{purpose:'recording-local speaker diarization',mechanism:'Core ML segmentation',scope:'evaluation',source:'https://arxiv.org/abs/2611.12246',kinds:['speaker-activity']},
 'beat-this-live':{purpose:'causal beat and downbeat prediction',mechanism:'streaming rhythm inference',scope:'evaluation',source:'https://github.com/CPJKU/beat_this_live',kinds:['beat','downbeat']},
 'demucs-mlx':{purpose:'native stem separation',mechanism:'MLX separation and stem artifact checks',scope:'evaluation',source:'https://pypi.org/project/demucs-mlx/1.6.1/',kinds:['stem']},
 utmost:{purpose:'perceived vocal expression in synthesized speech',mechanism:'speech-synthesis quality and expression estimates',scope:'noncommercial-research',source:'https://arxiv.org/abs/2612.00824',kinds:['perceived-expression']},
};
export const catalog=Object.freeze(Object.fromEntries(Object.entries(items).map(([k,v])=>[k,Object.freeze({...v,kinds:Object.freeze(v.kinds)})])));
const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>isObj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const label=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/.test(x);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x);
const integer=(x,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const finite=(x,min=0,max=Number.MAX_VALUE)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const demand=(condition,code)=>{if(!condition)throw new Error(code)};
const levels=['not-run','fixture-only','real-inference','blocked'];
const evidence=['synthetic','public-attributed','owner-authorized'];
const observationKeys=['id','kind','start_sample','end_sample','payload'];
function checkPayload(o){
 const p=o.payload;
 switch(o.kind){
  case 'syllable': return exact(p,['text','word_id','uncertainty_samples']) && label(p.text) && id(p.word_id) && (p.uncertainty_samples===null || integer(p.uncertainty_samples,0));
  case 'word': return (exact(p,['text','uncertainty_samples'])||(exact(p,['text','uncertainty_samples','basis'])&&p.basis==='syllable-hull'))&&label(p.text)&&(p.uncertainty_samples===null || integer(p.uncertainty_samples,0));
  case 'speaker-activity': return exact(p,['speaker_id'])&&typeof p.speaker_id==='string'&&/^speaker-[0-9]{1,3}$/.test(p.speaker_id);
  case 'beat':
  case 'downbeat':return (exact(p,['mode','lookahead_samples'])||(exact(p,['mode','lookahead_samples','observed_through_sample'])&&integer(p.observed_through_sample,1)))&&['causal','offline'].includes(p.mode)&&integer(p.lookahead_samples,0)&&(p.mode!=='causal'||p.lookahead_samples===0);
  case 'stem': return exact(p,['role','artifact_sha256','sample_rate','sample_count'])&&id(p.role)&&sha(p.artifact_sha256)&&integer(p.sample_rate,1,768000)&&integer(p.sample_count,1);
  case 'perceived-expression':{
   const cats=['Angry','Happy','Neutral','Sad','Surprise'];
   return exact(p,['valence','arousal','dominance','condition','meaning','scale','conditioning','quality_mos','category_probabilities','requested_expression','similarity_mos'])&&
    ['valence','arousal','dominance'].every(k=>p[k]===null||finite(p[k],1,5))&&p.scale==='1-to-5'&&
    p.condition==='synthetic-speech'&&p.meaning==='model-estimated-perception'&&exact(p.conditioning,['label','source'])&&cats.includes(p.conditioning.label)&&
    exact(p.category_probabilities,cats)&&cats.every(k=>finite(p.category_probabilities[k],0,1))&&finite(p.quality_mos,1,5)&&
    (p.requested_expression===null?p.similarity_mos===null&&p.conditioning.source==='predicted_from_audio':
     cats.includes(p.requested_expression)&&finite(p.similarity_mos,1,5)&&p.conditioning.source==='requested_by_operator'&&p.conditioning.label===p.requested_expression);
  }
  default:return false;
 }
}
export function validateResearchReceipt(r){
 demand(exact(r,['schema','candidate_id','execution','audio','provenance','evaluation','observations'])&&r.schema===scheme,'research_receipt_schema');
 const c=Object.hasOwn(catalog,r.candidate_id)?catalog[r.candidate_id]:null;demand(c,'research_candidate_unknown');
 demand(levels.includes(r.execution),'research_execution_unknown');
 const a=r.audio,p=r.provenance,e=r.evaluation;
 demand(exact(a,['sha256','sample_rate','sample_count','source_kind'])&&sha(a.sha256)&&integer(a.sample_rate,1,768000)&&integer(a.sample_count,1)&&evidence.includes(a.source_kind),'research_audio_identity');
 demand(exact(p,['model','revision','runtime','runtime_version','raw_receipt_sha256'])&&[p.model,p.revision,p.runtime,p.runtime_version].every(label)&&sha(p.raw_receipt_sha256),'research_provenance');
 demand(exact(e,['wall_ms','notes','human_references','accepted'])&&(e.wall_ms===null||finite(e.wall_ms))&&typeof e.notes==='string'&&e.notes.length<=2000&&integer(e.human_references,0,1000000)&&e.accepted===false,'research_evaluation');
 demand(r.execution!=='real-inference'||(finite(e.wall_ms)&&e.wall_ms>0),'research_execution_time');
 demand(Array.isArray(r.observations)&&r.observations.length<=25000,'research_observation_limit');
 demand(!['blocked','not-run'].includes(r.execution)||r.observations.length===0,'research_unexecuted_claim');
 const known=new Set();
 for(const o of r.observations){
  demand(exact(o,observationKeys)&&id(o.id)&&!known.has(o.id)&&c.kinds.includes(o.kind),'research_observation_shape');
  known.add(o.id);
  const instant=o.kind==='beat'||o.kind==='downbeat';
  demand(integer(o.start_sample,0,a.sample_count-1)&&integer(o.end_sample,o.start_sample,a.sample_count)&&((o.end_sample===o.start_sample)===instant),'research_sample_span');
  demand(checkPayload(o),'research_observation_payload');
  if(o.payload.observed_through_sample!==undefined)demand(o.payload.observed_through_sample<=a.sample_count,'research_live_frontier');
 }
 const word=new Map(r.observations.filter(o=>o.kind==='word').map(o=>[o.id,o]));
 for(const o of r.observations.filter(o=>o.kind==='syllable')){
  const w=word.get(o.payload.word_id);
  demand(w&&w.start_sample<=o.start_sample&&w.end_sample>=o.end_sample,'research_syllable_word_scope');
 }
 return {schema:scheme,candidate_id:r.candidate_id,scope:c.scope,execution:r.execution,observations:r.observations.length,
  source_sha256:a.sha256,raw_receipt_sha256:p.raw_receipt_sha256,model:p.model,revision:p.revision,runtime:p.runtime,
  realtime_factor:e.wall_ms>0?(a.sample_count/a.sample_rate)*1000/e.wall_ms:null,
  human_references:e.human_references,accepted:false,atlas_imported:false};
}
export function readResearchJSON(file){
 const st=fs.statSync(file);demand(st.isFile()&&st.size<=8*1024*1024,'research_json_size');
 return JSON.parse(fs.readFileSync(file,'utf8'));
}
export async function hashBoundLocal(file,maxBytes){
 const u=String(file);demand(path.isAbsolute(u)&&!u.includes('\0'),'research_local_file_required');
 const fd=await fs.promises.open(u,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const before=await fd.stat();demand(before.isFile()&&before.size>0&&before.size<=maxBytes,'research_file_size');
  const digest=createHash('sha256');let length=0;
  for await(const chunk of fd.createReadStream({autoClose:false})){length+=chunk.length;demand(length<=maxBytes,'research_file_size');digest.update(chunk);}
  const after=await fd.stat();
  demand(length===before.size&&after.size===before.size&&after.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs,'research_file_changed');
  return digest.digest('hex');
 }finally{await fd.close();}
}
export async function verifyResearchReceipt(saved,{audio,raw}){
 const result=validateResearchReceipt(saved);
 demand(await hashBoundLocal(audio,1024*1024*1024)===result.source_sha256,'research_audio_hash_mismatch');
 demand(await hashBoundLocal(raw,64*1024*1024)===result.raw_receipt_sha256,'research_raw_hash_mismatch');
 return {...result,source_bytes_verified:true,raw_receipt_bytes_verified:true};
}
