const { evidenceChoices } = require('./hell-week-contract.cjs');
const MAX_LESSONS_PER_SECTION = 48;
const reasons = ['not-transferable','unsupported'];
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const str={type:'string'};
const deep=plan=>plan.wisdomDepth==='deep'&&!plan.tarotGuide;
const excerptIds=chunk=>evidenceChoices(chunk).map((_,i)=>`excerpt-${i+1}`);
const compact=(value,min,max)=>typeof value==='string'&&value.trim().length>=min&&value.trim().length<=max;
function validateGuide(raw){
  if(raw?.schema!=='hapa.hell-week.wisdom-guide.v1'||!/^[a-f0-9]{64}$/.test(raw.sourceSha256)||!raw.sections||typeof raw.sections!=='object'||Array.isArray(raw.sections))throw Error('Invalid reviewed wisdom guide.');
  const sections=Object.entries(raw.sections);
  if(!sections.length||sections.length>64)throw Error('Reviewed wisdom guide section count is invalid.');
  for(const [id,candidates] of sections){
    if(!/^section-[1-9][0-9]*$/.test(id)||!Array.isArray(candidates)||candidates.length>MAX_LESSONS_PER_SECTION)throw Error('Malformed reviewed wisdom section.');
    for(const candidate of candidates)if(!compact(candidate.lesson,3,260)||!compact(candidate.decision_it_changes,8,540)||!compact(candidate.excerpt,3,160))throw Error('Reviewed wisdom candidate lacks a bounded lesson, decision, or literal excerpt.');
  }
  return {schema:raw.schema,sourceSha256:raw.sourceSha256,sections:Object.fromEntries(sections)};
}
function reviewedCandidates(guide,chunk) {
  const choices=evidenceChoices(chunk);
  return (guide.sections[chunk.id]||[]).map(({lesson,decision_it_changes,excerpt},i)=>{
    const index=choices.indexOf(excerpt);
    if(index<0)throw Error('Reviewed wisdom guide anchor changed or belongs to a different source section.');
    return {id:`w${i+1}`,lesson,decision_it_changes,evidence_excerpt_id:`excerpt-${index+1}`,attribution:'operator-reviewed'};
  });
}
function extendLeo(spec,context,chunks) {
  for(const c of chunks){
    const entry=spec.schema.properties.preparation.properties[c.id];
    entry.properties.wisdom_candidates={type:'array',maxItems:MAX_LESSONS_PER_SECTION,items:obj({
      lesson:str,decision_it_changes:str,evidence_excerpt_id:{type:'string',enum:excerptIds(c)}
    })};
    entry.required.push('wisdom_candidates');
    context.chunks.find(x=>x.chunk_id===c.id).source_excerpts=evidenceChoices(c).map((text,i)=>({id:`excerpt-${i+1}`,text}));
  }
  spec.instructions+=' WISDOM COVERAGE: Inspect the whole source for distinct reusable decisions before writing a summary. Inventory what someone could do differently: rules, skills, tradeoffs, exceptions, failure recovery, before/after corrections, or lessons supported by examples. In a dialogue, prior context is not a substitute for the actual decision or correction. In a document, use headings as prompts to inspect, not automatic Cards. Separate concepts when each changes a different decision; do not combine a list of independent practices into one theme. For each candidate explain when it would matter and select one substantive literal excerpt ID, not a heading by itself if a specific passage is available. Not every detail, repeated example, alternative presentation, greeting, or unsupported claim needs a Card. An empty inventory is correct for a section without reusable guidance. Do not add a quota or invent material.';
}
function validatePreparation(preparation,chunks) {
  const map=new Map(chunks.map(c=>[c.id,c]));
  for(const entry of preparation.preparation){
    const candidates=entry.wisdom_candidates, chunk=map.get(entry.chunk_id);
    if(!Array.isArray(candidates)||candidates.length>MAX_LESSONS_PER_SECTION)throw Error('LEO omitted or overflowed the wisdom inventory; saved response retained.');
    const excerptSet=new Set(excerptIds(chunk));
    const titles=new Set();
    entry.wisdom_candidates=candidates.map(({lesson,decision_it_changes,evidence_excerpt_id},i)=>{
      if(!compact(lesson,3,260)||!compact(decision_it_changes,8,540)||!excerptSet.has(evidence_excerpt_id))throw Error('LEO wisdom candidate lacks scoped decision or exact evidence.');
      const normalized=lesson.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
      if(!normalized||titles.has(normalized))throw Error('LEO returned repeated wisdom candidates.');
      titles.add(normalized);
      return {id:`w${i+1}`,lesson:lesson.trim(),decision_it_changes:decision_it_changes.trim(),evidence_excerpt_id};
    });
  }
  return preparation;
}
function extendThor(spec,card,chunk,plan) {
  const ids=chunk.wisdomCandidates.map(c=>c.id);
  card.properties.wisdom_candidate_id={type:'string',enum:[...ids,'independent']};
  card.required.push('wisdom_candidate_id');
  spec.schema.properties.wisdom_omissions={type:'array',maxItems:MAX_LESSONS_PER_SECTION,items:obj({
    candidate_id:{type:'string',...(ids.length?{enum:ids}:{})},reason:{type:'string',enum:reasons},explanation:str
  })};
  spec.schema.required.push('wisdom_omissions');
  spec.instructions+=' WISDOM COVERAGE: Check PRIMARY SOURCE independently of LEO. Each useful Card teaches one decision, with a trigger, a distinct action or distinction, and a consequence or failure case. Prefer an applicable narrow rule over a broad recap. Give each covered candidate its own Card or explicitly link that same concept through duplicate_of; include the candidate’s exact excerpt ID in the Card evidence. Return wisdom_candidate_id=independent only for a source-grounded, useful idea not in the remaining or resolved inventories. Do not create a Card for genuinely non-transferable or unsupported material; use wisdom_omissions with a specific source-based explanation. Never discard a candidate just because the page is full. A real disagreement can teach a contrast. A visual variation or second example alone is not a new lesson. Explain the stopping condition; use has_more if a useful concept remains, and the host will continue while a candidate is unaccounted for.';
  const input=JSON.parse(spec.input);
  input.leo={set_name:input.leo.set_name,summary:input.leo.summary?.slice(0,2000),preparation:input.leo.preparation?.filter(p=>p.chunk_id===chunk.id).map(({wisdom_candidates,...p})=>p)};
  input.wisdom_candidates_remaining=chunk.wisdomCandidates;
  input.wisdom_candidates_resolved=chunk.wisdomResolved;
  if(plan.wisdomGuide){
    input.other_sections_already_planned=Object.entries(plan.wisdomGuide.sections).filter(([id])=>id!==chunk.id).flatMap(([,cs])=>cs.map(c=>c.lesson));
    spec.instructions+=' EDITORIAL GUIDE: Remaining candidates were independently reviewed against the exact source. Prioritize these precise decisions over generic summaries. Use each candidate ID at most once and reproduce its assigned source excerpt ID as one of the evidence IDs. Use up to two additional strong excerpts. Do not recast a lesson planned in another section unless the current source has a genuinely independent decision not captured there. Discovery is not an assertion that a proposed design has shipped.';
  }
  spec.input=JSON.stringify(input);
}
function validatePage(value,chunk,cards) {
  if(!Array.isArray(value.wisdom_omissions)||value.wisdom_omissions.length>MAX_LESSONS_PER_SECTION)throw Error('Thor omitted or overflowed the wisdom disposition list.');
  const pending=new Map(chunk.wisdomCandidates.map(c=>[c.id,c]));
  const processed=new Map();
  for(const card of cards){
    const id=card.wisdom_candidate_id;
    if(id==='independent')continue;
    const candidate=pending.get(id);
    if(!candidate||processed.has(id)||!card.evidence_quote_ids?.includes(candidate.evidence_excerpt_id))throw Error('Thor Card coverage is repeated, out of scope, or missing the exact candidate evidence.');
    processed.set(id,{candidate_id:id,status:'covered',concept_key:card.concept_key});
  }
  for(const omission of value.wisdom_omissions){
    const {candidate_id,reason,explanation}=omission;
    if(!pending.has(candidate_id)||processed.has(candidate_id)||!reasons.includes(reason)||!compact(explanation,12,640))throw Error('Invalid or overlapping Thor wisdom omission.');
    processed.set(candidate_id,{candidate_id,status:'omitted',reason,explanation:explanation.trim()});
  }
  return { ...value, cards, wisdomDispositions:[...processed.values()],has_more:value.has_more||processed.size<pending.size };
}
module.exports={ deep,validateGuide,reviewedCandidates,extendLeo,validatePreparation,extendThor,validatePage };
