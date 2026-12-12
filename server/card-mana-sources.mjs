// Native card IDs stay distinct even when the same artwork occurs on several cards.
// Read projections only. No library normalization side effects or network reads.
import { readFile, realpath, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const stores = {
  avatar: ['avatar-store.json','HAPA_AVATAR_STORE'],
  item: ['item-manager-store.json','HAPA_ITEM_STORE'],
  scene: ['scene-store.json','HAPA_SCENE_STORE'],
  song: ['hapa-songs-store.json','HAPA_SONG_STORE'],
  tarot: ['tarot-store.json','HAPA_TAROT_STORE']
};
const list = x => Array.isArray(x) ? x : [];
const video = a => a?.type === 'video' || /^video\//i.test(a?.mimeType) || /\.(mp4|m4v|webm|mov)([?#]|$)/i.test(a?.uri);
const image = a => a?.uri && !video(a) && (a.type === 'image' || /^image\//i.test(a.mimeType) || /^data:image\/|\.(png|jpe?g|webp|avif|heic|gif|svg)([?#]|$)/i.test(a.uri));
const area = a => Number(a?.width || a?.metadata?.width || a?.metadata?.naturalWidth || a?.processing?.width || 0) *
  Number(a?.height || a?.metadata?.height || a?.metadata?.naturalHeight || a?.processing?.height || 0);
const byArea = (a,b) => area(b)-area(a) || String(a.name||a.title||'').localeCompare(b.name||b.title||'',undefined,{numeric:true,sensitivity:'base'});
function poster(a) {
  const frames = list(a?.metadata?.frames || a?.state?.keyframes);
  const first = frames.find(f => f.marker === 'first') || frames[0];
  return a?.posterUri || a?.thumbnailUri || a?.thumbnail?.uri || a?.metadata?.thumbnailUri || a?.metadata?.thumbnail?.uri ||
    first?.thumbnail?.uri || first?.thumbnailUri || first?.uri || '';
}
function face(kind, obj, uri, id = obj.id || obj.cardId) {
  if (id == null || id === '') throw Error('Missing '+kind+' Card identity');
  return {kind,id:String(id),title:String(obj.title || obj.primaryName || obj.name || id),uri:typeof uri==='string' ? uri : ''};
}
function itemFace(card) {
  // Match the explicit high-resolution pair used in chooseProductionCardMedia.
  const assets = list(card.mediaAssets);
  const stills = assets.filter(image).sort(byArea);
  const videos = assets.filter(a => a.uri && video(a)).sort(byArea);
  const key = uri => String(uri||'').split('?')[0].replace(/^https?:\/\/[^/]+/,'');
  const links = [...list(card.tarotCard?.mediaLinks), ...list(card.episodeCard?.mediaLinks)];
  const pairs = links.filter(link=>link.videoUri).map((link,i)=>{
    const still=stills.find(a=>key(a.uri)===key(link.imageUri));
    const loop=videos.find(a=>key(a.uri)===key(link.videoUri));
    return {uri:link.imageUri || link.posterUri || poster(loop),score:area(still)+area(loop)-i};
  }).sort((a,b)=>b.score-a.score);
  return pairs[0]?.uri || stills[0]?.uri || card.highResImageUri || card.imageUri ||
    links.find(l=>l.imageUri)?.imageUri || poster(videos[0]) || assets.map(poster).find(Boolean) ||
    card.creatorProfile?.profilePhotos?.youtube || card.sponsorProfile?.logo || '';
}
function avatarFaces(avatar) {
  const assets=list(avatar.assets);
  if(avatar.isHellWeek) return [face('hell-week',avatar,assets.find(image)?.uri)];
  const byId=new Map(assets.map(a=>[a.id,a]));
  const closeups=list(avatar.slots).filter(s=>s.requirementId==='closeup_emotions').map(s=>byId.get(s.assetId)).filter(Boolean);
  closeups.push(...assets.filter(a=>a.requirementId==='closeup_emotions'&&!closeups.includes(a)));
  const portrait=closeups.find(a=>image(a)&&a.metadata?.defaultForSection) ||
    closeups.find(a=>image(a)&&a.processing?.defaultForSection) || closeups.find(image);
  const hero=portrait || assets.find(a=>image(a)&&a.requirementId==='fullbody_concept_art') ||
    assets.find(a=>image(a)&&a.requirementId==='character_dossier') || assets.find(image);
  const rows=[face('avatar',avatar,hero?.uri || avatar.imageUri)];
  // Avatar theme Draw cards have a distinct identity and a featured loop poster.
  const rank=a=>(list(a.tags).includes('hero')?4:0)+(a.requirementId==='fullbody_concept_art'?3:0)+
    (a.parentAssetId || a.state?.startFrameAssetId?2:0)+(a.requirementId==='video_reverse_loops'?1:0);
  const loops=assets.filter(a=>a.type==='video' && a.uri).sort((a,b)=>rank(b)-rank(a)||byArea(a,b));
  const featured=loops.find(a=>list(a.tags).includes('hero')||a.requirementId==='loops')||loops[0];
  if(featured) rows.push(face('avatar-tarot',avatar,poster(featured)||portrait?.uri));
  return rows;
}
function sceneFace(scene) {
  const assets=list(scene.assets);
  const slots=list(scene.mediaSlots).filter(s=>s.requirementId==='scene_images'&&s.assetId)
    .sort((a,b)=>Number(a.required===false)-Number(b.required===false));
  const still=slots.map(s=>assets.find(a=>a.id===s.assetId)).find(image)||assets.find(image);
  return scene.imageUri || still?.uri || assets.filter(video).map(poster).find(Boolean);
}
export function cardsFromStore(kind,store) {
  function requireRows(key) {
    const rows=Array.isArray(store)?store:store?.[key];
    if(!Array.isArray(rows))throw Error('Unreadable '+kind+' store. Expected '+key);
    return rows;
  }
  switch(kind){
    case 'avatar':return requireRows('avatars').flatMap(avatarFaces);
    case 'item':return requireRows('cards').map(c=>face(kind,c,itemFace(c)));
    case 'scene':return [
      ...requireRows('scenes').map(s=>face(kind,s,sceneFace(s))),
      ...list(store.places).map(p=>face('place',p,p.placeCard?.imageUri || p.placeCard?.asset?.uri || p.imageUri))
    ];
    case 'song':return requireRows('songs').map(s=>face(kind,s,s.audio?.coverUri || s.coverUri ||
      list(s.media).find(m=>image(m)&&/cover/i.test(m.role||m.requirementId))?.uri,s.id||s.cardId||s.songId));
    case 'tarot':return requireRows('cards').map(c=>{
      const stills=list(c.assets).filter(image);
      const primary=[c.asset,...stills].find(a=>image(a)&&a.id&&a.id===c.primaryAssetId);
      return face(kind,c,primary?.uri || (image(c.asset)?c.asset.uri:'') || stills[0]?.uri ||
        c.highResImageUri || c.imageUri || poster(c.asset));
    });
    case 'reference':return requireRows('records').map(r=>face(kind,r.card,r.artifacts?.image?.uri || r.artifacts?.image?.path));
    default:throw Error('Unknown Card source '+kind);
  }
}

// Registry exports can omit coverPath even when an exact playlist folder
// contains its own cover. Never search by title, artist, slug or nearby track.
async function verifiedSongCover(track,playlists) {
  if(!track?.id || !path.isAbsolute(track.localPath||'')) return '';
  try {
    const base=await realpath(playlists);
    const folder=path.dirname(await realpath(track.localPath));
    if(!folder.startsWith(base+path.sep) || path.basename(path.dirname(folder))!=='songs')return '';
    const metadata=await realpath(path.join(folder,'metadata.json'));
    if(path.dirname(metadata)!==folder || (await stat(metadata)).size>1024*1024)return '';
    if(JSON.parse(await readFile(metadata,'utf8')).id!==track.id)return '';
    for(const name of ['cover.jpeg','cover.jpg','cover.png']) {
      const local=path.join(folder,name);
      if(existsSync(local) && await realpath(local)===local && (await stat(local)).isFile())return local;
    }
  } catch { /* Keep the original pending reference on unavailable or invalid metadata. */ }
  return '';
}

export async function resolveSongCovers(cards,options={}) {
  const root=process.env.HAPA_SONG_REGISTRY_ROOT || path.join(homedir(),'Desktop','hapa-song-registry');
  const file=options.registry || process.env.HAPA_SONG_REGISTRY_DATA || path.join(root,'data','registry.json');
  const pattern=/^\/api\/(?:song-registry\/)?covers\/([^/?#]+)/;
  if(!cards.some(c=>c.kind==='song'&&pattern.test(c.uri)) || !existsSync(file))return cards;
  const store=JSON.parse(await readFile(file,'utf8'));
  const tracks=new Map(list(store.songs).map(s=>[s.id,s]));
  const playlists=options.playlists || path.join(homedir(),'Desktop','suno-library','playlists');
  const result=[];
  for(const c of cards){
    const id=c.kind==='song'&&c.uri.match(pattern)?.[1];
    let track;
    try{track=id&&tracks.get(decodeURIComponent(id));}
    catch{result.push(c);continue;}
    const name=track?.raw?._hapaPlaylistExport?.coverPath || await verifiedSongCover(track,playlists);
    result.push(name&&path.isAbsolute(name)?{...c,uri:pathToFileURL(name).href}:c);
  }
  return result;
}
export async function loadCardSources(root,overrides={}) {
  const records=[];
  for(const [kind,[name,env]] of Object.entries(stores)){
    const file=overrides[kind] || process.env[env] || path.join(root,'data',name);
    const rows=cardsFromStore(kind,JSON.parse(await readFile(file,'utf8')));
    records.push(...(kind==='song'?await resolveSongCovers(rows,overrides):rows));
  }
  return records;
}

// Mirror the Builder's read-only Hell Week tree. Children supply art for a
// parent when needed, but are not independent Avatar Builder card identities.
async function hellWeekFaces(file) {
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:true});
  let rows;
  try {
    rows=db.prepare(`SELECT id,name,parent_id,media_kind,media_local_path,thumbnail,
      CASE WHEN json_valid(metadata_json) THEN coalesce(json_extract(metadata_json,'$.mediaLocalPath'),
      json_extract(metadata_json,'$.representativeMediaLocalPath')) END AS media
      FROM cards WHERE (hellweek_run_id IS NOT NULL OR (parent_id IS NOT NULL AND parent_id != ''))
      AND coalesce(is_deleted,0)=0`).all();
  } finally { db.close(); }
  const children=new Map(), parents=[];
  for(const row of rows){
    const key=String(row.parent_id||'');
    if(!key||key==='0'||key==='1')parents.push(row);
    else{
      if(!children.has(key)) children.set(key,[]);
      children.get(key).push(row);
    }
  }
  const imageDir=path.join(path.dirname(file),'wormhole','card-images')+path.sep;
  function firstStill(row) {
    const next=[row], seen=new Set();
    let missing='';
    while(next.length){
      const entry=next.pop();
      if(seen.has(entry.id))continue;
      seen.add(entry.id);
      const child=children.get(String(entry.id))||[];
      for(let i=child.length-1;i>=0;i--)next.push(child[i]);
      const uri=entry.media_local_path || entry.thumbnail || entry.media || '';
      if(!uri || entry.media_kind==='video'||video({uri})) continue;
      let local;
      try {local=path.normalize(uri.startsWith('file:') ? fileURLToPath(uri):decodeURIComponent(uri));}
      catch {continue;}
      if(!local.startsWith(imageDir))continue;
      const url=pathToFileURL(local).href;
      if(existsSync(local))return url;
      if(!missing)missing=url;
    }
    return missing;
  }
  return parents.map(p=>face('hell-week',p,firstStill(p)));
}

export async function loadExtraCardSources(root,overrides={}) {
  const reference=overrides.reference || path.join(root,'data','echo-reference-animated-media.json');
  const hellWeek=overrides.hellWeek || process.env.HAPA_DEV_PROTO_DB ||
    path.join(homedir(),'Library','Application Support','hapa-ag','persistence.db');
  const result=[];
  for(const [kind,file] of [['reference',reference],['hell-week',hellWeek]]) {
    try{
      const rows=kind==='reference'
        ?cardsFromStore(kind,JSON.parse(await readFile(file,'utf8')))
        :await hellWeekFaces(file);
      result.push(...rows);
    }catch(error){
      if(typeof overrides.onUnavailable!=='function')throw error;
      overrides.onUnavailable(kind,error);
    }
  }
  return result;
}

export function cardSourcePaths(root,kind) {
  if(kind==='reference')return [path.join(root,'data','echo-reference-animated-media.json')];
  if(kind==='hell-week'){
    const file=process.env.HAPA_DEV_PROTO_DB || path.join(homedir(),'Library','Application Support','hapa-ag','persistence.db');
    return [file,file+'-wal'];
  }
  const [name,env]=stores[kind];
  const file=process.env[env] || path.join(root,'data',name);
  if(kind==='song')return [file,process.env.HAPA_SONG_REGISTRY_DATA ||
    path.join(process.env.HAPA_SONG_REGISTRY_ROOT || path.join(homedir(),'Desktop','hapa-song-registry'),'data','registry.json')];
  return [file];
}

export async function readCardFamily(root,kind,readJson) {
  const [file]=cardSourcePaths(root,kind);
  if(kind==='hell-week')return hellWeekFaces(file);
  const rows=cardsFromStore(kind,readJson?await readJson(file):JSON.parse(await readFile(file,'utf8')));
  return kind==='song'?resolveSongCovers(rows):rows;
}
