# Hapa Avatar Builder Agent Guide

## GitHub submission freeze lifted — 2026-10-23

Calder explicitly lifted the OpenAI Build Week submission freeze for
`calderwong/hapa-avatar-builder` on 2026-10-23 so agents can update the repository.
The former branch/tag freeze and local freeze-only pre-push guard are retired.
Do not restore them based on older notes. Ordinary task authorization and
repository protections still apply; lifting this freeze does not authorize
unrelated publication or changes to other repositories.

Historical lock and lift record: `~/.hapa-second-brain/profiles/hapa-avatar-builder-github-freeze.md`.

<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_START -->
## Ecosystem stage and claim discipline

- Treat this repository's Hapa-facing work as **First Pass / Prototype Stage** unless the owning docs explicitly declare a narrower, evidence-backed maturity for the capability in scope. Never imply a general stability, compatibility, availability, support, or production-readiness guarantee.
- `Core` means important to current ecosystem operation, not production-ready. Preserve explicit local states such as released, verified, MVP, scaffold, deprecated, or archive/reference, and keep each claim bounded to its evidence.
- Use Hapa as an artist kit: apps/nodes are work surfaces or specialized paints, Cards/Decks are reusable swatches and recipes, agents are paintbrushes, and protocols keep the canvas attributable and reversible. Begin from the nearest existing app, Card, agent pattern, or protocol as a jump-off point; inspect it, adapt it, verify it, and write useful evidence back.
- Preserve origin ownership, custody, authority, privacy, licenses, upstream attribution, and lineage. Hapa presence or integration never transfers upstream ownership.
- The open invite to for-profit and nonprofit teams is exploratory. Do not imply partnership, endorsement, acceptance, compatibility, decentralization, funding, nonprofit status, commerce capability, or commercial terms without separate evidence and explicit human approval.
- Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_END -->

## Capability orientation for agents

- **Paint/work surface:** embodiment, Avatar Card/media assembly, Tarot
  management and Draw, scene/world attachment, and song/video direction.
- **Shared paint:** consume `hapa-overcard` for Hand, Deck, Placement,
  Formation, attachment, and responsibility. Do not fork those contracts here.
- **Jump-off material:** source-labeled Avatar, item, scene, Tarot, media, and
  Song Card records. Adapt them without stripping creator, tool, rights, or
  lineage fields.
- **Current claim:** `local-first-canonical` identifies the owning checkout,
  not a stable release. Parity claims are limited to
  `docs/API_CLI_UI_PARITY.md`.
- **Custody route:** every durable Builder Hapa Card receives one append-only
  origin Hypercore at Card birth. `card.created` establishes Card custody but
  does not mint, publish, canonize, or enable commerce. Builder still owns
  origin authoring; its durable outbox stages later publication events, and
  only an Overwind Postgres acknowledgement creates subscriber truth. Roomlet
  and media/song apps are bounded consumers, not co-owners. Legacy projections
  upgrade lazily at first durable use; never bulk-create Card cores at launch.
- **Publication rule:** third-party names, profile images, logos, songs, and
  linked media are references owned by their respective rights holders. Never
  imply Hapa authorship, sponsorship, endorsement, or reuse rights.

Universal Hapa Card Plane v1 is released. Avatar/Item JSON stores remain authoring-owned here; origin events publish through the durable outbox, and acknowledged subscriber reads use Overwind Postgres with Redis/Elasticsearch serving projections.

## Node Role

`hapa-avatar-builder` is the local-first React/Electron Avatar Card workbench. It owns Avatar Builder media cards, 3D Tarot Draw, scene/world attachments, Dear Papa song links, tarot/card attach packs, healing queues, the Hapa Music Video Director Agent (timeline matching/scaffolding plans), and subscriber packets for Hapa Atlas, Second Brain, wiki, song, and visualization nodes.

## Source Of Truth

### Name-resolution and Tarot Draw inheritance gate

