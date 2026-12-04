import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { catalog,scheme,validateResearchReceipt,verifyResearchReceipt } from '../server/audio-atlas-research.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const sample=(name='nemotron3')=>({
 schema:scheme,candidate_id:name,execution:'fixture-only',
 audio:{sha256:sha('fixture source'),sample_rate:16000,sample_count:32000,source_kind:'synthetic'},
 provenance:{model:'fixture',revision:'test-fixture',runtime:'node',runtime_version:'test',raw_receipt_sha256:sha('fixture result')},
 evaluation:{wall_ms:40,notes:'synthetic',human_references:0,accepted:false},
 observations:[],
});
const span=(kind,payload,start_sample=0,end_sample=32000,id='obs')=>({id,kind,payload,start_sample,end_sample});
test('catalog enumerates the five candidates, with noncommercial scope isolated',()=>{
 assert.equal(Object.keys(catalog).length,5);
 assert.equal(catalog['tune-studio'].scope,'noncommercial-research');
 assert.equal(catalog.utmost.scope,'noncommercial-research');
 assert.equal(catalog.nemotron3.scope,'evaluation');
});
test('speaker activity is recording-local and can overlap',()=>{
 const data=sample();data.observations=[span('speaker-activity',{speaker_id:'speaker-0'}),span('speaker-activity',{speaker_id:'speaker-1'},30,100,'obs-1')];
 assert.equal(validateResearchReceipt(data).observations,2);
 data.observations[0].payload.speaker_id='a person';
 assert.throws(()=>validateResearchReceipt(data),/research_observation_payload/);
});
test('source sample bounds, unexecuted results and auto-accept fail closed',()=>{
 const data=sample();data.observations=[span('speaker-activity',{speaker_id:'speaker-0'},0,32001)];
 assert.throws(()=>validateResearchReceipt(data),/research_sample_span/);
 data.observations[0].end_sample=32000; data.execution='blocked';
 assert.throws(()=>validateResearchReceipt(data),/research_unexecuted_claim/);
 data.execution='fixture-only';data.evaluation.accepted=true;
 assert.throws(()=>validateResearchReceipt(data),/research_evaluation/);
 data.evaluation.accepted=false;data.execution='real-inference';data.evaluation.wall_ms=null;
 assert.throws(()=>validateResearchReceipt(data),/research_execution_time/);
});
test('sung timing must keep the original word link within its source clock',()=>{
 const data=sample('tune-studio');data.observations=[span('word',{text:'color',uncertainty_samples:null},10,300,'w1'),span('syllable',{text:'col',word_id:'w1',uncertainty_samples:null},12,200,'s1')];
 assert.equal(validateResearchReceipt(data).observations,2);data.observations[1].start_sample=8;
 assert.throws(()=>validateResearchReceipt(data),/research_syllable_word_scope/);
});
test('causal rhythm cannot claim lookahead; terminal instant is not playable',()=>{
 const data=sample('beat-this-live');data.observations=[span('downbeat',{mode:'causal',lookahead_samples:0},31999,31999)];
 assert.equal(validateResearchReceipt(data).observations,1);
 data.observations[0].payload.lookahead_samples=160;
 assert.throws(()=>validateResearchReceipt(data),/research_observation_payload/);
 data.observations[0].start_sample=data.observations[0].end_sample=32000;
 assert.throws(()=>validateResearchReceipt(data),/research_sample_span/);
});
test('synthetic expression is never an emotion fact about a person',()=>{
 const data=sample('utmost');data.observations=[span('perceived-expression',{valence:3.2,arousal:null,dominance:2.8,condition:'synthetic-speech',meaning:'model-estimated-perception',scale:'1-to-5',conditioning:{label:'Neutral',source:'predicted_from_audio'},quality_mos:3.4,category_probabilities:{Angry:0.3,Happy:0.3,Neutral:0.5,Sad:0.1,Surprise:0.2},requested_expression:null,similarity_mos:null})];
 assert.equal(validateResearchReceipt(data).observations,1);
 data.observations[0].payload.meaning='speaker-feelings';
 assert.throws(()=>validateResearchReceipt(data),/research_observation_payload/);
});
test('stem artifact identity is a source-bound candidate, not master promotion',()=>{
 const data=sample('demucs-mlx');data.observations=[span('stem',{role:'vocals',artifact_sha256:sha('stem'),sample_rate:44100,sample_count:88200})];
 const v=validateResearchReceipt(data);assert.equal(v.atlas_imported,false);assert.equal(v.accepted,false);
 data.observations[0].payload.artifact_sha256='not-a-sha';
 assert.throws(()=>validateResearchReceipt(data),/research_observation_payload/);
});
test('read-only CLI binds exact source and raw receipt; substitution and symlinks rejected',async()=>{
 const d=await mkdtemp(join(tmpdir(),'atlas-research-'));
 try{
  const audio=join(d,'source'),raw=join(d,'raw'),manifest=join(d,'receipt.json');
  await writeFile(audio,'fixture source');await writeFile(raw,'fixture result');await writeFile(manifest,JSON.stringify(sample()));
  const result=JSON.parse(execFileSync(process.execPath,['cli/audio-atlas.mjs','research','verify',manifest,'--audio='+audio,'--raw='+raw],{encoding:'utf8'}));
  assert.equal(result.data.raw_receipt_bytes_verified,true);
  const other=join(d,'source-link');await symlink(audio,other);
  await assert.rejects(verifyResearchReceipt(sample(),{audio:other,raw}));
  await writeFile(raw,'substituted');
  await assert.rejects(verifyResearchReceipt(sample(),{audio,raw}),/research_raw_hash_mismatch/);
  await writeFile(audio,'changed');
  await assert.rejects(verifyResearchReceipt(sample(),{audio,raw}),/research_audio_hash_mismatch/);
 }finally{await rm(d,{recursive:true,force:true})}
});

