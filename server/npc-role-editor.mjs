import {open, lstat} from "node:fs/promises";
import {constants} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {roleEdition,selectedDraft} from "../src/domain/npc-role-binding.js";

// The operator pack is a versioned local input outside the static tree.
// Do not read the Avatar store, Mind, shared layers or public seed on this path.
export async function readRolePack(stateRoot) {
  const dir = join(stateRoot,"npc-roles");
  if (!(await lstat(dir)).isDirectory()) throw Error("No private edition");
  const file = await open(join(dir,"review.json"),constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 262144 || info.size < 1 || (info.mode & 0o077)) throw Error("Not a private file");
    const bytes = Buffer.alloc(info.size);
    if ((await file.read(bytes,0,info.size,0)).bytesRead !== info.size ||
        createHash("sha256").update(bytes).digest("hex") !== roleEdition) throw Error("Edition changed");
    return JSON.parse(bytes.toString("utf8"));
  } finally { await file.close(); }
}

export async function npcRoleResponse({trusted, id, image, load}) {
  if (trusted !== true) return [403,{error:"local_editor_required"}];
  const unavailable = [404,{error:"role_unavailable"}];
  if (!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(id) || !/^[0-9a-f]{64}$/.test(image)) return unavailable;
  try {
    const row = selectedDraft(await load(),id,image);
    return row ? [200,{row}] : unavailable;
  } catch { return unavailable; }
}