- A request that says **“Hapa Avatar Builder,” “Avatar Builder,” “Tarot Draw,” “Tarot Draw UI,” “Tarot Draw 3D,” “Phone Card in Tarot Draw,”** or **“Camera Card in Tarot Draw”** resolves first to this canonical checkout and `src/components/TarotDraw3DView.jsx`.
- `hapa-avatar-node` is a separate avatar/phamiliar generation service. `hapa-dev-proto` contains downstream or historical Tarot integrations. Neither is the owner of the Hapa Avatar Builder 3D Tarot Draw environment.
- Before designing, extracting, or rebuilding a Tarot Draw surface, inspect the running canonical Builder UI and trace the relevant behavior in `TarotDraw3DView.jsx`, `PhoneCardMobileView.jsx`, `server/api.mjs`, and `server/roomletInvite.mjs`. Source search alone is not enough to establish interaction or visual parity.
- The canonical inheritance target is the whole 3D cockpit: room/table composition, HUD and control dock, Card-family rail, camera behavior, draw/flip/drag/place interactions, Card media surfaces, cinematic and visualizer modes, Camera Card, Phone Card, and scene save/invite behavior. A standalone app may curate its data and adapters, but it must not replace that environment with a new interaction design unless Calder explicitly approves the redesign.
- Treat copies and extractions as downstream consumers. Record the exact source commit and preserve Calder Wong / Hapa.ai authorship, upstream attribution, and the distinction between inherited behavior and new implementation.

### Turn-to-Lore reflection gate

- Before starting a meaningful implementation turn, identify the nearest completed Hapa surface that already serves the objective and state what will be reused, adapted, or deliberately left alone.
- Before creating a replacement component or service, record the canonical owner, inspect its running behavior when available, and explain why extraction or extension is insufficient. If that explanation is missing, stop and reuse the existing surface.
- At each meaningful checkpoint or correction, append: the objective, evidence inspected, what worked, what was noise, what was misunderstood, what changed, what remains reusable, and the new guardrail. Preserve mistakes as learning evidence; do not rewrite them into a false clean history.
- Mark reusable outcomes as explicit Skill, Lore, Lesson Card, Decision Card, or Flow-explainer candidates. The raw Codex Turn remains the attributed source and can later be mined by Hapa Turn Miner; the derived artifact must link back to that Turn instead of replacing it.
- A task is not fully handed off when code and tests exist but the reuse decision and learning delta are absent. Keep the reflection concise and operational so future agents can act on it.

- Start from the [public manifest](hapa-node.json) at the checkout root. Verify the source revision and owner before editing. A public clone is separate from an operator installation.
- Keep ignored runtime stores, local credentials and full media out of source control. A local Avatar library can differ from the deliberately limited public package.
- Public-package exception: when ignored runtime stores are absent, the app reads the deliberately bounded tracked fixtures under `fixtures/build-week/judge-data/`. The 3-Avatar public seed is not a stale canonical checkout and must never be expanded by copying the full private roster into Git.
- Older desktop and Pinokio copies are historical references. Check identity using the manifest and source revision.
- `README.md` defines the run commands, CLI/API surface, and current operator workflow.
- `src/App.jsx` owns the operator UI, including the `Tarot Library` and `Tarot Draw` tabs.
- `src/components/TarotLibraryView.jsx` owns deck/set/card/back/loop/avatar-link management.
- `src/components/TarotDraw3DView.jsx` owns the Three.js tarot table.
- `src/domain/` owns normalization and attach-pack contracts for avatars, scenes, items, songs, tarot, media, and teams.
- `server/api.mjs` owns loopback API parity and subscriber event writeback.
- `cli/avatar-builder.mjs` owns scriptable avatar audits, attach packs, healing plans, and exports.
- `data/` stores local runtime state. Large mutable stores and media are intentionally ignored by Git; see `data/README.md`.
- `docs/CANONICAL_SOURCE_OF_TRUTH.md` records the Pinokio duplicate branch, canonical launcher, and historical session anchors.
- `docs/OVERCARD.md` is the agent/operator map for the package-owned Hand, sixteen HostTargets, runtime boundaries, interfaces, and verification. Do not confuse this node with `hapa-avatar-dashboard` or move shared behavior out of `$HAPA_OVERCARD_ROOT`.

## Safe Edit Boundaries

