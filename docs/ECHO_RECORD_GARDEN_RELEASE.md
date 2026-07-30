# Echo State Record Garden Release Evidence

Status: First Pass / Prototype Stage, portable implementation verified  
Evidence date: 2026-07-30  
Program / review pass: `echo-record-garden-2026-07-30`  
Inherited parent revision: `227a741062e040fdcfa83a1663e1f49765817a0e`  
Canonical feature base inspected during hardening: `d889d1bdb3f5c17002668c82a8b9f3d7da4205ba`

## Delivered Experience

Echo Record Garden is a lazy-loaded, independently routed Hapa Avatar Builder
experience at `/?view=echo-records`. It adapts the spatial interaction language
of 3D Tarot Draw into a warm outdoor record table:

- Echo songs are stable circular record objects with truthful cover or live
  visual labels.
- Six records at a time can be searched, filtered, focused, dragged, or placed
  on the record player through equivalent semantic controls.
- One HTML audio element is the canonical playback clock. The placed vinyl
  angle is recomputed from absolute media time at 33⅓ RPM, and the bounded
  visual surfaces synchronize to that same clock.
- Three physical surfaces page through a bounded twelve-candidate constellation:
  active and next Director shots, then source-linked character, reference, and
  scene context.
- Selecting a timed Director visual uses Tarot's immutable Song Card edition
  print flow and validates its receipt. Other visuals resolve an exact embedded
  or attached source Card, with a deterministic, explicitly local and unminted
  projection only after a confirmed missing attachment. No Record Garden action
  claims a mint.
- A versioned local snapshot restores stable selection, placed record, visual,
  crate order and page, filters, surface page, mute state, paused playhead,
  camera framing, deliberate table arrangements, and interrupted Card requests
  without copying canonical media or replaying a side effect.

## Function-Level Tarot Reuse Matrix

Tarot Draw remains the inheritance owner. Record Garden reuses its interaction
contracts and canonical APIs, not its 26,000-line game closure.

| Seam | Tarot Draw owner | Record Garden adaptation | Boundary |
|---|---|---|---|
| Renderer, camera, orbit | `createTarotDrawGame` creates the WebGL renderer, perspective camera, and `OrbitControls` | `createEchoRecordGardenGame` creates a separate renderer/camera/control set with Garden framing | Tarot subscriber `BroadcastChannel`, remote camera sync, and global input interception are deliberately not inherited |
| Pointer projection | `updatePointer`, `raycastTable`, and the shared horizontal table plane | `setPointer`, `recordHit`, `visualHit`, and `dragPlane` | Same ray-to-table model; Record Garden adds explicit pointer-cancel and lost-capture recovery |
| Drag and magnetic placement | `handlePointerMove`, `handlePointerDown`, `handlePointerUp`, `strongestMagnetZone`, and `placeHeld` | `handlePointerDown`, `handlePointerMove`, `playerDropReady`, `handlePointerUp`, and `handlePointerCancel` | Garden has one bounded platter target instead of Tarot's drop, media, center, dock, and Stargate zones |
| Dynamic object reconciliation | `reconcileCards` retains active Card identities while updating the deck | `setRecords` retains stable song IDs, updates six crate entries, and disposes removed entries | Record order and selection are ID-based, never title- or array-position-based |
| Audio authority | `createDropZoneSongPlayer.snapshot` provides the Echo preview clock | the component-owned audio element is sampled by `getAudioClock` on every animation frame | Visible spin is derived from media time, never accumulated from rendered frames |
| Director media synchronization | `syncEchoDirectorPreviewToClock` and `updateDropZonePreviewScreens` | `buildEchoRecordVisualSurfaces`, `setVisuals`, and `updateAlbumScreen` | Garden caps active screens at three and labels untimed context rather than implying beat synchronization |
| Media texture lifecycle | Tarot preview/video helpers create and release `VideoTexture` and fallback resources | `createScreenMediaResource`, `setAlbumScreenVisual`, `disposeScreenMediaResource`, and `disposeAlbumScreen` | The first surface texture is shared with the placed vinyl label instead of opening a duplicate decoder |
| Visual-to-Card action | `handleCenterScreenClick` uses immutable Song Card print and exact `/api/tarot/card/:id` lookup paths | `generateCardForVisual` delegates to the Record Garden Card resolver and `buildLocalEchoRecordCardProjection` | Source failures fail closed; only a confirmed missing attachment may become a truth-labelled local projection |
| Scene persistence | `captureSceneSnapshot`, `loadSceneFromCard`, `readTarotDrawSettings`, and `writeTarotDrawSettings` | `normalizeEchoRecordGardenSnapshot`, `readGardenPreferences`, `writeGardenPreferences`, `snapshot`, and `restoreSnapshot` | Garden persistence is intentionally smaller and never persists media blobs or auto-resumes playback |
| Complete lifecycle | `start`, `dispose`, media-player disposal, and renderer/resource-library disposal | component visibility cleanup plus `createEchoRecordGardenGame.dispose` | Garden additionally handles `ResizeObserver`, WebGL context loss/restoration, aborted detail fetches, and hidden-page audio/video pause |

