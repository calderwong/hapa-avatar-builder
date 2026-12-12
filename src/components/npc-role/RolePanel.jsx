import React,{useState,useEffect,useRef,useLayoutEffect} from 'react'
import {open,commit,keyFor,diff,labels,limits,options,startScene,step,recipe} from './director.mjs'
const short=v=>v.slice(0,12)
const names={edit:'Field edit',regenerate:'New casting',reject:'Opted out',accept:'Local selection',restore:'Restored draft'}
const states={draft:'Draft',selected:'Selected locally',rejected:'Opted out'}
const groups=[['Part',['vocation','want','cost','limit','voice','bio','self']],['Values',['priority','counter','weight','seat']],['Opening',['offer','question','signal']],['Pressure',['push','refusal']],['Choice',['accept','action','consequence']],['Correction',['revision','repair']]]
function Revision({entry,prior,i,onRestore}){
 const delta=prior?diff(prior.values,entry.values):[],kind=entry.event?.op.kind
 return <details className="rev"><summary>v{i} · {names[kind]||'Original draft'} · {entry.values.seat} · seed {entry.state.seed}</summary>
  <div className="notes"><p>{prior&&<>Before <code>{short(prior.after)}</code> → </>}After <code>{short(entry.after)}</code></p>
  {delta.map(({key,before,after})=><div key={key}><b>{labels[key]}</b><div><del>{before||'Unknown'}</del> → <ins>{after||'Unknown'}</ins></div></div>)}
  {onRestore&&<button onClick={onRestore}>Restore v{i} as a draft</button>}</div></details>
}
export default function RolePanel({row,avatarId,pin,notify=()=>{},onLock}){
 const [book,setBook]=useState(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false)
 const [tab,setTab]=useState('Rehearse'),[edits,setEdits]=useState({}),[scene,setScene]=useState(null)
 const log=useRef(null)
 useEffect(()=>{const pane=log.current;if(pane)pane.scrollTop=pane.scrollHeight},[scene])
 const valid=row?.id===avatarId&&row?.pin===pin
 useEffect(()=>{
  let current=true
  if(valid)Promise.resolve().then(()=>open(row,localStorage.getItem(keyFor(row)))).then(x=>{if(current){setBook(x);notify(x.state.status)}}).catch(()=>{if(current)setErr('Local review history unavailable or changed. The original remains untouched.')})
  return ()=>{current=false}
 },[row,avatarId,pin])
 const locked=busy||!!(book&&diff(book.values,{...book.values,...edits}).length)
 useLayoutEffect(()=>{onLock?.(locked)},[locked,onLock])
 if(!valid||book&&book.row!==row)return <p role="alert">This selection needs an exact current identity and revision.</p>
 if(!book)return <p role="status">{err||'Opening private rehearsal…'}</p>
 const f=book.values,v={...f,...edits},dirty=diff(f,v),status=book.state.status,version=book.history.length-1
 const enabled=status!=='rejected', animal=row.kind==='gesture'
 async function save(kind,data=null){
  if(busy)return
  setBusy(true);setErr('')
  try{
   const next=await commit(book,{kind,data},localStorage)
   setBook(next);setEdits({});setScene(null);notify(next.state.status)
   if(kind==='edit'||kind==='restore')setTab('Rehearse')
  }catch(e){setErr(e instanceof Error?e.message:'Could not save this decision.')}
  finally{setBusy(false)}
 }
 const edit=(k,val)=>setEdits(old=>({...old,[k]:val}))
 const changeTab=t=>{if(!dirty.length){setTab(t);setScene(null);setErr('')}}
 const act=code=>setScene(s=>step(s,code,f))
 const tip=({personal:'Personal opt-in required for portrayal. Rehearse the fictional occupation only.',agent:'The role is fictional. No agent identity, history or authority is loaded.',gesture:'These captions describe physical signals. No translated thoughts.',fiction:'Fictional rehearsal. No biography, owner grant or game skills imported.'})[row.kind]
 return <article className="npc-panel">
  <div className="sectiontop">
   <div><span className="over">{row.group} · {row.id} · v{version}</span>
   <h2>{f.vocation}</h2></div>
   <span className={'status '+status}>{states[status]}</span>
  </div>
  <div className="nav" aria-label="Role tools">{['Rehearse','Edit role','History'].map(t=><button key={t} aria-pressed={t===tab} disabled={busy||!!dirty.length&&tab!==t} onClick={()=>changeTab(t)}>{t}{t==='History'?' · '+book.history.length:''}</button>)}</div>
  {err&&<p role="alert">{err}</p>}
  {tab==='Rehearse'&&<div className="spread">
   <section className="scene">
    <div className="stagehead"><span className="over">Private rehearsal</span><span className="sceneTag">{f.seat} · {animal?'Gesture':'Dialogue'}</span></div>
    {!enabled?<><h3>This role is off</h3><p>Restore an earlier draft from History or regenerate to explore a different casting.</p></>:<>
    {(!scene||scene.phase==='stopped')?<><h3>{f.want}</h3><p>{f.cost}</p><div className="signal"><b>Look for</b> {f.signal}</div>
     <button id="start" className="light" onClick={()=>setScene(startScene(f))}>{scene?'Rehearse again':'Open the scene'} <span>→</span></button></>:
     <><div ref={log} className="beats" aria-live="polite">{scene.log.map(({line,who},i)=><div className={'beat '+(who==='You'?'you':'')} key={i}><b>{who==='Role'?(animal?'Signal':f.vocation):who}</b><p>{line}</p></div>)}</div>
      {scene.phase==='waiting'&&<h3>{f.want}</h3>}
      {scene.phase==='repaired'?<><p>Scene complete. No memory transferred.</p><button className="light" onClick={()=>setScene(null)}>Return to the role</button></>:
       <><div className="over">{({waiting:'Your opening',asked:'Your reply',declined:'A different offer',confirm:'Your call',changed:'Change the situation'})[scene.phase]}</div>
       <div className="choices">{options(scene,f).map(o=><button key={o.code} data-choice={o.code} className={o.code==='stop'?'stop':'light'} onClick={()=>act(o.code)}>{o.line}</button>)}</div></>}</>}
    </>}
   </section>
   <section className="direction">
    <div className="over">Character notes</div>
    <h4>What matters</h4>
    <div className="balance"><span style={{width:f.weight+'%'}}/></div>
    <div className="values"><span>{f.priority} · {f.weight}</span><span>{f.counter} · {100-f.weight}</span></div>
    <h4>Boundary</h4><p>{f.limit}</p><h4>Delivery</h4><p>{f.voice}</p>
    {f.bio&&<><h4>Fictional history</h4><p>{f.bio}</p></>}{f.self&&<><h4>Self-image</h4><p>{f.self}</p></>}
   </section>
  </div>}
  {tab==='Edit role'&&<div className="edit">
   <p>Change one field or a whole exchange. Keep private material out. Saving starts a new draft and closes any rehearsal.</p>
   {groups.map(([title,set],i)=><details key={title} open={i===0}><summary>{title}</summary>
   {set.map(k=><label key={k}><span>{labels[k]}</span>
    {k==='seat'?<select name={k} value={v[k]} onChange={e=>edit(k,e.target.value)}><option>Partner</option><option>Guide</option></select>:
     k==='weight'?<span><input name={k} type="range" min="10" max="90" step="5" value={v[k]} onChange={e=>edit(k,Number(e.target.value))}/> {v[k]} / {100-v[k]}</span>:
     <textarea name={k} value={v[k]} rows={k==='vocation'?1:2} maxLength={limits.perField} placeholder="Unknown · optional" onChange={e=>edit(k,e.target.value.replace(/[\r\n]+/g,' '))}/>}</label>)}
     {title==='Values'&&<p>Guides ask you to carry out the move. Partners act on agreement unless the cost outweighs the first value. A boundary always holds.</p>}
   </details>)}
   {dirty.length>0&&<div className="notes"><b>Changes</b>{dirty.map(d=><p key={d.key}>{labels[d.key]} · <del>{d.before||'Unknown'}</del> → <ins>{d.after||'Unknown'}</ins></p>)}</div>}
   <div className="edits"><button className="primary" disabled={!dirty.length||busy} onClick={()=>save('edit',Object.fromEntries(dirty.map(d=>[d.key,d.after])))}>Save draft</button><button onClick={()=>setEdits({})}>Discard edits</button></div>
  </div>}
  {tab==='History'&&<section className="history">
   <p>Local decisions only. Restoring a revision keeps its history and requires a new selection.</p>
   <div className="notes">{recipe.id} · rev {recipe.revision} · {recipe.model} · seed {book.state.seed}<br/>Original Mind source · {row.owner} {row.head?'#'+row.head:''} · <code>{short(row.ownerDigest||row.builder)}</code><br/>Cast · <code>{short(row.pin)}</code> · Proposal · <code>{short(row.proposal)}</code><br/>No remote inference, owner memory or canon changes.</div>
   {book.history.map((h,i)=><Revision key={i} i={i} entry={h} prior={book.history[i-1]} onRestore={i<version&&!busy?()=>save('restore',i):null}/>).reverse()}
  </section>}
  {tab!=='Edit role'&&<div className="decide">
   <button disabled={busy||status!=='draft'} className="primary" onClick={()=>save('accept')}>{status==='selected'?'Selected locally':'Select locally'}</button>
   <button disabled={busy} onClick={()=>save('regenerate',book.state.seed+1)}>Regenerate casting</button>
   <button className="reject" disabled={!enabled||busy} onClick={()=>save('reject')}>Opt out</button>
  </div>}
  <p className="foot">{tip} Decisions save only in this browser. Regeneration changes seat and priorities, preserving your edits.</p>
 </article>
}
