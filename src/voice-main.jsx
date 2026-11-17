import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import AvatarConversationPanel from './components/AvatarConversationPanel.jsx';
import {avatarVoiceRequest} from './components/AvatarVoicePanel.jsx';
import './voice-page.css';

function ConversationPage(){
  const [avatarId,setAvatarId]=useState(()=>new URLSearchParams(location.search).get('avatar')||'red-reaper');
  const [library,setLibrary]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    let current=true;setLibrary(null);setError('');
    avatarVoiceRequest(avatarId).then(value=>{if(current)setLibrary(value);}).catch(e=>{if(current)setError(e.message);});
    return()=>{current=false;};
  },[avatarId]);
  const label=library?.speakers?.find(s=>s.id===avatarId)?.label||avatarId;
  async function refresh(){setError('');try{const value=await avatarVoiceRequest(avatarId);setLibrary(value);return value;}catch(e){setError(e.message);throw e;}}
  return <main className="avatar-voice-panel avatar-voice-workbench voice-page">
    <header><p className="voice-eyebrow">HAPA AVATAR BUILDER · LOCAL CONVERSATION</p><h1>Talk with your Avatar</h1><p>Use a saved voice, then listen and speak together.</p></header>
    <label>Avatar<select aria-label="Avatar" value={avatarId} disabled={!library} onChange={e=>setAvatarId(e.target.value)}>
      {(library?.speakers?.length?library.speakers:[{id:avatarId,label}]).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
    </select></label>
    {!library&&!error&&<p role="status">Loading the saved voice attachment…</p>}
    {error&&<p className="voice-error" role="alert">{error}</p>}
    {library&&<AvatarConversationPanel key={avatarId} avatarId={avatarId} label={label} library={library} request={avatarVoiceRequest} onRefresh={refresh}/>}
    <footer><a href="/">Open the full Avatar Builder to manage recordings and generate scripted clips ↗</a><p>The microphone starts only when you press Start conversation. Stop releases the microphone. No conversation recording is saved.</p></footer>
  </main>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><ConversationPage/></React.StrictMode>);