- Keep changes within the owning Avatar Builder repository. Do not extend old desktop exports during routine maintenance.
- Desktop launch gotcha: `8787` can be API-only. Electron must load a port that serves Hapa Avatar Builder HTML at `/`; current launcher logic probes and may reuse `8789` or another fallback UI/static API port. The known-good Desktop entry points are `~/Desktop/Launch Hapa Avatar Builder.app` and `~/Desktop/Launch Hapa Avatar Builder.command`, both backed by `scripts/launch-desktop-dedicated.zsh`.
- Desktop lifecycle boundary: the Electron shell is single-instance. Port `8799` belongs only to its optional operator console and must not be selected as a Builder UI/API fallback. A console-port collision must warn and continue opening the UI; closing the last Builder window must release the shell.
- Preserve the 3D Tarot Draw surface when merging from generated or Pinokio app copies.
- Preserve the Tarot Library management surface when merging from the Pinokio app copy.
- Do not overwrite Avatar IDs when duplicate app copies diverge. If an incoming ID points to a different identity, import it under a provenance-marked replacement ID.
- Keep generated media, backups, subscriber logs, Overwind projections, build output, dependency folders, secrets, and local runtime stores out of Git.
- Before changing stores, establish a complete, verified pre-change recovery point. After the change is confirmed, retain exactly one full rollback generation for the declared recovery scope and retire superseded payloads; keep compact history receipts. Do not accumulate timestamped snapshots indefinitely. Follow [Backup Retention](docs/BACKUP_RETENTION.md), including pending-change protection and legacy migration qualification. `data/backups/` is the local metadata/store backup route, not permission to copy full media onto the SSD.
- Prefer repeatable scripts for data merges and audits. Record merge reports under `data/merge-reports/`.
- Maintain UI/API/CLI parity when adding new cards, tarot, media, song, or world-store behavior.

### Process-spawning proof safety gate

- Monitor an in-flight render through its job status and bounded process/file progress. A diagnostic browser attachment can mutate the test: Puppeteer `connect()` defaults to an 800×600 viewport when pages are acquired. Do not attach during acceptance capture. For a separately qualified inspection, specify `defaultViewport: null` and verify that the observer preserves the surface before using it; this setting alone is not a general read-only guarantee. Preserve any contaminated output as failed evidence and rerun only the affected gate. See `docs/postmortems/2026-09-08-echo-managed-planning-render.md`.

- Never use `node -e`, `node --eval`, or `node --input-type=module -e` to smoke-test a module that calls `child_process.fork()` unless the fork boundary explicitly sets `execArgv: []` and carries a tested recursion sentinel. Node forks inherit the parent's execution arguments by default; an inherited eval program can execute again instead of the intended worker file.
- Run the Card origin transport proof only through `node --test tests/card-origin-announcement-proof.test.mjs`. Do not replace that command with an inline eval shortcut.
- Run the Stargate Gate Pass proof only through `node --test tests/stargate-gate-pass-proof.test.mjs`. Its worker boundary must retain `execArgv: []`, strip parent `NODE_OPTIONS`, carry `HAPA_STARGATE_GATE_PASS_PEER_WORKER=1`, and reject recursive proof entry.
- A process-spawning command that stalls must not be retried until its child command lines and process count are inspected. Stop the originating process group before changing timeouts or adding debug retries.
- Every new fork/worker path must have: an explicit execution-argument policy, a recursion/role marker, child creation inside the owner's cleanup boundary, bounded graceful shutdown, `SIGTERM` fallback, `SIGKILL` fallback, and a regression test for the process boundary.
- Treat mass process creation as an incident, not as ordinary cold-load latency. Record the triggering command, owning code path, process count, containment action, and learning delta before resuming feature work.

## Completion Commit Protocol — updated October 30, 2026

- A source or documentation task must end with a focused commit of its scoped changes after running the applicable verification. Calder explicitly authorized this policy update on October 30, 2026: fix failing tests or commit the new work with failures documented; failing checks alone must not leave completed work indefinitely uncommitted.
- Before committing, inspect `git status` and the staged diff. Stage only intended source, documentation, tests, and approved fixtures; never sweep unrelated or pre-existing work into the commit.
- Never commit credentials, runtime state, local databases or logs, generated media or build outputs, private source payloads, or workstation-specific paths.
- Use a commit message that names the completed capability and verification. Preserve the repository's configured identity and never rewrite global Git identity.
- Push what you commit, at once. Code and documentation always sync to this repository's home on GitHub, public or private, and nobody asks Calder about it. Data that a running copy made follows `.hapa/sync.json`; without a rule it stays. Keys never go. Never force. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
- Investigate failing checks and fix failures caused by the scoped change when feasible. Preserve unrelated work; do not expand into unrelated repairs merely to make a commit possible. Do not disable tests, weaken assertions or hide failures to obtain a green result.
- If failures remain, commit the scoped work anyway with an explicit verification record: commands/results, failing checks, whether causality is established or uncertain, affected behavior/limitations, and follow-up repair work. Reuse current verification evidence when only documentation or commit bookkeeping changes; rerun affected checks when code changes invalidate it.
- A commit with known failures is a recorded development checkpoint, not a clean release or a claim that the full repository passed. Report remaining failures in the handoff. Push, merge, deployment and publication retain their existing authorization gates.
- If a safe focused commit itself cannot be created (for example, unresolved ownership, secrets, conflicting concurrent edits or a Git error), preserve the work and report that concrete blocker. A failed test alone is not such a blocker.

