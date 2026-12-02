# Echo song video cuts from overlapping H3 takes

Status: local prototype, qualified with American Kings; human creative acceptance remains separate. Owner: Avatar Builder for Song records, saved cuts and playback; Hapa MLX Station for native H3 inference and artifacts. This is an agent-operated workflow with reusable planning, rendering and publication CLIs, not a new unattended album service.

## Source-clock editing

A take anchored at song time `s` represents `[s, s+9)` seconds. At song time `t`, use frame `round((t-s)*24)` from that take. Both sides of every dissolve must represent the **same song time**. Do not sequentially crossfade whole nine-second files: that changes the duration and loses lyric alignment. Never loop, stretch or move a take to conceal a missing source window.

The default generation cadence is **four seconds**, not four musical beats. Generate nine-second windows at 0, 4, 8… seconds. The final window may have explicitly recorded silence padding beyond the master. Select three-to-nine-second scenes within those handles. This first edit uses roughly four-second scenes and measured drum-onset candidates within 300 ms after each anchor. These are onset candidates, not a validated beat grid or proof the model followed the music.

Transitions are incoming blends of 6 frames at strong nearby onsets, 10 near other onsets, or 16 for quieter/unknown timing. They change pixels without shortening time. Each edited block includes its incoming blend; Echo's transition is `cut` to avoid adding another dissolve. First/last fades are 12/18 frames. The final MP4 concatenates the blocks and uses one uninterrupted original master at 1×; generated audio is discarded. AAC is a listening encode, not byte-identical PCM.

## Start with a song

Resolve the exact Builder Song ID, original master bytes/duration, existing keyframes, lyric timing confidence, Reference Atlas/notebook direction, and a saved parent cut. Reuse completed takes first. Preserve original lyrics, images and cuts. The `hapa-echo-keyframes` skill owns missing stills; this workflow does not imply a fresh image budget.

For new H3 takes, read the current Station job schema and runtime receipt. The locally qualified American Kings recipe was `ref-turbo4`, exact attention, 960×544, 226 native frames at 24 fps, four steps, reference-image short edge 544, seed 30112026; editing uses the first 216 frames (nine seconds). A seed is an experiment control, not an artistic requirement. pi-H3 two-step was separately qualified for silent first/last-frame card loops; do not substitute it for audio-reference generation without new qualification.

Each request keeps the actual keyframe and its digest, exact audio slice and master digest, sample start/end, padding, prompt, lyric span IDs and timing confidence, cast/reference IDs, model/profile/seed, request digest and stable idempotency key. Imported content remains in the existing external Station store; don't export another permanent native copy. One serial job at a time; persist dispatch and returned job ID before advancing. Reconcile an uncertain submission by its ID rather than automatically resubmitting. Resume completed records, not the old paused controller. Generation requires the current task's scope and estimated runtime/storage budget; no paid fallback.

Prompt structure learned from the accepted trials:

1. Continue the visible starting pose, identity, environment and Hapa materials/colors from the chosen keyframe.
2. Name one concrete dominant action that starts early and visibly travels through the scene.
3. Name one localized light or environmental response to the attached audio rhythm; keep the rest coherent.
4. Use a calm camera so motion is legible. Tie the ending pose/object/color to the following shot where useful.
5. Reference the relevant lyric meaning without adding a new plot event for every line. Include actual image **and audio** references; text about music alone is not audio conditioning. Review motion and musical response separately from aesthetic fidelity.

Station CLI shape (use its installed Python environment, current base URL and verified job JSON):

```sh
python -m hapa_media_node.h3.cli --base-url "$h3_url" generate \
  --job "$request_json" --ref-image "$keyframe" --ref-audio "$audio_chunk" \
  --acceleration ref-turbo4 --attention exact --async --idempotency-key "$request_key"
```

