#!/usr/bin/env node
import { catalog, readResearchJSON, verifyResearchReceipt } from '../server/audio-atlas-research.mjs';

export async function researchCommand(op,args) {
 if(op==='catalog'&&args.length===0)return {candidates:catalog,automatic:false,production_defaults_changed:false};
 if(op==='normalize'){
  const [id,raw,a,k]=args;
  if(args.length!==4||!a?.startsWith('--audio=/')||!k?.startsWith('--source-kind='))throw Error('Usage: node cli/audio-atlas.mjs research normalize CANDIDATE /ABSOLUTE/RAW.json --audio=/ABSOLUTE/PCM.wav --source-kind=synthetic');
  const {normalizeResearchReceipt}=await import('../server/audio-atlas-research-normalize.mjs');
  return normalizeResearchReceipt(id,{audio:a.slice(8),raw,sourceKind:k.slice(14)});
 }
 if(op!=='verify'||args.length!==3)throw Error('Usage: node cli/audio-atlas.mjs research catalog | research verify RECEIPT --audio=/ABSOLUTE/FILE --raw=/ABSOLUTE/RAW.json');
 const [file,...rest]=args;
 const options=Object.fromEntries(rest.map(s=>{
  const hit=s.match(/^--(audio|raw)=(\/.+)$/);
  if(!hit)throw Error('research_local_file_required');
  return [hit[1],hit[2]];
 }));
 if(!options.audio||!options.raw)throw Error('research_source_and_raw_required');
 const value=readResearchJSON(file);
 const receipt=value?.ok===true&&Object.keys(value).length===2&&Object.hasOwn(value,'data')?value.data:value;
 return verifyResearchReceipt(receipt,options);
}