## Verification

To check the public demo, verify local links and manifest fields, then
exercise the existing fixture checks and build the Pages bundle.

```bash
node --test tests/build-week-public-demo-content.test.mjs tests/public-demo-runtime.test.mjs tests/overcard-docs-parity.test.mjs
npm run build:pages
```

Run the existing application checks on a configured local installation.

```bash
npm test
npm run build
npm run smoke:tarot
node --test tests/overcard-*.test.mjs
```

For the 3D Tarot surface, also run the app and verify the `Tarot Draw` tab renders a nonblank canvas.

<!-- HAPA_REQUIREMENT_BATCH_PILOT_V1 -->
## Requirement completion workflow pilot — 2026-09-06

For Echo Album continuation, read `$HAPA_FRONT_DOOR_ROOT/docs/REQUIREMENT_COMPLETION_BATCH_PILOT.md` and `$HAPA_AVATAR_BUILDER_ROOT/docs/ECHO_WORKFLOW_PILOT.md` before choosing work. Calder authorized coherent requirement batches with targeted checks during implementation and broad acceptance at the completed batch boundary. The method is **active-pilot**, not proven ecosystem-wide. Preserve required coverage, source integrity, process safety, human gates and existing mutation authority. Update the app's pilot state at meaningful batch events and append short postmortems; do not rerun broad suites merely because a checkpoint changed. Documentation-only methodology changes use document/link/schema/retrieval verification. See the canonical method for evidence reuse, failure escalation and adoption scope.

<!-- HAPA_STATE_TRIANGLE_V1 -->
1|## Hapa State Triangle — sync pathways & fastest answers (2026-09-06)
2|
3|Canonical spec: `$HAPA_OVERWATCH_ROOT/ecosystem/HAPA_STATE_TRIANGLE_PROTOCOL.md` (proposal; ratification gate = board card `amp-100` on `http://127.0.0.1:5181/?project=hapa-agent-mind-parity`).
4|
5|Second Brain is the durable ledger and the universal entry point. Join key everywhere: `agent:<name>` (conviction|love|truth|codex|...). Board join key: `project_id`.
6|
7|Fastest path to a state answer:
8|
9|| Question | Surface | Command / URL |
10||---|---|---|
11|| What's done / doing / could-do on any board? | Second Brain (board-state projection, amp-103) — until built: Overwatch Kanban API `GET http://127.0.0.1:5181/v1/projects/<id>/state` | `python3 second_brain.py board-state [--project X]` (planned) |
12|| What does agent X know (durable)? | Second Brain ledger | `hapa_avatar_memory_ledger` / `agent_context_items` via `search`/`context` |
13|| Deep detail of one memory? | SB T1 entry hooks → session file / board URL | hook target from the ledger entry |
14|| Avatar lore / Mind / visuals? | Avatar Builder | `cli/avatar-builder.mjs mind <id>`; `data/avatar-store.json` (Builder is sole writer) |
15|| Live task coordination? | Overwatch Kanban | `http://127.0.0.1:5181/?project=<id>`; CLI `bin/overwatch-kanban.mjs state <project>` |
16|| Ecosystem board coverage audit? | Quest Keeper | `:8768` / `cli audit` (currently down; audits coverage, not state) |
17|| Which store is stale? | Second Brain | `python3 second_brain.py sync-status` (per-edge signatures planned, amp-105) |
18|
19|Ownership & conflict rules: board event log wins task truth; `avatar-store.json` wins lore; SB ledger wins durability; Hermes `MEMORY.md` is a derived cache. No store writes another store's database directly — cross-store writes go through the owner's API/CLI. Builder→SB flows through the subscriber outbox (`data/subscribers/hapa-second-brain.ndjson`); SB→boards is read-only ingress links (`docs/KANBAN_UI_INGRESS.md`).
20|