`fps:24` is in job JSON; the current CLI does not expose an `--fps` flag. Credentials come from the existing owner configuration, never the prompt or documentation. Inspect a canary before a full generation run; retain poor takes and append replacement attempts rather than erasing provenance.

## Plan, render, register

Prepare `takes.json` with one selected completed take per window. Paths refer to existing media, not copies. All takes must be 24 fps, the same dimensions and long enough for the selected scene plus outgoing transition handles. `generation` is carried through to the cut manifest and can reference the original detailed receipt.

```json
{
  "master": "/registered/existing/song.wav",
  "masterSha256": "64-hex-sha256",
  "duration": 243.657292,
  "fps": 24,
  "clips": [
    {"songStartSeconds": 0, "durationSeconds": 9,
     "path": "/registered/existing/take.mp4", "sha256": "64-hex-sha256",
     "jobId": "native-job-id", "generation": {
       "receiptPath": "/registered/run/scene-000.json",
       "keyframeId": "existing-frame-id", "audioStartSample": 0,
       "audioEndSample": 432000, "sampleRate": 48000,
       "paddingSeconds": 0, "timingConfidence": "source-aligned"
     }}
  ]
}
```

The example shows the row shape; an actual manifest must cover the **whole** master. Optional onset JSON is `{ "method": "measurement and qualification", "events": [{"source_seconds":4.12,"strength":0.7}] }`. Without it, use the anchor grid and gentle transitions. The legacy `--source-edit` adapter accepts the existing American Kings director EDL.

Run from the verified Builder checkout:

```sh
python3 -B scripts/echo-overlap-cut.py plan --takes "$takes" \
  --song-id "$song_id" --title "$title" --store-root "$registered_external_root" \
  --output "$new_cut_directory"
python3 -B scripts/echo-overlap-cut.py render "$new_cut_directory/cut.json" --limit 2
# Inspect the two canary blocks, then resume the same manifest:
python3 -B scripts/echo-overlap-cut.py render "$new_cut_directory/cut.json"
python3 -B scripts/echo-overlap-publish.py --root "$builder_root" \
  --manifest "$new_cut_directory/cut.json" --parent "$saved_parent_cut_id" \
  --recovery "$local_recovery_directory" --base "$builder_api"
# Inspect the prepared fork/media requests; --apply performs the authorized registration:
python3 -B scripts/echo-overlap-publish.py --root "$builder_root" \
  --manifest "$new_cut_directory/cut.json" --parent "$saved_parent_cut_id" \
  --recovery "$local_recovery_directory" --base "$builder_api" --apply
```

The publisher uses the existing `/api/echos/direction-variant/fork` and `/api/hapa-songs/:id/media` routes. It creates a new lineage-bound cut, registers the finished MP4 once, and checks owner readback. It then invokes `/api/echos/director-project/compile` for that exact child and requires a `ready` delivery receipt. Certification runs in the serving owner's environment: a shell may resolve another Python/NumPy and produce an incompatible renderer fingerprint despite passing standalone checks. Failed certification retains the published cut and media for recovery; it never implies completed delivery. It never writes authoring stores directly. Select an unconstrained parent or qualify inherited cast constraints. A completed render is required before registration.

The saved patch explicitly uses `audio_source_policy: master-only`, disables all three persistent shader slots, clears changing shaders/Living Light/Score Dust, and disables generated lyric overlays. Empty persistent-slot arrays mean **defaults**, not off. Master-only clears inherited stem declarations, compiled stem items and buses. It skips irrelevant isolated-stem lineage requirements while keeping master readability, route, hash and decode checks; contradictory stem dependencies remain errors. These settings affect the new child only.

## Recovery, storage and qualification

Full-size source/output media stays on the registered external store. Planning checks an external device and binds its device ID; render refuses another device or SSD fallback. Each cut has a 2 GiB aggregate cap including blocks, partial outputs, master and metadata; each block has a 32 MiB output cap, final MP4 512 MiB. Reserve 256 MiB local for catalog/recovery/logs/previews and keep previews byte-capped. New inference requires a separate aggregate budget covering imported chunks, models/cache spill, native takes and reviews. Existing sources are referenced by digest.

