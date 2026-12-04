import fs from 'node:fs';
import {scheme,readResearchJSON,verifyResearchReceipt,hashBoundLocal} from './audio-atlas-research.mjs';

const need=(b,code)=>{if(!b)throw Error(code)};
const rates=Object.freeze([8000,11025,12000,16000,22050,24000,32000,44100,48000,88200,96000,176400,192000]);
function waveHeader(audio){
 const fd=fs.openSync(audio,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const header=Buffer.alloc(12), st=fs.fstatSync(fd), max=1024*1024*1024;
  need(st.isFile()&&st.size>=44&&st.size<=max&&fs.readSync(fd,header,0,12,0)===12,'research_wave_header');
  need(header.subarray(0,4).toString()==='RIFF'&&header.subarray(8,12).toString()==='WAVE','research_wave_riff');
  need(header.readUInt32LE(4)+8===st.size,'research_wave_size');
  const chunk=Buffer.alloc(8);let pos=12,fmt=null,dlen=null,scanned=0;
  while(pos+8<=st.size&&scanned++<128){
   need(fs.readSync(fd,chunk,0,8,pos)===8,'research_wave_chunk');
   const len=chunk.readUInt32LE(4), key=chunk.subarray(0,4).toString(),next=pos+8+len+(len&1);
   need(next<=st.size,'research_wave_chunk');
   if(key==='fmt '){
    need(!fmt&&len>=16,'research_wave_format');
    const v=Buffer.alloc(16);need(fs.readSync(fd,v,0,16,pos+8)===16,'research_wave_format');
    const format=v.readUInt16LE(),channels=v.readUInt16LE(2),rate=v.readUInt32LE(4),align=v.readUInt16LE(12),width=v.readUInt16LE(14);
    need(format===1&&[1,2].includes(channels)&&[16,24,32].includes(width)&&rates.includes(rate)&&align===channels*width/8,'research_wave_pcm');
    fmt={rate,align};
   }
   if(key==='data'){need(dlen===null,'research_wave_multiple_data');dlen=len;}
   pos=next;
  }
  need(fmt&&dlen&&dlen%fmt.align===0&&pos===st.size,'research_wave_invalid');
  return {sample_rate:fmt.rate,sample_count:dlen/fmt.align};
 }finally{fs.closeSync(fd)}
}
const span=(id,kind,start_sample,end_sample,payload)=>({id,kind,start_sample,end_sample,payload});
function align(x,a){
 need(x.contract==='hapa.audio-atlas.research-alignment/v1'&&x.backend==='tune'&&x.provenance?.source_audio_hash===a.sha256&&Array.isArray(x.rows)&&x.rows.length<=8000,'research_alignment_raw');
 const p=x.provenance;const words=new Map(),syllables=[];
 const sample=ms=>Math.round(ms*a.sample_rate/1000);
 for(const row of x.rows){
  need(row.type==='syllable'&&row.provenance?.source_audio_hash===a.sha256&&row.provenance?.model_revision===p.model_revision&&row.estimated===true,'research_alignment_row');
  if(row.start_ms===null||row.end_ms===null)continue;
  need(typeof row.start_ms==='number'&&typeof row.end_ms==='number'&&row.start_ms<row.end_ms,'research_alignment_interval');
  const s=sample(row.start_ms),e=sample(row.end_ms);
  const old=words.get(row.word_id)??{s,e,parts:[]};
  old.s=Math.min(s,old.s);old.e=Math.max(e,old.e);old.parts.push({s,text:row.text});words.set(row.word_id,old);
  syllables.push(span(row.id,'syllable',s,e,{text:row.text,word_id:row.word_id,uncertainty_samples:null}));
 }
 const out=[...words].map(([id,{s,e,parts}])=>span(id,'word',s,e,{text:parts.sort((a,b)=>a.s-b.s).map(o=>o.text).join(''),uncertainty_samples:null,basis:'syllable-hull'})).concat(syllables);
 return {provenance:{model:p.model,revision:p.model_revision,runtime:p.provider,runtime_version:p.runtime},
  evaluation:{wall_ms:(x.inference_times_s?.[0]??NaN)*1000,human_references:0,notes:'First inference only; same source clock. Word spans are derived from syllable hulls, not independently predicted. Quality is not qualified.'},observations:out};
}
function demucs(x,a){
 need(x.schema==='hapa.audio_atlas.generated_stems.v1'&&x.status==='verified_generated_view'&&x.input?.sha256===a.sha256&&x.input.frames===a.sample_count&&x.input.sample_rate_hz===a.sample_rate&&x.replaces_original===false&&x.promotion==='none'&&x.default_enabled===false,'research_demucs_raw');
 const m=x.model;
 need(Array.isArray(x.artifacts)&&[4,6].includes(x.artifacts.length)&&new Set(x.artifacts.map(o=>o.label)).size===x.artifacts.length,'research_demucs_artifacts');
 need(x.source_map?.zero_offset_samples===0&&x.source_map.source_clock_hz===a.sample_rate,'research_demucs_clock');
 return {provenance:{model:m.id,revision:m.weights_revision,runtime:'Apple Metal MLX',runtime_version:'demucs-mlx '+m.runtime['demucs-mlx']+'; mlx '+m.runtime.mlx},
  evaluation:{wall_ms:x.telemetry.runs[0].pipeline_seconds*1000,human_references:0,notes:'First decode/inference/encode pipeline; derived views only. Exact output PCM readback is not quality or stem-to-master delay qualification.'},
  observations:x.artifacts.map(o=>{
   need(o.sample_equal_readback===true&&o.role==='generated_stem','research_demucs_artifact_unverified');
   return span('stem-'+o.label,'stem',0,a.sample_count,{role:o.label,artifact_sha256:o.sha256,sample_rate:o.sample_rate_hz,sample_count:o.frames});
  })};
}
function nemotron(x,a){
 need(x.schema==='hapa.audio.atlas.watcher.diarization.v1'&&x.source_audio_sha256===a.sha256&&x.frame_ms===10&&
  Math.abs(x.duration_ms-a.sample_count*1000/a.sample_rate)<=2&&x.passes?.[0]?.index===0,'research_diarization_raw');
 const s=x.passes[0];need(Array.isArray(s.segments)&&s.segments.length<=8000,'research_diarization_segments');
 const t=ms=>Math.round(ms*a.sample_rate/1000);
 return {provenance:{model:x.model,revision:x.model_revision,runtime:x.runtime,runtime_version:x.runtime_revision},
  evaluation:{wall_ms:s.inference_seconds*1000,human_references:0,notes:'First inference pass. Requested compute units do not establish actual accelerator placement. Speaker labels are recording-local only.'},
  observations:s.segments.map((o,i)=>{
   need(Number.isInteger(o.start_ms)&&Number.isInteger(o.end_ms)&&o.start_ms>=0&&o.end_ms<=x.duration_ms,'research_diarization_time');
   return span('anonymous-segment-'+i,'speaker-activity',t(o.start_ms),Math.min(a.sample_count,t(o.end_ms)),{speaker_id:o.speaker});
  })};
}
function rhythm(x,a){
 need(x.schema==='hapa.audio_atlas.rhythm_live_experiment/v1'&&x.source_sha256===a.sha256&&x.sample_rate===a.sample_rate&&
  Math.abs(x.duration_s*a.sample_rate-a.sample_count)<1&&x.frontier_only_pcm===true&&x.prefix_equivalence?.event_equal===true&&
  x.prefix_equivalence?.max_abs_logit_delta<=1e-6,'research_live_raw');
 need(Array.isArray(x.events)&&x.events.length<=20000,'research_live_events');
 return {provenance:{model:x.backend,revision:x.provenance.upstream_rev,runtime:'PyTorch CPU',runtime_version:x.runtime.torch},
  evaluation:{wall_ms:x.replay_wall_s*1000,human_references:0,notes:'Unpaced causal file replay. Arrival frontier is recorded; estimated scheduling is not microphone or output-device latency.'},
  observations:x.events.map((o,i)=>{
   need(Number.isSafeInteger(o.observed_through_sample)&&o.observed_through_sample>0&&o.observed_through_sample<=a.sample_count,'research_live_frontier');
   return span('rhythm-'+i,o.kind,o.sample,o.sample,{mode:'causal',lookahead_samples:0,observed_through_sample:o.observed_through_sample});
  })};
}
function utmost(x,a){
 need(x.schema==='hapa.audio-atlas.perceived-vocal-expression/v1'&&x.scope==='isolated_non_commercial_research'&&
  x.no_upload===true&&x.authoritative_atlas_write===false&&x.input_unit==='one_synthesized_utterance_per_audio_file'&&
  a.source_kind==='synthetic'&&Array.isArray(x.records),'research_expression_raw');
 const matching=x.records.filter(r=>r.source_audio_sha256===a.sha256&&r.original_sample_rate===a.sample_rate);
 need(matching.length>0,'research_expression_audio');
 const pass=matching.find(r=>r.warm===true)??matching[0], o=pass.output;
 need(pass.start_ms===0&&Math.abs(pass.audio_seconds*a.sample_rate-a.sample_count)<1,'research_expression_time');
 return {provenance:{model:x.candidate,revision:x.weights_revision,runtime:'PyTorch '+x.device,runtime_version:x.torch},
  evaluation:{wall_ms:pass.wall_seconds*1000,human_references:0,notes:'One synthesized utterance. Scores describe estimated listener perception, with the raw conditioning explicitly retained.'},
  observations:[span('perceived-expression-0','perceived-expression',0,a.sample_count,
   {valence:o.perceived_vad_1_to_5.valence,arousal:o.perceived_vad_1_to_5.arousal,dominance:o.perceived_vad_1_to_5.dominance,
    condition:'synthetic-speech',meaning:'model-estimated-perception',scale:'1-to-5',conditioning:o.expression_conditioning,
    quality_mos:o.quality_mos_1_to_5,category_probabilities:o.perceived_category_probabilities,
    requested_expression:o.requested_expression,similarity_mos:o.similarity_to_requested_expression_mos_1_to_5})]};
}
export async function normalizeResearchReceipt(candidate,{audio,raw,sourceKind}){
 const adapt={'tune-studio':align,'demucs-mlx':demucs,nemotron3:nemotron,'beat-this-live':rhythm,utmost};
 need(Object.hasOwn(adapt,candidate),'research_raw_adapter_unavailable');
 const audioSha=await hashBoundLocal(audio,1024*1024*1024);
 const rawSha=await hashBoundLocal(raw,8*1024*1024);
 const identity={...waveHeader(audio),sha256:audioSha,source_kind:sourceKind};
 const data=adapt[candidate](readResearchJSON(raw),identity);
 const r={schema:scheme,candidate_id:candidate,execution:'real-inference',audio:identity,
  provenance:{...data.provenance,raw_receipt_sha256:rawSha},evaluation:{...data.evaluation,accepted:false},observations:data.observations};
 await verifyResearchReceipt(r,{audio,raw});
 return r;
}