Direct reuse of `createTarotDrawGame` was rejected because that owner also
installs subscriber synchronization, multiple audio players, global lifecycle
state, remote streaming, camera/phone Cards, Stargate, Forge, and Council
machinery. Future reuse should extract only stateless helpers with independent
tests: pointer projection, resource disposal, lifecycle counters, and
media-clock synchronization.

## Source, Asset, Lineage, And Rights Boundary

The outdoor table, grass plane, picnic cloth, record player, vinyl geometry,
screen frames, lighting, and ambient motes are procedural Three.js assets
authored in `EchoRecordGarden3DView.jsx`. No new downloaded model, image,
texture, font, or third-party scene asset was added for this environment.

Runtime media is projected from existing Hapa sources:

- Echo Director project summaries and selected-song detail;
- the song registry's routable audio;
- Echo Reference Cards;
- Avatar and Scene/World projections;
- existing Tarot/Hapa Card identities.

Every projected surface carries its source type, source identity, truth label,
and available provenance. Presence in the Builder does not transfer copyright,
likeness, authorship, publication rights, or mint authority. Missing or
uncertain context remains missing, inferred, proposed, or local/unminted.
Public distribution requires a separate rights and consent review of every
selected media source.

## Operator Path

1. Open Hapa Avatar Builder with `/?view=echo-records`.
2. Search or filter the six-record crate and select a song.
3. Drag the record to the glowing player ring, or use **Place on player**.
4. Use Play/Pause, seek, mute, orbit, pan, zoom, and Reset view.
5. Page through the three-screen surface groups, then select a Director,
   reference, character, or scene visual to request its attached Card.
6. Read the Card receipt: `SOURCE CARD` or an immutable print is an existing
   identity;
   `LOCAL · UNMINTED` is a deterministic preview only.
7. Use **Return to crate** before changing the listening-table arrangement.

Keyboard, screen-reader, and touch operators can complete the same journey
through the semantic controls without manipulating the canvas directly.
Reduced-motion mode stops or softens nonessential movement without changing
the canonical timing calculation.

## Recovery And Rollback

- Rapid song changes abort stale detail and reference requests.
- A hidden page pauses audio and clock-locked screen videos.
- Pointer cancellation returns a held record to its crate position.
- Malformed or stale snapshot identities are rejected or cleared; restored
  playback remains paused until explicit operator intent.
- WebGL context loss is surfaced through diagnostics and recovery messaging.
- Unmounting cancels the animation frame, disconnects observers, removes
  listeners, stops and detaches media, and disposes controls, textures,
  geometries, materials, and the renderer.
- To leave the feature without mutation, navigate to `/?view=echos` or
  `/?view=tarot`. No Echo, Avatar, Scene, Reference, or Card source record is
  rewritten by browsing or playback.
- Code rollback is the inverse of the focused Record Garden feature commit
  relative to inherited parent `227a741062e040fdcfa83a1663e1f49765817a0e`.
  Board events and release evidence remain append-only audit records.

## Verification

Machine-readable evidence is recorded in
`docs/echo-record-garden-verification.json`.

### Verified

- The repeatable focused gate passed 79/79 tests. It covers Record Garden
  domain and snapshot migration, bounded drag placement, degraded data,
  atomic playback identity, UI and lifecycle contracts, accessibility,
  Card resolution, HostTarget/menu/process wiring, delivery receipts, and the
  deterministic offline acceptance fixture.
- Production build and receipt validation passed. Vite emitted
  `EchoRecordGarden3DView-D2KabFpi.js` at 90.80 kB / 28.69 kB gzip. The v3
  delivery receipt explicitly hashes the lazy Record Garden view and boundary,
  with semantic digest
  `sha256:2f3d8cbe9fc0304d6efbd79f855504e851df87ebc72e3d3b11ed2358e81eecb5`.
- The pure-Node offline acceptance verifier passed 9/9 checks. It generates
  deterministic audio, video, image, broken-media, catalog-retry, project-retry,
  twelve-surface paging, authoritative Card-print, embedded Card, recovery, and
  built-asset evidence without starting a browser or network listener.
