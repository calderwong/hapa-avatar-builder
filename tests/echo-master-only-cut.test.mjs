import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pickEchoDirectionVariantProjectPatch, deriveEchoDirectionVariantProject} from '../src/domain/echo-direction-variants.js';
import {normalizeStemRecords} from '../src/domain/echo-director-v2.js';
import {preflightSongCardSignalGraph} from '../server/song-card-local-renderer.mjs';
import {preflightStemRegistryLineage} from '../server/stem-registry-lineage-preflight.mjs';
import {echoPersistentShaderSegments} from '../src/domain/echo-persistent-shader-slots.js';
import {projectToEditorGraph} from '../src/domain/multitrack-editor.js';

test('master-only clears parent graph inputs and buses through both projection paths', () => {
  const base = {song_id:'song',duration:8,timeline:[],stems_available:['Drums'],
    director_show_graph:{song:{id:'song',durationSeconds:8},tracks:[],
      stems:{items:[{id:'drums',audioPath:'/old.wav'}],count:1},
      directorV2:{stemBuses:[{id:'bus:drums',audioPath:'/old.wav'}]}}};
  const before=structuredClone(base);
  const variant={id:'child',timeline:[],project_patch:{audio_source_policy:'master-only'}};
  for (const graph of [projectToEditorGraph({...base,audio_source_policy:'master-only'}),
    deriveEchoDirectionVariantProject(base,variant).director_show_graph,
    deriveEchoDirectionVariantProject(base,{...variant,director_show_graph:base.director_show_graph}).director_show_graph]) {
    assert.deepEqual(graph.stems.items,[]);
    assert.deepEqual(graph.directorV2.stemBuses,[]);
  }
  assert.deepEqual(base,before);
  assert.equal(projectToEditorGraph(base).stems.items.length,1);
});

test('master-only selection survives a saved cut and does not mutate the parent stem declarations', () => {
  const project = {song_id:'song',duration:8,stems_available:['Drums'],timeline:[]};
  const original = structuredClone(project);
  const variant = {id:'child',timeline:[],project_patch:{audio_source_policy:'master-only'}};
  const derived = deriveEchoDirectionVariantProject(project,variant);
  assert.equal(derived.audio_source_policy,'master-only');
  assert.deepEqual(derived.stems_available,[]);
  assert.deepEqual(project,original);
  assert.deepEqual(normalizeStemRecords(derived,{songs:[{id:'song'}],stems:[{parentId:'song',stemType:'Drums',localPath:'/drums.wav'}]}),[]);
  assert.throws(()=>pickEchoDirectionVariantProjectPatch({audio_source_policy:'skip-validation'}));
});

test('master-only skips irrelevant registry lineage but still rejects missing master or contradictory stems', t => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'echo-master-only-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const masterPath=path.join(folder,'master.wav');fs.writeFileSync(masterPath,'independent decode gate verifies audio');
  const project={audio_source_policy:'master-only',stems_available:['old declaration']};
  const showGraph={stems:{items:[]},tracks:[]};
  assert.equal(preflightStemRegistryLineage({project,showGraph,masterPath}).ok,true);
  assert.equal(preflightSongCardSignalGraph({project,showGraph}).ok,true);
  assert.equal(preflightStemRegistryLineage({project,showGraph,masterPath:'/missing.wav'}).ok,false);
  showGraph.stems.items=[{stemType:'Drums',audioPath:masterPath}];
  assert.equal(preflightStemRegistryLineage({project,showGraph,masterPath}).ok,false);
  assert.equal(preflightSongCardSignalGraph({project,showGraph}).ok,false);
  assert.equal(preflightStemRegistryLineage({project:{},showGraph,masterPath}).ok,false);
});

test('explicit disabled slots produce no inherited shaders; empty slots retain existing default semantics', () => {
  assert.equal(echoPersistentShaderSegments({duration:8,persistent_shader_slots:[]}).length,2);
  assert.equal(echoPersistentShaderSegments({duration:8,persistent_shader_slots:[1,2,3].map(i=>({id:`always-on-shader-${i}`,shader_id:'none',enabled:false}))}).length,0);
});
