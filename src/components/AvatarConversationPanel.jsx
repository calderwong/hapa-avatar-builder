import React,{useEffect,useRef,useState} from 'react';

const encode=pcm=>{const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);let text='';for(const b of bytes)text+=String.fromCharCode(b);return btoa(text);};
const decode=value=>{const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new Float32Array(bytes.buffer);};

export default function AvatarConversationPanel({avatarId,label,library,request,onRefresh}){
  const binding=library?.conversation?.binding,provider=library?.conversation?.provider;
  const voices=(library?.cards||[]).filter(c=>!c.archived&&!c.deletedAt&&c.custodyState==='verified'&&c.consent?.confirmed);
  const [voice,setVoice]=useState(''),[persona,setPersona]=useState(`${label} is a Hapa Avatar, a warm creative companion talking with Calder.`),[language,setLanguage]=useState('en'),[speakFirst,setSpeakFirst]=useState(false);
  const [state,setState]=useState('idle'),[error,setError]=useState(''),[transcript,setTranscript]=useState(''),[latency,setLatency]=useState(null);
  const live=useRef(null),mounted=useRef(true),epoch=useRef(0);
  useEffect(()=>{if(binding){setVoice(binding.voiceCardId);setPersona(binding.persona);setLanguage(binding.language);setSpeakFirst(binding.speakFirst);}},[binding?.updatedAt]);
  const chosen=voice||binding?.voiceCardId||voices[0]?.id||'';
  async function stop(){
    epoch.current++;const session=live.current;live.current=null;
    if(session){session.queue.length=0;session.stream?.getTracks().forEach(t=>t.stop());session.processor?.disconnect();session.source?.disconnect();await session.context?.close().catch(()=>{});if(session.id)await request(avatarId,'conversation-stop',{sessionId:session.id}).catch(()=>{});}
    if(mounted.current)setState('idle');
  }
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;void stop();};},[]);
  async function attach(){setState('saving');setError('');try{await request(avatarId,'conversation-bind',{provider:'haru4b',voiceCardId:chosen,persona,language,speakFirst});await onRefresh();}catch(e){setError(e.message);}finally{setState('idle');}}
  function play(session,frame){
    if(live.current!==session)return;
    const pcm=decode(frame.audio),buffer=session.context.createBuffer(1,pcm.length,24000);buffer.copyToChannel(pcm,0);
    const source=session.context.createBufferSource();source.buffer=buffer;source.connect(session.context.destination);
    const when=Math.max(session.context.currentTime+.03,session.playAt||0);
    if(when-session.context.currentTime>.8)throw Error('Playback fell behind. Stop and restart the conversation.');
    source.start(when);session.playAt=when+buffer.duration;
    if(frame.text)setTranscript(t=>(t+frame.text).slice(-8000));
    setLatency(Math.round(frame.computeMs));
  }
  async function pump(session){
    if(session.busy)return;session.busy=true;
    try{while(live.current===session&&session.queue.length){const audio=session.queue.shift();const frame=await request(avatarId,'conversation-frame',{sessionId:session.id,sequence:session.sequence++,audio:encode(audio)});play(session,frame);if(frame.done){await stop();break;}}}
    catch(e){if(live.current===session){setError(e.message);await stop();}}
    finally{session.busy=false;}
  }
  async function start(){
    const mine=++epoch.current;setState('starting');setError('');setTranscript('');setLatency(null);
    const session={id:null,stream:null,context:null,queue:[],sequence:0,busy:false};live.current=session;
    try{
      // User gesture resumes audio; microphone remains private and is never persisted.
      session.context=new AudioContext({sampleRate:24000,latencyHint:'interactive'});await session.context.resume();
      session.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(mine!==epoch.current){session.stream.getTracks().forEach(t=>t.stop());return;}
      await session.context.audioWorklet.addModule(new URL('../audio/haru-capture.js',import.meta.url));
      const result=await request(avatarId,'conversation-start',{});session.id=result.sessionId;
      if(mine!==epoch.current){await request(avatarId,'conversation-stop',{sessionId:session.id});return;}
      play(session,result.frame);
      session.source=session.context.createMediaStreamSource(session.stream);
      session.processor=new AudioWorkletNode(session.context,'hapa-haru-capture');
      session.processor.port.onmessage=event=>{
        if(live.current!==session)return;
        if(session.queue.length>=3){setError('The local model cannot keep up with incoming audio. Conversation stopped to avoid growing delay.');void stop();return;}
        session.queue.push(event.data);void pump(session);
      };
      session.source.connect(session.processor);session.processor.connect(session.context.destination);
      setState('talking');
    }catch(e){if(mounted.current)setError(e.message);await stop();}
  }
  const active=state==='starting'||state==='talking';
  return <section className="voice-engine" aria-label="Realtime Avatar conversation">
    <h3>Talk with {label} · Haru4B</h3>
    <p>Listen and speak together using a saved voice. Audio stays on this Mac. Haru is an experimental conversation model; its replies may be inaccurate.</p>
    <div className="voice-columns"><label>Conversation voice<select value={chosen} disabled={state!=='idle'} onChange={e=>setVoice(e.target.value)}>{!voices.length&&<option value="">Save a voice first</option>}{voices.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
      <label>Conversation language<select value={language} disabled={state!=='idle'} onChange={e=>setLanguage(e.target.value)}>{[['en','English'],['ja','Japanese'],['zh','Chinese'],['ko','Korean'],['es','Spanish'],['fr','French'],['de','German'],['pt','Portuguese'],['ru','Russian']].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label></div>
    <label>Conversation persona<textarea value={persona} maxLength={3000} disabled={state!=='idle'} onChange={e=>setPersona(e.target.value)} rows={3}/></label>
    <label className="voice-check"><input type="checkbox" checked={speakFirst} disabled={state!=='idle'} onChange={e=>setSpeakFirst(e.target.checked)}/>Let the Avatar speak first</label>
    <div className="voice-actions"><button className="hapa-btn" disabled={state!=='idle'||!chosen} onClick={attach}>{state==='saving'?'Saving…':'Attach voice to Haru'}</button>
      <button className="hapa-btn voice-primary" disabled={state!=='idle'||!binding||!provider?.configured} onClick={start}>Start conversation</button>
      <button className="hapa-btn" disabled={!active} onClick={stop}>Stop conversation</button>
      <button className="hapa-btn" disabled={state!=='idle'} onClick={onRefresh}>Check service</button></div>
    <p role="status">{state==='starting'?'Preparing the voice and opening the microphone…':state==='talking'?`Listening and speaking · ${latency??'—'} ms model time per 133 ms frame`:binding?'Voice attached · '+(provider?.configured?'local service available':provider?.error||'checking service'):'Choose a saved voice and attach it to begin.'}</p>
    {error&&<p className="voice-error" role="alert">{error}</p>}
    {transcript&&<div aria-label="Avatar conversation text"><strong>{label}</strong><p>{transcript}</p></div>}
  </section>;
}
