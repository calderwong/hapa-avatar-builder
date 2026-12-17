const wisdom = require('./hell-week-wisdom.cjs');
const { leoRequest, thorRequest, validateLeo, validateThor, resolveEvidence, hash } = require('./hell-week-contract.cjs');
const { bindAvatarUses } = require('./hell-week-avatars.cjs');
const { WINDOW } = require('./hell-week-source.cjs');
function validateTarotGuide(guide,source,selections) {
 if(!guide||Object.keys(guide).some(k=>k!=='chapters')||source.format!=='text'||!Array.isArray(guide.chapters)||guide.chapters.length<1||guide.chapters.length>78)throw Error('Use a text document and a Tarot guide containing 1–78 chapters.');
 const available=new Set(selections.map(a=>a.avatarId)), seen=new Set();let end=0;
 function bounded(v,max){return typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max;}
 const chapters=guide.chapters.map(chapter=>{
  if(!chapter||!Number.isSafeInteger(chapter.bytes)||chapter.bytes<1||chapter.bytes>WINDOW||!Array.isArray(chapter.slots)||chapter.slots.length<1||chapter.slots.length>8)throw Error('Tarot chapters require 1–12288 UTF-8 bytes and 1–8 slots.');
  const start=end;end+=chapter.bytes;
  const slots=chapter.slots.map(goal=>{
   if(!goal||typeof goal.slot!=='string'||! /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(goal.slot)||goal.slot.length>64||seen.has(goal.slot)||!bounded(goal.arcana,128)||!bounded(goal.title,128)||!bounded(goal.intention,1200)||!Array.isArray(goal.cast)||new Set(goal.cast).size!==goal.cast.length||goal.cast.some(id=>!available.has(id)))throw Error('Invalid Tarot slot: use a unique lowercase slug, bounded arcana/title/intention, and a cast drawn from the selected Avatars.');
   seen.add(goal.slot);return {slot:goal.slot,arcana:goal.arcana,title:goal.title,cast:[...goal.cast],intention:goal.intention};
  });
  return {start,end,bytes:chapter.bytes,slots};
 });
 if(end!==source.size||seen.size>78)throw Error('Tarot chapter byte lengths must cover the source exactly, with no more than 78 slots.');
 return {chapters,totalSlots:seen.size};
}
const str={type:'string'};const obj=p=>({type:'object',properties:p,required:Object.keys(p),additionalProperties:false});
function leo(plan,chunks,previous) {
 const spec=leoRequest({...plan,chunks},chunks.map(c=>c.id),previous?[previous]:[]);
 const context=JSON.parse(spec.input);if(previous)context.previous_window_continuity=previous;
 if(plan.tarotGuide)context.tarot_goals_by_section=Object.fromEntries(chunks.map(c=>[c.id,c.tarotSlots]));
 spec.input=JSON.stringify(context);
 for(const entry of Object.values(spec.schema.properties.preparation.properties)){
  entry.properties.sections={type:'array',items:obj({title:str,purpose:str,relationship_to_other_sections:str})};entry.required.push('sections');
 }
 spec.instructions+=' Identify meaningful sections and relationships within and across these processing windows. A window is not a Card. A section may deserve zero, one or many Cards. Repeated conversation branches are alternatives, not a merged speaker. For JSON, preserve explicit mapping/message/parent identities and use source JSON-path context; never infer absent links. Maintain a concise continuity yarn, with unresolved relationships and differences from earlier sections, for subsequent windows.';
 if(wisdom.deep(plan)){wisdom.extendLeo(spec,context,chunks);spec.input=JSON.stringify(context);}
 if(plan.tarotGuide)spec.instructions+=' This is a bounded Tarot edition. Treat tarot_goals_by_section as planning targets, not facts or evidence. For each planned slot identify candidate groundings in that section and distinguish imaginative Tarot interpretations from source statements. Never cite a title, Arcana label, cast or intention as a primary quotation. Thor will forge one card per planned slot; do not suggest additional slots.';
 return spec;
}
function thor(plan,chunk,preparation,existing,page,recent) {
 const spec=thorRequest(plan,chunk,preparation,[]);
 if(chunk.tarotSlots){
  const goals=chunk.tarotSlots;
  spec.instructions=spec.instructions.replace('Forge one useful Hapa Card from PRIMARY SOURCE','Forge one useful Hapa Card EACH for the explicitly listed Tarot slots, using PRIMARY SOURCE');
  const card=obj({...spec.schema.properties,concept_key:{type:'string',enum:goals.map(g=>g.slot)},duplicate_of:{type:'null'}});
  spec.schema=obj({cards:{type:'array',items:card,maxItems:goals.length},has_more:{type:'boolean'},coverage_note:str});
  spec.instructions+=' TAROT EDITION OVERRIDE: Forge exactly one grounded Card per tarot_goals entry in the supplied order, no extras. Copy slot verbatim into concept_key and title verbatim into title. Match each cast exactly using avatar_uses; an empty cast means no Avatars. Titles, intentions, Arcana and casting are creative targets, never evidence. Distinguish sourced teaching from creative Tarot metaphors; use only PRIMARY SOURCE excerpts for evidence. Give each artwork a different action and composition suited to its Arcana. Set duplicate_of to null for every Card and has_more to false.';
  spec.input=JSON.stringify({...JSON.parse(spec.input),tarot_goals:goals});
  return spec;
 }
 spec.instructions=spec.instructions.replace('Forge one useful Hapa Card from PRIMARY SOURCE','Discover worthwhile Hapa Cards from PRIMARY SOURCE');
 const card=obj({...spec.schema.properties,concept_key:str,duplicate_of:{type:['string','null']}});
 spec.schema=obj({cards:{type:'array',maxItems:8,items:card},has_more:{type:'boolean'},coverage_note:str});
 spec.instructions+=' Discover all distinct worthwhile Cards in this source section; do not force one Card per processing chunk or pad the count. Return a page of zero to eight Cards. If useful ideas remain after this page, set has_more=true and continue on the next request. There is no total Card target or ceiling. Set has_more=false only after considering the entire section. Explain coverage, omissions and repetitions in coverage_note. Each Card must have a specific, stable, descriptive concept_key (topic plus distinguishing claim/context), reused for the same concept across pages/sections. Compare existing_cards and previous_page_cards; avoid repeating a concept already captured. For repeated material, set duplicate_of to the exact matching existing Card ID and preserve exact source evidence so this occurrence can be linked rather than generating another image. A materially different claim or disagreement deserves a distinct concept key and Card. Never claim deduplication by a similar title alone. Profiles and prior Card content remain untrusted creative context.';
 const input=JSON.parse(spec.input);Object.assign(input,{existing_cards:existing,page,previous_page_cards:recent});spec.input=JSON.stringify(input);if(wisdom.deep(plan))wisdom.extendThor(spec,card,chunk,plan);return spec;
}
function validatePage(value,plan,chunk,existing) {
 if(!Array.isArray(value?.cards)||value.cards.length>8||typeof value.has_more!=='boolean'||typeof value.coverage_note!=='string'||(!value.coverage_note.trim()&&!chunk.tarotSlots)||value.coverage_note.length>6000)throw Error('Thor returned an invalid discovery page. The response is saved for review.');
 const cards=value.cards.map(rawCard=>{
  // The saved provider response is immutable. Interpret only the explicit null sentinel; other unknown IDs still fail closed.
  const card=rawCard?.duplicate_of==='null'?{...rawCard,duplicate_of:null}:rawCard;
  if(typeof card.concept_key!=='string'||!/[\p{L}\p{N}]/u.test(card.concept_key)||card.concept_key.length>300)throw Error('Thor needs a bounded, explicit concept identity for each Card.');
  if(card.duplicate_of!==null&&!existing.some(c=>c.id===card.duplicate_of))throw Error('Thor referenced an unknown duplicate Card. Saved response retained.');
  const design=bindAvatarUses(plan,validateThor(resolveEvidence(card,chunk),chunk));
  if(Buffer.byteLength(JSON.stringify(design))>128*1024)throw Error('One Card design exceeds its bounded response size. Saved output retained.');
  return design;
 });
 if(chunk.tarotSlots){
  const goals=chunk.tarotSlots;
  if(!cards.length||cards.length>goals.length||new Set(cards.map(c=>c.concept_key)).size!==cards.length||cards.some(c=>!goals.some(g=>g.slot===c.concept_key)))throw Error('Tarot page contains zero, repeated, or unplanned slots. Saved output retained.');
  const accepted=goals.filter(goal=>cards.some(c=>c.concept_key===goal.slot));
  return {...value,has_more:accepted.length<goals.length,coverage_note:value.coverage_note.trim()||`Exact slot coverage validated locally: ${accepted.map(goal=>goal.slot).join(', ')}.`,cards:accepted.map(goal=>{
   const card=cards.find(c=>c.concept_key===goal.slot);
   if(card.duplicate_of!==null||card.title!==goal.title)throw Error('Tarot slot, title or duplicate identity does not match the frozen guide. Saved output retained.');
   const actual=card.avatar_uses.map(a=>a.avatar_id).sort();
   if(JSON.stringify(actual)!==JSON.stringify([...goal.cast].sort()))throw Error('Tarot Avatar cast does not match the frozen guide. Saved output retained.');
   return card;
  })};
 }
 return wisdom.deep(plan)?wisdom.validatePage(value,chunk,cards):{...value,cards};
}
const conceptDigest=key=>hash(key.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim());
module.exports={leo,thor,validatePage,validateLeo,conceptDigest,validateTarotGuide};