function pcm16(frames){
 const b=Buffer.alloc(44+frames*2);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*2,40);return b;
}
test('normalize binds raw Tune output to the exact PCM clock without inventing a word measurement',async()=>{
 const d=await mkdtemp(join(tmpdir(),'atlas-research-raw-'));
 try{
  const f=join(d,'source.wav'),raw=join(d,'raw.json'),audio=pcm16(16000);
  const provenance={source_audio_hash:sha(audio),model_revision:'synthetic-1',model:'test',runtime:'unit-test',provider:'fixture'};
  const x={contract:'hapa.audio-atlas.research-alignment/v1',backend:'tune',provenance,inference_times_s:[0.01],
   rows:[{type:'syllable',id:'s1',word_id:'w1',text:'word',start_ms:2.5,end_ms:22.5,estimated:true,provenance}]};
  function run(){return JSON.parse(execFileSync(process.execPath,['cli/audio-atlas.mjs','research','normalize','tune-studio',raw,'--audio='+f,'--source-kind=synthetic'],{encoding:'utf8',stdio:['ignore','pipe','pipe']})).data}
  await writeFile(f,audio);await writeFile(raw,JSON.stringify(x));const result=run();
  assert.equal(result.audio.sample_count,16000);
  assert.deepEqual(result.observations.map(p=>[p.kind,p.start_sample,p.end_sample]),[['word',40,360],['syllable',40,360]]);
  assert.equal(result.observations[0].payload.basis,'syllable-hull');
  assert.equal(result.evaluation.accepted,false);
  x.provenance.source_audio_hash='0'.repeat(64);await writeFile(raw,JSON.stringify(x));
  assert.throws(run);
 }finally{await rm(d,{recursive:true,force:true})}
});

test('actual-format expression receipt preserves conditioned dimensions and does not normalize categories',async()=>{
 const d=await mkdtemp(join(tmpdir(),'atlas-research-expression-'));
 try{
  const f=join(d,'source.wav'),raw=join(d,'raw.json'),audio=pcm16(16000);
  const output={perceived_vad_1_to_5:{valence:3.1,arousal:2.7,dominance:3.0},quality_mos_1_to_5:3.3,
   expression_conditioning:{label:'Neutral',source:'requested_by_operator'},requested_expression:'Neutral',similarity_to_requested_expression_mos_1_to_5:4.4,
   perceived_category_probabilities:{Angry:.2,Happy:.2,Neutral:.7,Sad:.2,Surprise:.1}};
  const x={schema:'hapa.audio-atlas.perceived-vocal-expression/v1',scope:'isolated_non_commercial_research',no_upload:true,authoritative_atlas_write:false,
   input_unit:'one_synthesized_utterance_per_audio_file',candidate:'fixture',weights_revision:'fixture',device:'CPU',torch:'fixture',
   records:[{source_audio_sha256:sha(audio),original_sample_rate:16000,start_ms:0,audio_seconds:1,wall_seconds:0.2,output}]};
  await writeFile(f,audio);await writeFile(raw,JSON.stringify(x));
  const {normalizeResearchReceipt}=await import('../server/audio-atlas-research-normalize.mjs');
  const r=await normalizeResearchReceipt('utmost',{audio:f,raw,sourceKind:'synthetic'});
  const p=r.observations[0].payload;
  assert.equal(p.scale,'1-to-5');assert.equal(p.valence,3.1);assert.equal(p.similarity_mos,4.4);assert.deepEqual(p.category_probabilities,output.perceived_category_probabilities);
  output.requested_expression=null;await writeFile(raw,JSON.stringify(x));
  await assert.rejects(normalizeResearchReceipt('utmost',{audio:f,raw,sourceKind:'synthetic'}),/research_observation_payload/);
  await assert.rejects(normalizeResearchReceipt('utmost',{audio:f,raw,sourceKind:'owner-authorized'}),/research_expression_raw/);
 }finally{await rm(d,{recursive:true,force:true})}
});
test('normalized streaming keeps actual input frontier and demands a prefix-equivalence check',async()=>{
 const d=await mkdtemp(join(tmpdir(),'atlas-research-rhythm-'));
 try{
  const f=join(d,'source.wav'),raw=join(d,'raw.json'),audio=pcm16(16000);
  const x={schema:'hapa.audio_atlas.rhythm_live_experiment/v1',source_sha256:sha(audio),sample_rate:16000,duration_s:1,frontier_only_pcm:true,
   prefix_equivalence:{event_equal:true,max_abs_logit_delta:0},events:[{kind:'beat',sample:300,observed_through_sample:420}],
   runtime:{torch:'fixture'},backend:'fixture',provenance:{upstream_rev:'fixture'},replay_wall_s:0.2};
  await writeFile(f,audio);await writeFile(raw,JSON.stringify(x));
  const {normalizeResearchReceipt}=await import('../server/audio-atlas-research-normalize.mjs');
  const r=await normalizeResearchReceipt('beat-this-live',{audio:f,raw,sourceKind:'synthetic'});
  assert.equal(r.observations[0].start_sample,300);assert.equal(r.observations[0].payload.observed_through_sample,420);
  x.prefix_equivalence.event_equal=false;await writeFile(raw,JSON.stringify(x));
  await assert.rejects(normalizeResearchReceipt('beat-this-live',{audio:f,raw,sourceKind:'synthetic'}),/research_live_raw/);
 }finally{await rm(d,{recursive:true,force:true})}
});
