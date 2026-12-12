import assert from 'node:assert/strict';
import test from 'node:test';
import {cardsFromStore,resolveSongCovers} from '../server/card-mana-sources.mjs';

const still=(id,props={})=>({id,type:'image',uri:'/media/'+id+'.png',...props});
const clip=(id,props={})=>({id,type:'video',uri:'/media/'+id+'.mp4',metadata:{thumbnailUri:'/media/'+id+'-poster.jpg'},...props});

test('Card identity and source artwork survive aliases, without changing authoring data',()=>{
  const shared=still('shared',{thumbnailUri:'/media/preview.jpg'});
  const item={id:'x',title:'One',mediaAssets:[shared]};
  const tarot={id:'x',title:'Two',asset:shared};
  const before=structuredClone({item,tarot});
  const result=[...cardsFromStore('item',{cards:[item]}), ...cardsFromStore('tarot',{cards:[tarot]})];
  assert.deepEqual(result,[
    {kind:'item',id:'x',title:'One',uri:'/media/shared.png'},
    {kind:'tarot',id:'x',title:'Two',uri:'/media/shared.png'}
  ]);
  assert.deepEqual({item,tarot},before);
});

test('Avatar hero uses the slotted default expression while Draw uses its own featured still',()=>{
  const portrait=still('portrait',{requirementId:'closeup_emotions',metadata:{defaultForSection:true}});
  const other=still('other',{requirementId:'closeup_emotions'});
  const avatar={id:'a',primaryName:'Person',slots:[{requirementId:'closeup_emotions',assetId:portrait.id}],assets:[other,portrait,clip('idle'),clip('featured',{tags:['hero']})]};
  const records=cardsFromStore('avatar',{avatars:[avatar]});
  assert.deepEqual(records.map(({kind,id,uri})=>[kind,id,uri]),[
    ['avatar','a',portrait.uri],['avatar-tarot','a','/media/featured-poster.jpg']
  ]);
  assert.deepEqual(cardsFromStore('avatar',[{...avatar,isHellWeek:true}]).map(x=>x.kind),['hell-week']);
});

test('Use the selected Tarot asset and original paired Item file before previews or loop-only posters',()=>{
  const image=still('large',{width:200,height:200});
  const alt=still('alt');
  const loop=clip('video');
  const card={id:'one',asset:alt,assets:[image,alt,loop],primaryAssetId:image.id};
  assert.equal(cardsFromStore('tarot',[card])[0].uri,image.uri);
  const draw={id:'two',mediaAssets:[loop,image,alt],tarotCard:{mediaLinks:[{videoUri:loop.uri,imageUri:alt.uri}]}};
  assert.equal(cardsFromStore('item',[draw])[0].uri,alt.uri);
  assert.equal(cardsFromStore('item',[{...draw,tarotCard:null}])[0].uri,image.uri);
  assert.equal(cardsFromStore('item',[{id:'three',mediaAssets:[loop]}])[0].uri,'/media/video-poster.jpg');
});

test('Scene slots, reference art and explicit covers only. Missing artwork remains unavailable',async()=>{
  const scene={id:'s',mediaSlots:[{requirementId:'scene_images',assetId:'front'}],assets:[still('other'),still('front')]};
  const world=cardsFromStore('scene',{scenes:[scene],places:[{id:'p',placeCard:{imagePrompt:'text'}}]});
  assert.deepEqual(world.map(x=>x.uri),['/media/front.png','']);
  const uri='data:image/png;base64,example';
  assert.equal(cardsFromStore('reference',{records:[{card:{id:'r'},artifacts:{image:{uri}}}]})[0].uri,uri);
  const songs=cardsFromStore('song',{songs:[{id:'a',media:[still('unrelated')]},{id:'b',audio:{coverUri:uri}}]});
  assert.deepEqual((await resolveSongCovers(songs)).map(x=>x.uri),['',uri]);
  assert.throws(()=>cardsFromStore('item',{}),/Expected cards/);
  assert.throws(()=>cardsFromStore('tarot',[{}]),/identity/);
});
