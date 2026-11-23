// Serialize edits from this live UI only. Failed saves hold later queued edits;
// no retry, server rebase, timer or recovered-draft replay is hidden here.
export function createAvatarSaveQueue(send) {
  const active = new Map();
  return avatar => {
    let lane=active.get(avatar.id);
    if(!lane){lane={tail:Promise.resolve(),heads:new Set(),saved:null,pending:0};active.set(avatar.id,lane);}
    lane.pending++;
    const result=lane.tail.then(async()=>{
      let input=avatar;
      const revision=JSON.stringify(avatar.mindOwner?.revision);
      if(lane.saved?.mindOwner && lane.heads.has(revision))input={...avatar,mindOwner:lane.saved.mindOwner,updatedAt:lane.saved.updatedAt};
      const saved=await send(input);
      lane.heads.add(revision);lane.heads.add(JSON.stringify(saved.mindOwner?.revision));lane.saved=saved;
      return {saved, acceptedRevisions:[...lane.heads]};
    });
    lane.tail=result;
    return result.finally(()=>{if(--lane.pending===0)active.delete(avatar.id);});
  };
}
