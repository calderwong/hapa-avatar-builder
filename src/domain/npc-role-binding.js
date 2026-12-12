// Editorial selection only. This never authorizes a host, a skill or an action.
export const roleEdition = "548799f59d4f9029bdd70f535c6e7ff3c0facae236d6aa8ed7a588c31e6f9138";
const hex = value => /^[0-9a-f]{64}$/.test(value || "");
export function motionAnchor(avatar, selectedId) {
  if (!selectedId || avatar?.id !== selectedId || avatar.overwindProjection === "compact" ||
      avatar.readOnly || avatar.projectionOnly || !Array.isArray(avatar.assets)) return null;
  const matches = avatar.assets.filter(asset => {
    const atlas = asset?.metadata?.spriteAtlas;
    return asset?.type === "image" && atlas?.review === "candidate" && atlas.avatarId === selectedId && hex(atlas.sha256) &&
      asset.id === "game-sprites-" + selectedId + "-" + atlas.sha256.slice(0, 20) &&
      asset.uri === "/media/sprites-" + atlas.sha256 + ".png" &&
      asset.requirementId === "motion_avatar_source";
  });
  if (matches.length !== 1) return null;
  const asset = matches[0], atlas = asset.metadata.spriteAtlas;
  const slots = avatar.slots?.filter(slot => slot.assetId === asset.id);
  if (slots?.length !== 1 || slots[0].required !== false || slots[0].requirementId !== asset.requirementId ||
      slots[0].id !== asset.processing?.slotId || asset.metadata.systemMedia?.latestRelationship?.ownerId !== selectedId) return null;
  return { id: selectedId, key: asset.id, image: atlas.sha256, provisional: atlas.provisional === true };
}
export function fits(row, anchor) {
  return Boolean(anchor && row?.id === anchor.id && row?.draft?.avatarId === anchor.id &&
    row.key === anchor.key && row.image === anchor.image && row.provisional === anchor.provisional &&
    hex(row.pin) && hex(row.revision) && hex(row.proposal));
}
export function selectedDraft(packet, id, image) {
  if (packet?.schema !== "hapa.npc.editor/v1" || !hex(packet.source) ||
      !Array.isArray(packet.rows) || packet.rows.length > 128 || !hex(image)) return null;
  const matches = packet.rows.filter(r => r?.id === id);
  const row = matches[0];
  if (matches.length !== 1 || !row || row.builder !== packet.source ||
      !fits(row,{id,key:"game-sprites-" + id + "-" + image.slice(0,20),image,provisional:row.provisional})) return null;
  return row;
}
