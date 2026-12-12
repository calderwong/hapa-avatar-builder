import React, {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {ensureEchoPreviewRecordingLocalSession} from "../domain/echo-preview-recording.js";
import {fits, motionAnchor, roleEdition, selectedDraft} from "../domain/npc-role-binding.js";
import RolePanel from "./npc-role/RolePanel.jsx";
import css from "./npc-role/studio.css?inline";

function PrivateEditor({anchor,label}) {
  const modal = useRef(null), active = useRef(null), viewport = useRef(null);
  const [target,setTarget] = useState(null), [row,setRow] = useState(null);
  const [state,setState] = useState("idle"), [locked,setLocked] = useState(false);
  useEffect(() => {
    const host = viewport.current;
    const shadow = host.shadowRoot || host.attachShadow({mode:"open"});
    setTarget(shadow);
    return () => active.current?.abort();
  },[]);
  async function show() {
    modal.current.showModal();
    const controller = new AbortController();
    active.current = controller;
    setState("loading");
    try {
      const session = await ensureEchoPreviewRecordingLocalSession("", (url,init) =>
        fetch(url,{...init,redirect:"error",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])}));
      if (active.current !== controller) return;
      if (!session.ok || !session.processScoped || session.authMode !== "trusted-local-ui") throw Error();
      const response = await fetch("/api/npc-roles/" + encodeURIComponent(anchor.id), {
        credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"X-Hapa-Role-Image":anchor.image,"X-Hapa-First-Party-Intent":"npc-editor"},
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])
      });
      if (active.current !== controller) return;
      if ([404,405].includes(response.status) || (response.ok && response.headers.get("content-type")?.includes("text/html"))) {
        setState("local-file");return;
      }
      const result = await response.json();
      if (!response.ok || !fits(result.row,anchor)) throw Error();
      if (active.current === controller) {setRow(result.row);setState("ready");}
    } catch { if (active.current === controller) setState("unavailable"); }
  }
  async function importEdition(event) {
    const file = event.target.files[0], controller = active.current;
    if (!file || !controller || state !== "local-file") return;
    try {
      if (file.size > 262144) throw Error();
      const bytes = await file.arrayBuffer();
      const hash = await crypto.subtle.digest("SHA-256",bytes);
      if (Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2,"0")).join("") !== roleEdition) throw Error();
      const selected = selectedDraft(JSON.parse(new TextDecoder().decode(bytes)),anchor.id,anchor.image);
      if (!fits(selected,anchor)) throw Error();
      if (active.current === controller) {setRow(selected);setState("ready");}
    } catch { if (active.current === controller) setState("unavailable"); }
  }
  function clear() {
    active.current?.abort(); active.current = null;
    setState("idle");setRow(null);setLocked(false);
  }
  return <>
    <button type="button" className="hapa-btn" onClick={show}>Rehearse NPC role</button>
    <dialog ref={modal} aria-label="NPC role studio" onCancel={e=>{if(locked)e.preventDefault();}} onClose={clear}
      style={{padding:0,margin:"auto",border:"1px solid #7d978f",borderRadius:16,width:"min(980px,96vw)",maxHeight:"92dvh",background:"#f5f3eb",color:"#182e30",overflow:"auto"}}>
      <div ref={viewport}/>
      {target && createPortal(<>
        <style>{css + ":host{display:block; color:#182e30; text-align:left; font:16px/1.46 system-ui; letter-spacing:normal; text-transform:none} .review{--ink:#12393a;--mint:#9bdac6;--yellow:#ffda91;color-scheme:light;padding:clamp(16px,3vw,32px);overflow-wrap:anywhere}.review>header{background:#14393d;margin:-8px -8px 16px;border-radius:10px;justify-content:space-between;padding:14px 18px}.review>header button{color:white}.review>header button:hover{color:#173d39}"}</style>
        <div className="review">
          <header><div><div className="over">NPC role studio · Private</div><strong>{label}</strong></div>
            <button disabled={locked} onClick={()=>modal.current.close()}>Close</button></header>
          {locked && <p role="status">Save or discard your edits before closing.</p>}
          {state==="loading" && <p role="status">Checking this Avatar’s local draft…</p>}
          {state==="unavailable" && <p role="alert">No matching local draft is available. The original Mind is unchanged.</p>}
          {state==="local-file" && <label>This Builder service has no matching draft route. Choose the private review.json edition on this computer. The file stays local.
            <input type="file" accept=".json" onChange={importEdition}/></label>}
          {state==="ready" && fits(row,anchor) && <RolePanel key={row.revision} row={row} avatarId={anchor.id} pin={row.pin} onLock={setLocked}/>}
        </div>
      </>,target)}
    </dialog>
  </>;
}

export default function NpcRoleEditor({avatar,selectedId}) {
  if (!["127.0.0.1","localhost","[::1]"].includes(globalThis.location?.hostname)) return null;
  const anchor = motionAnchor(avatar,selectedId);
  if (!anchor) return <small>NPC rehearsal needs the complete matching Avatar Card.</small>;
  return <PrivateEditor key={anchor.id+"."+anchor.image} anchor={anchor} label={avatar.primaryName}/>;
}
