import {readFile,writeFile,mkdir,rename,copyFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

const digest=b=>createHash('sha256').update(b).digest('hex');
export function createAvatarConversation({root,reference,resolveAvatar,fetchImpl=fetch}) {
  const dir=path.join(root,'data/avatar-voices'),file=path.join(dir,'conversation-bindings.json');
  let tail=Promise.resolve(),starting=false;
  const sessions=new Map();
  async function bindings(){try{return JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return {version:'hapa.avatar-conversation.v1',bindings:{}};}}
  async function connection(){
    const config=JSON.parse(await readFile(path.join(dir,'realtime-provider.json'),'utf8'));
    if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(config.url))throw Error('Haru must use a configured loopback service.');
    const token=(await readFile(config.tokenFile,'utf8')).trim();
    if(token.length<24)throw Error('Haru service credential is missing.');
    return {url:config.url,token};
  }
  async function call(route,body,{method=body?'POST':'GET',timeout=10000}={}){
    const config=await connection();
    const response=await fetchImpl(config.url+route,{method,redirect:'error',headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(timeout)});
    const result=await response.json();if(!response.ok)throw Error(result.detail||result.error||`Haru returned ${response.status}`);return result;
  }
  async function inspect(avatarId){
    const binding=(await bindings()).bindings[avatarId]||null;
    try{return {binding,provider:await call('/capabilities',null,{timeout:1500})};}
    catch(e){return {binding,provider:{id:'haru4b',configured:false,state:'unavailable',fullDuplex:true,tts:false,error:e.code==='ENOENT'?'Local Haru service is not configured.':e.message}};}
  }
  async function bind(avatarId,input){
    if(input.provider!=='haru4b')throw Error('Choose Haru4B for realtime conversation.');
    const ref=await reference(avatarId,input.voiceCardId),avatar=await resolveAvatar(avatarId);
    const persona=String(input.persona||`${avatar.primaryName} is a Hapa Avatar, a warm creative companion talking with Calder.`).trim();
    if(!persona||persona.length>3000)throw Error('Use a persona of 1–3000 characters.');
    const language=input.language||'en';
    if(!['en','ja','zh','ko','es','fr','de','pt','ru'].includes(language))throw Error('Unsupported Haru language.');
    const value={provider:'haru4b',avatarId,voiceCardId:ref.card.id,referenceSha256:ref.card.sha256,persona,language,speakFirst:input.speakFirst===true,updatedAt:new Date().toISOString()};
    const operation=tail.then(async()=>{
      const store=await bindings();store.bindings[avatarId]=value;
      const encoded=JSON.stringify(store,null,2);if(Buffer.byteLength(encoded)>1024*1024)throw Error('Conversation attachment store reached its 1 MiB limit.');
      await mkdir(dir,{recursive:true});
      // One reversible binding generation; references are reused by digest, never copied.
      try{await copyFile(file,file+'.previous');}catch(e){if(e.code!=='ENOENT')throw e;}
      const tmp=file+'.pending';await writeFile(tmp,encoded,{mode:0o600});await rename(tmp,file);
      const confirmed=await bindings();if(JSON.stringify(confirmed.bindings[avatarId])!==JSON.stringify(value))throw Error('Attachment readback failed.');
    });tail=operation.catch(()=>{});await operation;return inspect(avatarId);
  }
  async function start(avatarId){
    if(starting||sessions.size)throw Error('A conversation is already active. Stop it first.');
    starting=true;
    try{
      const binding=(await bindings()).bindings[avatarId];if(!binding)throw Error('Attach a saved voice to Haru first.');
      const ref=await reference(avatarId,binding.voiceCardId);
      if(binding.referenceSha256!==ref.card.sha256)throw Error('Attached reference changed. Attach the current voice again.');
      const avatar=await resolveAvatar(avatarId);
      const result=await call('/v1/sessions',{avatarId,voiceCardId:ref.card.id,referencePath:ref.path,referenceSha256:ref.card.sha256,
        persona:binding.persona,name:avatar.primaryName,language:binding.language,
        systemPrompt:`You are the person described below, talking with the other person by voice.\n[Your Persona]\n${binding.persona}\n[Your Name]\n${avatar.primaryName}\n[Your Backchannels]\nmoderate\n[The Other Person's Name]\nCalder\n[Relationship]\nCreative companions.\n[Situation]\nA friendly voice conversation in ${binding.language}.`,speakFirst:binding.speakFirst},{timeout:180000});
      const id=randomUUID();const session={upstream:result.sessionId,voiceCardId:ref.card.id,sha256:ref.card.sha256,avatarId,timer:null};
      sessions.set(id,session);arm(id,session);
      return {...result,sessionId:id};
    }finally{starting=false;}
  }
  function arm(id,session){clearTimeout(session.timer);session.timer=setTimeout(()=>stop(session.avatarId,{sessionId:id}).catch(()=>{}),30000);session.timer.unref?.();}
  function own(avatarId,id){const session=sessions.get(id);if(!session||session.avatarId!==avatarId)throw Error('Conversation is closed, expired, or belongs to another Avatar.');return session;}
  async function frame(avatarId,input){
    const session=own(avatarId,input.sessionId);
    if(session.busy)throw Error('Wait for the previous audio frame.');
    session.busy=true;
    try{
      // Re-check owner permission/deletion on every frame; never clone a revoked take.
      const ref=await reference(avatarId,session.voiceCardId,{hash:false});
      if(ref.card.sha256!==session.sha256)throw Error('Voice permission or reference changed.');
      if(!Number.isSafeInteger(input.sequence)||input.sequence<0||typeof input.audio!=='string'||input.audio.length>17068)throw Error('Invalid conversation frame.');
      const result=await call(`/v1/sessions/${session.upstream}/frames`,{sequence:input.sequence,audio:input.audio});
      arm(input.sessionId,session);return result;
    }catch(e){await stop(avatarId,input).catch(()=>{});throw e;}
    finally{session.busy=false;}
  }
  async function stop(avatarId,input){
    const session=sessions.get(input.sessionId);if(!session)return {ok:true,state:'closed'};
    own(avatarId,input.sessionId);clearTimeout(session.timer);sessions.delete(input.sessionId);
    return call(`/v1/sessions/${session.upstream}`,null,{method:'DELETE'});
  }
  return {inspect,bind,start,frame,stop,async close(){await Promise.allSettled([...sessions].map(([sessionId,s])=>stop(s.avatarId,{sessionId})));}};
}
