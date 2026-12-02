---
name: hapa-echo-song-cut
description: Create a new Hapa Echo Album music-video cut from a song's keyframes and source-timed H3 takes, including overlapping audio windows, transitions, master-audio alignment, resumable rendering, and Avatar Builder registration. Use for requests to generate or assemble a song video or revise its cut.
---

# Hapa Echo song cut

Use Avatar Builder's existing saved-cut and Song-media owners, plus the existing local H3 service. Resolve the canonical Builder alias and read its current agent instructions. Do not confuse Avatar Node with the Song owner.

Read the maintained [workflow](../../docs/ECHO_OVERLAP_CUTS.md) before preparing a cut. It contains the prompt recipe, generic completed-takes schema, exact CLI sequence, source-clock math, recovery behavior and American Kings evidence. Resolve this skill directory's symlink before following repository-relative links. Scripts live in the same Builder checkout under `scripts/echo-overlap-{cut,publish}.py`.

- Resolve the exact song/master, existing keyframes and saved parent. Reuse finished takes. For missing keyframes, use the installed `hapa-echo-keyframes` skill within the current image budget.
- For authorized new video, retain actual image/audio references, absolute song sample/frame timestamps, prompt/lyric/cast provenance and stable job IDs. Use nine-second windows at four-second anchors unless direction calls for another supported selection. Four seconds is not four beats. Qualify one scene before scaling; record runtime/storage bounds and use the existing serial service.
- Do not substitute silent pi-H3 card-loop profiles for audio-reference H3. Preserve the accepted dominant-action/localized-response prompt learning; musical response needs visual review, not an assumption.
- Adapt selected completed takes to `takes.json`; plan, canary, resume, decode/inspect, then publish a **new** cut and finished master through owner APIs. Preserve both parents and failed attempts. At a dissolve both inputs must refer to the same absolute song time; keep the master continuous and discard generated audio.
- Preserve stops, dispatch receipts and completed outputs. No paid fallback, duplicate full-media mirror, automatic inference retry or resumption of an unrelated paused controller. Missing media/storage is a real missing prerequisite.
- Verify selected-cut readiness and visible Echo playback. Report the usable cut, complete song coverage, remaining creative review and concrete limitations. Do not substitute a gallery or CLI receipt for the playable full song.

Typical request: “Use the Hapa Echo song-cut workflow on American Kings; reuse its keyframes and completed takes, generate only missing windows, then save a new cut.” This is an agent-operated prototype, not a scheduled generator. The skill itself does not grant spending, publication or background-work authority.