- Placement preflights audio before changing player identity; browsing another
  sleeve or attempting an unroutable record cannot replace the active song,
  visuals, or Card lineage.
- Snapshot v2 migrates the earlier schema, bounds spatial data, reconciles stale
  song and visual IDs, restores only paused media state, and converts a
  previously running Card request into an explicit, retryable interruption.
- Records can be arranged on the table with quantized, bounded placement.
  Colliding or malformed drops fail safely, platter drops still wait for audio
  preflight, and decorative rotation never changes the persisted base transform.
- Full and reduced power profiles expose their pixel-ratio and shadow budgets;
  reduced motion also freezes decorative pulses and untimed context videos.

### Prior Runtime Reference

- An earlier feature revision was inspected locally with 157 records, a
  six-record crate, three source-labelled surfaces, advancing and pausing
  canonical audio, one source Card, one clearly local/unminted Card, and desktop
  and compact captures without horizontal overflow.
- Those captures remain useful art-direction references, but they predate the
  final persistence, accessibility, media-lifecycle, placement, and Card-policy
  hardening. They are not represented as runtime acceptance of the final
  portable revision.

### Review Required

- Rights, consent, and public-release approval for every runtime media source.
- Durable Card persistence or minting; local projections are intentionally not
  persisted or minted.
- A long-duration decoder/GPU soak across representative complete and
  media-sparse songs.
- Current-revision browser coverage for pointer drag, reload recovery,
  seek/angle parity, decoder ceiling, WebGL loss, desktop and phone layouts,
  audio playback, and visual-to-Card interaction once an authorized local
  runtime fixture is available.
- Final public-release review of the authoritative Card-print policy and the
  clearly separate local/unminted fallback.

### Blocked Or Not Proven

- The saved execution policy rejected local-file browser navigation and
  explicitly prohibited using another browser or execution surface as a
  workaround. Electron had already aborted before readiness, and the sandbox
  also denies a local preview listener. Final live WebGL pixels, audio-device
  behavior, touch geometry, and current-revision screenshots are therefore not
  proven.
- The canonical Hapa Avatar Builder checkout and the live append-only Kanban
  event store are read-only in this task. The hardened feature is delivered as
  a verified portable revision and patch; canonical integration and final board
  evidence append are not claimed.
- Blanket full-repository green status is not claimed from the sparse clone.
- Public deployment, production readiness, third-party endorsement, media
  ownership, and mint authority are not proven by this release.
- Complete visual-family coverage for every album song is not claimed; the UI
  truthfully degrades when references, character media, scenes, or Card
  attachments are unavailable.

## Known Broad-Suite Environment Failures

The interrupted broad run encountered failures unrelated to the Record Garden
focused gate because this verification clone omits canonical data and generated
work products, including:

- `data/avatar-store.json`;
- `data/music-video-projects`;
- `work/dear-papa-stem-telemetry/native-show-graph.json`.

Tests that require those trees fail with `ENOENT` or downstream album-coverage
assertions. `tests/echo-director-detail-bounds.test.mjs` also remained active for
approximately 295 seconds before the broad run was interrupted. These results
are recorded as environment-blocked; they are not converted into a feature pass
or attributed to Record Garden without evidence.

## Evidence Paths

- Offline contract receipt:
  `/Users/calderwong/Documents/Codex/2026-07-28/can/work/record-garden-closeout-repo/artifacts/echo-record-garden/e2e/offline-contract-receipt.json`
- Earlier desktop art-direction reference:
  `/Users/calderwong/Documents/Codex/2026-07-28/can/artifacts/echo-record-garden/record-garden-desktop.png`
  (`sha256:b7ab2429c0172319073a39a16f2d9dc617de9781b065079800ecc16d9884845e`)
- Earlier compact art-direction reference:
  `/Users/calderwong/Documents/Codex/2026-07-28/can/artifacts/echo-record-garden/record-garden-mobile.png`
  (`sha256:3c6248172bef05a1eebe4044f867cb1898ea46cb73b34bc8c3f1653d6be824d2`)
- Audit:
  `/Users/calderwong/Documents/Codex/2026-07-28/can/artifacts/echo-record-garden/closeout-audit.md`

## Claim Boundary

This evidence closes a local First Pass / Prototype Stage implementation. It
does not by itself certify a public release, production readiness, complete
album media, durable Card creation, minting, rights clearance, or compatibility
beyond the verified local Builder surface.
