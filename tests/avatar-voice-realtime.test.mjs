import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAvatarConversation} from '../server/avatar-voice-realtime.mjs';
import {createZonos3Provider} from '../server/avatar-voice-zonos.mjs';
import {handleAvatarVoice} from '../server/avatar-voice-routes.mjs';

test('saved Avatar voice binding survives restart; sessions enforce identity and revoke access',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'hapa-realtime-test-'));let permitted=true,calls=[];
 try{
  const dir=path.join(root,'data/avatar-voices');await mkdir(dir,{recursive:true});const tokenFile=path.join(root,'token');await writeFile(tokenFile,'x'.repeat(32));await writeFile(path.join(dir,'realtime-provider.json'),JSON.stringify({url:'http://127.0.0.1:8769',tokenFile}));
  const reference=async(a,id)=>{assert.equal(a,'red');assert.equal(id,'voice');if(!permitted)throw Error('Permission withdrawn');return {card:{id,sha256:'a'.repeat(64)},path:'/owner/voice.wav'};};
  const fetchImpl=async(url,options)=>{calls.push({url,options});assert.equal(options.headers.Authorization,'Bearer '+'x'.repeat(32));return Response.json(url.endsWith('/capabilities')?{id:'haru4b',configured:true}:url.endsWith('/v1/sessions')?{sessionId:'upstream',frame:{audio:'AA==',index:0}}:{ok:true});};
  const options={root,reference,resolveAvatar:async()=>({primaryName:'Red'}),fetchImpl};let service=createAvatarConversation(options);
  await assert.rejects(service.bind('red',{provider:'zonos3-mini',voiceCardId:'voice'}),/Haru/);
  await service.bind('red',{provider:'haru4b',voiceCardId:'voice',persona:'A friendly creative companion.'});await service.close();
  service=createAvatarConversation(options);assert.equal((await service.inspect('red')).binding.voiceCardId,'voice');
  const started=await service.start('red');assert.notEqual(started.sessionId,'upstream');
  await assert.rejects(service.frame('blue',{sessionId:started.sessionId}),/another Avatar/);
  permitted=false;await assert.rejects(service.frame('red',{sessionId:started.sessionId,sequence:0,audio:'AA=='}),/Permission/);
  assert.ok(calls.some(c=>c.options.method==='DELETE'));await service.close();
 }finally{await rm(root,{recursive:true,force:true});}
});

test('existing utterance-only consumer grants cannot mutate conversation bindings',async()=>{
 let result;await handleAvatarVoice({req:{method:'POST'},res:{setHeader(){}},url:new URL('http://localhost/api/avatar-voices/red/conversation-bind'),service:{conversationBind(){throw Error('must not dispatch');}},readBody:async()=>({}),sendJson:(_res,status,data)=>result={status,data},requireAdmin:async()=>({mode:'voice-consumer',avatarIds:['red'],consumerId:'harbor'})});assert.equal(result.status,403);
});

test('Zonos uses native reference-cloning request, bounded WAV and synthetic receipt',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'hapa-zonos-test-'));
 try{
  const tokenFile=path.join(dir,'token'),reference=path.join(dir,'reference.wav'),output=path.join(dir,'result.wav');await writeFile(tokenFile,'x'.repeat(32));await writeFile(reference,'fixture-reference');
  const wav=Buffer.alloc(48);wav.write('RIFF');wav.write('WAVE',8);
  let payload;const provider=createZonos3Provider({url:'http://127.0.0.1:1919',tokenFile},async(url,options)=>{payload=JSON.parse(options.body);return new Response(wav,{headers:{'X-Seed':'7'}});});
  const result=await provider.generate({text:'Hello Red.',reference,output,options:{language:'en_us',controls:{pace:1}}});
  assert.equal(payload.speaker_mode,'embedding');assert.equal(payload.speaker_audio_base64,Buffer.from('fixture-reference').toString('base64'));assert.equal(payload.format,'wav');assert.equal(result.provider,'zonos3-mini');assert.equal(result.synthetic,true);assert.equal((await readFile(output)).length,48);
  await assert.rejects(provider.generate({text:'x',reference,output,options:{url:'https://example.com'}}),/Unsupported/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
