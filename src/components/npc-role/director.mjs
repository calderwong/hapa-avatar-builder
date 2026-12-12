// Fiction-only local auditions. Never a grant resolver, host command or memory transport.
export const recipe=Object.freeze({id:'hapa.npc.role-rehearsal',revision:1,model:'authored-branches/v1',inference:false})
export const fields=Object.freeze(['vocation','want','cost','limit','voice','question','refusal','action','repair','signal','priority','counter','bio','self','weight','seat','offer','push','accept','consequence','revision'])
export const cues=Object.freeze(['offer','push','accept','consequence','revision','priority','counter'])
export const labels=Object.freeze({vocation:'Occupation',want:'Immediate goal',cost:'What it costs',limit:'Boundary',voice:'Delivery',question:'Opening response',refusal:'Under pressure',action:'Accepted action',repair:'After a correction',signal:'Visible signal',priority:'First value',counter:'Competing value',bio:'Fictional history',self:'Self-image',weight:'First value weight',seat:'Seat',offer:'Player opens',push:'Player presses',accept:'Player agrees',consequence:'Change in the scene',revision:'Player revises'})
export const limits=Object.freeze({records:72,bytes:32000,perField:460})
const requireValid=value=>{if(!value)throw Error('Role or revision mismatch. Nothing was applied.')}
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
export async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)))
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')
}
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(n=>Object.hasOwn(v,n))
function valid(k,v){
 if(k==='weight')return Number.isInteger(v)&&v>=10&&v<=90
 if(k==='seat')return ['Partner','Guide'].includes(v)
 return typeof v==='string'&&v.length<=limits.perField&&(!/[\x00-\x1f\x7f]/.test(v))&&(['bio','self'].includes(k)||!!v.trim())
}
function patchOk(p){
 requireValid(p&&Object.getPrototypeOf(p)===Object.prototype)
 for(const [k,v] of Object.entries(p))requireValid(fields.includes(k)&&valid(k,v))
}
export function generate(row,seed=0){
 requireValid(Number.isSafeInteger(seed)&&seed>=0&&seed<=100000)
 const {avatarId,...lines}=row.draft
 requireValid(avatarId===row.id&&keys(lines,fields.slice(0,10))&&keys(row.scene,cues))
 for(const k of cues)requireValid(valid(k,row.scene[k]))
 const {priority,counter,offer,push,accept,consequence,revision}=row.scene
 // Regeneration changes the assignment and appetite for a costly offer.
 // All original lines and the protected cast descriptor remain stable.
 // Presentation-only changes must not reseed a reviewed role.
 const a=parseInt((row.seedPin ?? row.pin).slice(0,6),16)
 const values={...lines,priority,counter,offer,push,accept,consequence,revision,bio:'',self:'',weight:35+5*((a+seed*3)%8),seat:seed%2?'Guide':'Partner'}
 patchOk(values)
 return values
}
export const diff=(before,after)=>fields.filter(k=>before[k]!==after[k]).map(k=>({key:k,before:before[k],after:after[k]}))
export const keyFor=row=>'hapa.npc.audition.v1.'+row.id+'.'+row.revision
const compute=(row,state)=>({...generate(row,state.seed),...state.edits})
const initial=()=>({seed:0,edits:{},status:'draft'})
function change(state,op,states){
 requireValid(keys(op,['kind','data']))
 const {kind,data}=op
 switch(kind){
 case 'edit':
  patchOk(data);requireValid(Object.keys(data).length)
  return {...state,status:'draft',edits:{...state.edits,...data}}
 case 'regenerate':
  requireValid(data===state.seed+1);return {...state,status:'draft',seed:data}
 case 'accept':case 'reject':
  requireValid(data===null)
  return {...state,status:kind==='accept'?'selected':'rejected'}
 case 'restore':
  requireValid(Number.isInteger(data)&&data>=0&&data<states.length-1)
  return {...states[data],status:'draft'}
 default:throw Error('Unsupported decision')
 }
}
async function materialize(row,base,head,op,states){
 const state=change(base,op,states)
 const values=compute(row,state)
 const after=await digest({role:row.revision,state,values,recipe})
 const event={previous:head,op,after}
 return {state,values,after,head:await digest(event),event}
}
export async function open(row,raw=null){
 requireValid(row.revision===await digest({id:row.id,pin:row.pin,proposal:row.proposal,scene:row.scene,recipe})&&row.proposal===await digest(row.draft))
 requireValid(raw===null||typeof raw==='string'&&raw.length<=limits.bytes)
 const events=raw===null?[]:JSON.parse(raw)
 requireValid(Array.isArray(events)&&events.length<=limits.records)
 const start=initial(),values=compute(row,start)
 const root=await digest({role:row.revision,state:start,values,recipe})
 const states=[start],history=[{state:start,values,after:root,head:root,event:null}]
 for(const event of events){
  const last=history.at(-1)
  const next=await materialize(row,last.state,last.head,event.op,states)
  requireValid(canonical(event)===canonical(next.event))
  history.push(next);states.push(next.state)
 }
 return {row,history,raw,...history.at(-1)}
}
export async function commit(book,op,storage){
 const {row,history,raw}=book
 const next=await materialize(row,book.state,book.head,op,history.map(h=>h.state))
 const body=JSON.stringify([...history.slice(1).map(h=>h.event),next.event])
 if(history.length>limits.records||new TextEncoder().encode(body).length>limits.bytes)throw Error('Local history full. This revision was not saved.')
 const key=keyFor(row)
 if(storage.getItem(key)!==raw)throw Error('Another tab changed this role. Reopen before editing.')
 storage.setItem(key,body)
 if(storage.getItem(key)!==body)throw Error('Storage readback failed. Reopen this role.')
 return {row,history:[...history,next],raw:body,...next}
}
export function startScene(values){
 patchOk(values);requireValid(keys(values,fields))
 return {phase:'waiting',log:[],change:null,held:false}
}
export function options(s,f){
 if(s.phase==='stopped'||s.phase==='repaired')return []
 const choose=(code,line)=>({code,line})
 let out=[]
 if(s.phase==='waiting')out=[choose('offer',f.offer)]
 if(s.phase==='asked')out=[choose('accept',f.accept),choose('push',f.push)]
 if(s.phase==='declined')out=[choose('accept',f.accept)]
 if(s.phase==='confirm')out=[choose('confirm',f.seat==='Guide'?'I’ll take that step myself.':'Go ahead. I’ll take the cost.')]
 if(s.phase==='changed')out=[choose('revision',f.revision)]
 return [...out,choose('stop','Stop rehearsal')]
}
// A local stage commits exactly the named consequence on one legal edge.
// No external game, object, skill, biography or real character is updated.
export function step(s,cmd,f){
 const pick=options(s,f).find(p=>p.code===cmd)
 requireValid(pick)
 if(cmd==='stop')return {...s,phase:'stopped',log:[],change:null,held:false}
 const log=[...s.log,{who:'You',line:pick.line}]
 let phase,change=s.change,held=s.held
 const say=(who,line)=>log.push({who,line})
 if(cmd==='offer'){phase='asked';say('Role',f.question)}
 if(cmd==='push'){phase='declined';say('Role',f.refusal)}
 if(cmd==='revision'){phase='repaired';change=f.repair;say('Adjustment',change)}
 if(cmd==='accept'||cmd==='confirm'){
  if(cmd==='accept'&&(f.seat==='Guide'||f.weight<50)){
   phase='confirm';held=true;say('Signal',f.signal);say(f.seat==='Guide'?'Suggested move':'Consider the cost',f.seat==='Guide'?f.action:f.cost)
  }else{
   phase='changed';held=false;change=f.consequence
   say(f.seat==='Guide'?'You act':'Partner acts',f.action);say('Scene',change)
  }
 }
 return {phase,change,held,log}
}