`cut.json` is immutable after rendering starts; changed recipes get a new directory. `render-state.json` is atomically checkpointed after every block. One lock owns the render, one bounded child runs at a time, no GUI launches or automatic retry. A `STOP` file prevents further admission; completed blocks survive. A crash between output rename and receipt is reconciled with frame/rate checks. A hash mismatch or missing committed file stops for inspection. A process interruption loses at most the current block or final mux, not completed inference.

Before owner mutation, the publisher stores one content-deduplicated recovery generation (≤200 MiB) of affected Song/media/project/prior-cut/subscriber metadata, with existing media retained by reference and the event-log prefix retained in place. Publication dispatch has a durable receipt and stable cut/media IDs. An ambiguous write stops until owner readback resolves it. Serialize rollback with the owner; restore only affected records, preserve subsequent unrelated writes and append-only event history. Rebuild derived graphs from authoring inputs. No automatic deletion, mirror, background schedule or inference restart.

Qualify: complete frame coverage and same-clock blends; full output decode; audio duration and zero-lag comparison against the master near beginning/middle/end; sampled faces, hands, transitions and ending; parent/source preservation; selected-cut readiness; actual Echo UI playback. A clean cut gate does not certify every other Song-health domain. Use the targeted owner audit, never mark unknown coverage as zero or infer human acceptance from automated checks.

Open **Echo Album → Director Workbench → song → Direction script version**. Select the new named cut and Play Show. The finished MP4 is also in that Song's media. External media requires its drive mounted. Changes to source selection, timing or transitions create a new cut; do not mutate the original H3 takes.

## American Kings qualification and learning

The completed prototype reused 61 takes, produced 61 editable scene blocks and 60 transitions, and retained the complete 243.657292-second master. Output: 960×544, 24 fps, 5848 frames. About 176 MB new external output. Full decode passed; four master-audio windows had zero-lag correlation above 0.99986. Echo readiness verified 61 visual inputs and one master, no blockers. No inference or paid API was needed for this editing pass.

The first registration exposed inherited shader defaults and unresolved stem paths; a corrective append-only child uses explicit disabled slots/master-only. Projection was repaired at both the source and compiled-graph boundaries. UI playback then exposed a misleading missing-shader error in media-only cuts; those graphs now correctly idle the shader layer and clear the held frame. Prior saved cuts stay intact. Lesson: qualify the real inherited graph and visible player, not only the patch fields. Reuse the existing owner APIs and native player instead of building another video library.

Cold playback also exposed duplicated renderer dependency scans; concurrent requests now share one scan with before/after drift validation and independent returned receipts. Cold loading can still take time; this is not a latency guarantee. An exact-cut readback rejected certificates as `execution-renderer-build-stale`, initially suggesting environment differences. Owner certification alone did not fix it. Reconstructing the complete fingerprint proved that **only Electron's transient `--version` result** differed: one reported v39.8.10, another timed out. Renderer identity now hashes the installed Electron binary, launcher/package and path marker without launching Electron. The test proves no launcher execution and invalidation when binary bytes change. Keep owner-environment certification and exact delivery readback; do not regenerate scenes to repair a certificate mismatch.

Source/evidence: Codex task `2026-11-30/can-x20`, `work/american-kings-cut/verification.json` and `recovery/`; external `Hapa-H3-Acceleration/american-kings/story-cut-v1/{cut.json,render-state.json,master-cut.mp4}`. Delivered child `h3-overlap-39973b142b317131f6eb-master`, **American Kings · H3 Story Cut · Edit 3**, parent `astra-cut-american-kings-20261014-v1`. Skill/Flow candidate: `hapa-echo-song-cut`; creative acceptance and causal audio-response benchmarking remain separate.
