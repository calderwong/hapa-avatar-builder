# Motion sources to a Hapa Mesh Avatar

November 16, 2026 · prototype authoring workflow and integration handoff.

Use the existing **Builder → Motion Avatar Sources** section to select exact
starting images. Keep all requested originals as primary shots. The downstream
Hapa Mesh Avatar authoring skill derives turns, expressions and gestures without
replacing the original set. A source image, generated branch, compiled puppet
and accepted performance are distinct records/states.

## Existing pickup route

Read [Motion Avatar Sources](MOTION_AVATAR_SOURCES.md). After the source save
queue syncs, retrieve:

```sh
node cli/avatar-builder.mjs attach '<exact-avatar-id>' --target motion-avatar --json
```

Or `GET /api/avatars/<exact-avatar-id>/attach?target=motion-avatar` on the actual
running Builder origin. Read `motionAvatarSources`, not a generic first image
from `baseReferences`. Preserve Avatar/asset/slot IDs, order, preferred flag,
original URI and source metadata. Resolve `/media/...` against Builder, verify
bytes and SHA-256, and distinguish compacted inline placeholders from retrievable
media. Do not guess from display names or create replacement Cards for missing
sources. Intake alone authorizes no generation, model start or paid request.

## Authoring handoff

Invoke `hapa-mesh-avatar-authoring` from the shared Hapa or Codex skill catalog.
The canonical package is Hapa Mesh Avatar's `packages/avatar-authoring`; its
owner guide is `docs/IMAGE_TO_PUPPET_WORKFLOW.md`. Second Brain discovery slugs:
`hapa-mesh-avatar-authoring-v1`, `hapa-mesh-avatar-workflow-v1` and
`hapa-mesh-avatar-lessons-v1`.

The handoff binds exact source occurrences/digests to a run, requested controls,
provider, budget, accepted base, branch dependencies and review evidence. Builder
association stays pending for directly supplied files until exact Card identity
is established. Source media remains source media; never replace it with a
prepared crop or finished rig. Share bytes by digest while retaining distinct
occurrences and history. Full generated media uses the declared external store;
do not upload another complete corpus merely to create a convenient local mirror.

GPT Image is one provider. A Hapa image node is another only when it supports
the required reference-edit operation. The existing
[Krea Edit adapter](KREA2_TAROT_DRAW_INTEGRATION.md) offers credential-safe
discovery, task and artifact routes; it is not an installed puppet build worker.
Its node currently rejects true outpaint/inpaint. Do not silently route cropped
arm completion through an unsupported preset or manufacture use assertions.

## Lessons to apply before expanding a batch

| Failure from the prototypes | Builder-facing consequence |
|---|---|
| Bella's eight original poses reduced to one frontal head | Export and preserve every selected source occurrence as a primary; order/preferred does not mean discard the rest. |
| Giant Bella hand / tiny Stella hands | Carry full source context and perspective; review anatomy before generating a gesture family. |
| Stella's cropped arms | Resolve requested framing before turns/gestures; preserve exact original as source alongside a prepared base. |
| Closed smile changed eyes/nose/brows | Constrain both texture and mesh to the intended expression region; source likeness cannot be inferred from a generation success. |
| Technical checks passed an identity-changing face | Keep automated, visual and human source decisions separate. Human corrections reopen affected quality claims. |
| Rework lost context | Carry frozen state, old preview and asset revision; never auto-dismiss user marks or overwrite sources. |

Both smile styles need explicit names, per-angle lineage and comparisons at equal
scale. Provide a compact final review pack plus uncertain exceptions. A smaller
vision model can screen one source/angle/change at a time; it cannot certify
unseen frames, ownership or identity from text metadata.

## Return boundary and next integration

The desired downstream result binds `hapa.avatar-performance-package.v1`, its
digest/revision, exact Avatar/source IDs, renderer, supported ranges, feedback
and independent qualification evidence. Use the current Mesh Avatar validator;
do not invent a Builder API for this return. **No automatic pickup, compilation
or performance-package attachment is installed by this documentation change.**

Next implementation should extend the existing source-role/attach-pack path and
native owner mutation interfaces, with recoverable job references and explicit
candidate/accepted state. Keep ordinary Avatar completeness unchanged: the
optional motion role is not another mandatory dossier/kit slot. Preserve UI/API/
CLI parity and the existing outbox/custody contract. A local package does not
mint, publish, canonize or confer voice/conversation capability.

## Reflection and provenance

Requested by Calder after the Bella/Stella iterations and the accepted direction
of Stella's identity-preserving recut on November 16. Authored by Codex /root;
exact current message ID is unavailable. Reuses Motion Avatar Sources, the
Mesh Avatar player/package and the existing Krea adapter; creates no replacement
store or service. The useful correction is to protect the original identity in
both art and composition, then judge the visible result. Second Brain indexes
this guide as `hapa-builder-mesh-avatar-authoring-v1`, preserving revisions.