## Living Light album integration — active implementation

Calder authorized execution on 2026-10-06 after the detailed planning pass. Read `docs/LIVING_LIGHT_INTEGRATION.md` for the current native host boundary, source truth, board and acceptance limits. Board project: `hapa-living-light-avatar-builder`. Catalog definitions are not durable Cards or qualified audio signals. Existing Audio Atlas owns alignment and missing-media remediation. The former GitHub submission freeze was lifted by Calder on 2026-10-23.

<!-- HAPA_AUDIO_ATLAS_OWNER_V1 -->
## Audio Atlas is the song-understanding and lyric-timing owner (2026-10-09)

- Echo song analysis, transcription and measured lyric timing run through the **Audio Atlas** (`cli/audio-atlas.mjs`, `server/audio-atlas.mjs`) on local **MLX** models: MLX Whisper large-v3 (`data/audio-atlas/local-model.json`) and Qwen3-ForcedAligner MLX (`data/audio-atlas/alignment-model.json`). Check those configs before choosing any audio or lyric tool.
- Whole-song lyric timing: `scripts/atlas-lyric-timing.mjs` (plan → align → assemble), then the shared promotion gate and `scripts/sync-dear-papa-lyric-timings.mjs`. Protocol: `docs/audio-atlas/LYRIC_TIMING.md`.
- Do **not** regress to the Hapa Music Viz `enrich_suno_playlist_lyrics.py` / whisper.cpp / ggml path because it looks simpler or an older doc names it. It is legacy; update any doc that still points there.
- Every consumer uses exactly one stem set per song (`src/domain/echo-stem-set.js`): one generation, one record per role, WAV preferred. Never feed every stem file or both the WAV and MP3 copies; duplicate roles/files are refused by the Atlas, the eligibility audit and the batch coordinator. Stem roles must be role names (`Lead Vocals`), not file stubs (`0-lead-vocals`).

## CMS collection design — user direction, 2026-10-17

Before creating or revising CMS collection-entry surfaces, read
[CMS_COLLECTION_DESIGN.md](docs/CMS_COLLECTION_DESIGN.md). Calder asks for
visible category/style slots, in-place recording/upload/replacement/deletion,
and truthful completeness that fills in as records are saved. Do not hide a
known collection behind a category dropdown and single generic form. Reuse CMS
identity, preserve per-item drafts, and verify empty/partial/complete/recovery
states. This supplements existing owner and protocol rules.

## Whole-song health completion gate — October 25, 2026

For lyric, beat, stem, Living Light, shader or Director changes, use [Song Health Topview](docs/ECHO_SONG_HEALTH.md). Feature-local success cannot establish a Healthy song. Preserve exact written text, measured timing evidence, manual locks and append-only cuts; re-audit all affected requirement families and retain explicit unresolved reasons. Do not infer whole-album compliance from historical feature acceptance or a completed Atlas run.

## Hell Week document-to-Card pipeline — October 29, 2026

Read [HELL_WEEK_BUILDER.md](docs/HELL_WEEK_BUILDER.md) before changing native Hell Week generation. Builder owns the new OpenAI creation lane; Dev Proto retains its existing library and handoff ownership. UI and CLI share the durable engine; keep raw sources and credentials private, preserve exact source spans, and never automatically replay ambiguous paid requests or resume saved runs. Explicit one-step recovery requires acknowledgement of possible duplicate billing, preserves the original attempt, and pauses after recovery. Cards remain human-review candidates with origin custody and the existing outbox contract.

Hell Week Avatar foundations freeze trusted owner profile/image snapshots at preparation. Preserve selected-versus-used attribution, validate source pixel digests before image dispatch, use only the per-Card reference subset, and keep accepted-response recovery independent of reference availability. No input-media copies or automatic active-Avatar attachment.

New Hell Week runs use semantic v2: preserve whole-source incremental coverage, zero/many Card discovery and continuation pages independently of illustration allowances. Never reintroduce one-Card-per-chunk or a hidden total Card cap. V1 runs retain their engine and IDs. Keep source files in place, accepted-page/receipt recovery idempotent, per-Card records external and paged, and image batch limits explicit per continuation. No paid canary is implied by implementation verification.
