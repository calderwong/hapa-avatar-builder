// Post-commit work, plus import detection on access. No watcher or startup scan.
// Snapshot only the chosen face descriptors. Never retain or rewrite a native store.
import {statSync} from 'node:fs';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {cardsFromStore,cardSourcePaths,readCardFamily,resolveSongCovers} from './card-mana-sources.mjs';
import {getMana,currentFace,reconcile} from './card-mana.mjs';

const families={
  avatar:['avatar','avatar-tarot'],scene:['scene','place'],item:['item'],song:['song'],
  tarot:['tarot'],reference:['reference'],'hell-week':['hell-week']
};
const familyOf=new Map(Object.entries(families).flatMap(([family,kinds])=>kinds.map(k=>[k,family])));
const identity=(kind,id)=>JSON.stringify([kind,id]);

function revision(root,family) {
  return cardSourcePaths(root,family).map(file=>{
    const s=statSync(file,{bigint:true,throwIfNoEntry:false});
    return s?[s.dev,s.ino,s.ctimeNs,s.size].join(':'):'absent';
  }).join('|');
}

export function createCardMana(root, {readJson}={}) {
  const dirty=new Map(),seen=new Map(),errors=new Set(),faces=new Map();
  let draining,active;
  const pending=family=>active===family || dirty.has(family);
  async function drain(){
    await nextTurn();
    while(dirty.size){
      const [family,snapshot]=dirty.entries().next().value;
      active=family;
      dirty.delete(family);
      try{
        if(snapshot.failed)throw Error('Invalid card selection');
        const rows=snapshot.rows
          ?family==='song'?await resolveSongCovers(snapshot.rows):snapshot.rows
          :await readCardFamily(root,family,readJson);
        if(dirty.has(family))continue;
        await reconcile(root,rows,families[family]);
        faces.set(family,new Map(rows.filter(r=>r.uri&&!r.uri.startsWith('data:')).map(r=>[identity(r.kind,r.id),r])));
        errors.delete(family);
      }catch{
        // A broken input never retires known records or rolls back a successful save.
        errors.add(family);
        console.warn('[card-mana] Cannot reconcile '+family+'. Check source and index before retrying.');
      }finally{active=null;}
    }
    draining=null;
  }
  function changed(family,store){
    if(!Object.hasOwn(families,family))return;
    try{
      seen.set(family,revision(root,family));
      dirty.set(family,{rows:store?cardsFromStore(family,store):null});
    }catch{dirty.set(family,{failed:true});}
    draining ||= drain();
  }
  function status(){
    return {...getMana(root),queued:[...new Set([active,...dirty.keys()].filter(Boolean))],held:[...errors]};
  }
  async function get(kind,id){
    const family=familyOf.get(kind);
    if(!family || typeof id!=='string' || !id.trim() || id.length>2048)throw RangeError('Invalid card selector');
    // A family read catches imports from outside the UI. Inspect one selected
    // file on subsequent reads to catch an in-place replacement or restoration.
    if(!pending(family) && seen.get(family)!==revision(root,family))changed(family);
    if(!pending(family) && !errors.has(family)){
      const face=faces.get(family)?.get(identity(kind,id));
      if(face && !(await currentFace(root,face)) && !pending(family))changed(family);
    }
    if(pending(family))return {kind,id,status:'pending',telemetry:status()};
    if(errors.has(family))return {kind,id,status:'stale',reason:'source-or-index-unavailable',telemetry:status()};
    return getMana(root,kind,id);
  }
  return {changed,get,status,flush:()=>draining};
}

export async function cardManaResponse(service,url) {
  try{
    const payload=url.pathname==='/api/card-mana/status'?service.status()
      :await service.get(url.searchParams.get('kind'),url.searchParams.get('id'));
    return [200,payload];
  }catch(error){
    return error instanceof RangeError?[400,{error:'invalid_card_selector'}]:[503,{error:'index_unavailable'}];
  }
}
