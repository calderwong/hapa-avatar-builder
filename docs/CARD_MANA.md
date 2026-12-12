# Artwork mana

In a local card's details, read **Artwork mana** to see its distribution across the eight Hapa Versus colors. The strip and percentages use one common scale. Expand **Exact ratios & run** to view ten decimal places, the exact numerators and denominator, source digest, dimensions, analysis time, library coverage and latest run. **Save exact profile** exports one verified measurement with its family and ID. The file contains no source bytes or paths.

The previous Hapa Versus Mana Lab established the palette and measurement. Builder keeps an intrinsic profile per selected artwork and links each card occurrence to it. Resolution and opacity change the number of votes. Every valid profile contributes exactly one normalized share before the consuming app applies its own quantity. The same card can produce a fractional ingredient in one app and a discrete payment in another. A budget controls total supply. It cannot guarantee equal strategic utility across costs.

## Read or use a profile

From the Builder checkout with its dependencies installed and Node supporting node:sqlite, use the following commands. The loopback API takes only a family and ID. No endpoint accepts a file path or arbitrary URL.

```sh
npm run card-mana -- status
node cli/card-mana.mjs get "$KIND" "$CARD_ID"
node cli/card-mana.mjs image "$ART_FILE"
node cli/card-mana.mjs export > "$PRIVATE_OUTPUT"
```

```js
import { profile, split, whole } from './packages/card-mana/index.js';

const source = await fetch('/api/card-mana?' + new URLSearchParams({kind, id}));
const record = await source.json();
if (record.status !== 'ready') throw Error(record.reason || record.status);
const p = profile(record.profile);
const craft = split(p, '2.5');   // integer strings, common denominator
const versus = whole(p, 4);      // example consumer budget, largest remainder
```

For the complete library, the CLI export contains a cards array and an images object keyed by SHA-256. Resolve a measured occurrence with `images[card.digest].profile`. Unavailable entries have a reason instead of a digest. Keep local identifiers private.

Use the [module reference](../packages/card-mana/README.md) for custom partitions and exact arithmetic, or the [skill](../skills/hapa-card-mana/SKILL.md). Preserve the original measurement when grouping. Use the exported decoder and SHA-256 digest to identify the rendition. Public demo mode omits the panel.

## Selection and freshness

Family | Artwork
--- | ---
avatar | Default expression portrait, concept, dossier or available still
avatar-tarot | Featured loop poster or portrait, under the Avatar ID
item | Production pair, selected still, explicit poster, profile photo or logo
scene / place | Scene image, slotted still or poster, or the place's own artwork
tarot | Selected primary asset, then the card's own still or poster
song | Cover mapped by registry ID or verified track metadata
reference | Echo reference image artifact
hell-week | Read-only parent projection with first associated still

The selected source includes any border baked into the image. UI overlays, labels and prompts have no vote. A poster is the measured artwork for a loop. Changing it can change the profile. A fully transparent image, unmounted path, absent still or inaccessible file has no usable profile. The decoder reads one still at original resolution, with 64 MiB encoded and 64 million pixel limits. Support for a given format depends on the installed sharp decoder. Requests never download missing images.

A successful native store save schedules the affected family on Builder's single queue. Rapid saves coalesce. Imported changes and read-only projections reconcile when that family's details open. Each subsequent detail read checks for in-place file replacement. Only changed appearances need processing. While a family is queued, the panel waits for its new result, with three bounded refreshes and a manual refresh button. A failed source read holds the family and preserves prior measurements. A new source revision or a fresh owner session can reconcile it. No resident watcher runs.

For a full import or recovery, run `node cli/card-mana.mjs scan` from the checkout. Avoid simultaneous owner writes. An interrupted run leaves completed rows available for reuse. Allow 90 seconds after an interrupted writer for its lease to expire. Repeating the command resumes by recipe, selected source and file signature. Use `scan --rehash` to verify bytes even on an unchanged file signature. Identical SHA-256 bytes under the same decoder and recipe reuse one measurement. Optional unavailable stores are listed as omitted, with their last observations retained. Check `GET /api/card-mana/status` for coverage, queue, holds and run counts. A run describes the latest work batch. Library totals describe active faces across runs.

## Storage and scope

The local derived index in ignored `data/card-mana/` contains source fingerprints, occurrence history, digest-linked measurements and progress. No image copies, signed card edits, inventory grants, subscriber writes or network telemetry are involved. Alternate store configurations use separate index names. The default SQLite limit is 128 MiB plus a bounded rollback journal. Workers run in-process with a fixed role, empty execution arguments, one in-flight file per thread and a 45-second response deadline. Only the explicit full scan uses up to four threads. The API uses one. The CLI and API share this module and index.

Tests live in `tests/card-mana*.test.mjs`. The tests exercise the palette, conservation, tiny shares, application policies, identity selection, worker cleanup, recovery, deduplication and save-triggered invalidation against temporary fixtures.
