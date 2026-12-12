# Game sprite import

Hapa Avatar Builder owns the attachments. The image is an optional **Motion Avatar Sources** candidate on its exact native Avatar. Inspect it in the Avatar media workspace, or read `GET /api/avatars/:id` and follow the matching asset's `uri`. A running shell can still show an older Overwind projection. Open the full Avatar and check the local authoring response before inferring missing work. No rig, likeness approval, publication or remote acknowledgement is implied.

## Use

Use the local `hapa-avatar-sprites` kit to inspect art and prepare a reviewed `hapa.sprite-import.v1` packet. It has one row per selected native ID, a file `sheets/<id>.png` and `manifest.json`. For the whole roster select scope `all`. The PNG contains four columns and nine rows of 96 px transparent cells. The rows are down, left, up, roll, jump, swipe, hold, pet and wave. Right mirrors left. The first walking column is a standing pose.

```sh
node cli/attach-sprite-atlases.mjs --dry-run "$packet/manifest.json"
node cli/attach-sprite-atlases.mjs --apply "$packet/manifest.json" "$run_id"
node cli/attach-sprite-atlases.mjs --verify "$packet/manifest.json"
```

Apply only with authorization for the specific art and native IDs. Coordinate a quiet store interval with other writers. The dry-run ticket is the returned run_id. It binds both owner stores, the packet and the import code. Conflicting changes require fresh reconciliation. Reapplying identical artwork recognizes the same content and does no writing. A new sheet adds a candidate. A match never relies on a label alone.

The command must run in the canonical checkout with the default data paths. It uses the same assignAssetToSlot, attachment relationship, System Media record and AvatarOverwindOrigin commit primitives as the live asset route. Only new fields from the slot operation are applied, preserving previous raw records, legacy metadata, owner references and all existing activity. It emits local origin revisions in one batch. It does not hydrate or write memory, change canonical portraits, trigger a legacy subscriber fan-out, flush the outbox or start another service. Use the normal owner routes for independent delivery tasks.

## Placement and recovery

Follow [one rollback generation](BACKUP_RETENTION.md). Before admission, budget the full current and candidate stores, gzip images, online SQLite backup, outbox growth plus WAL and SHM, any overlapping retained point, the game packet and receipts. In the first 78-profile import the PNGs took under 5 MiB, while the full origin events added roughly 210 MiB plus journal overhead. The stores dominate the cost. Re-estimate from current files before a later batch. Scope caps include 36 MiB of new PNGs in one packet, 128 profiles, 370 MiB per staged JSON and a pre-change origin under 384 MiB. Never mirror source images. Do not admit a change if the budget, drive, owner coordination or recovery is uncertain.

The owner keeps one generation under `data/backups/avatar-game-sprites`. The confirmed report lives at `data/merge-reports/sprites-<run_id>.json`. The candidate stores original gzip bytes, an online consistent SQLite snapshot, code digests and content references for unchanged media and thumbnails. The writer decodes both preimages, checks exact digests, validates SQLite and the sequence, verifies reference stability, and checks for store drift. The intent contains expected before/after digests. This provides local change rollback on the same disk, without independent disaster protection.

* Verify a retained point without modifying the live stores with `node cli/attach-sprite-atlases.mjs --check-recovery`. This rehashes media in place. A `pin` in the previous generation protects it from retirement.
* If interrupted, preserve the sole pending point, any prior retained point and intent. Reconcile live store digests, origin mutation state and the referenced PNGs before choosing recovery. A pending directory precludes another apply. A partially applied write needs owner repair. Never blindly rerun or remove a pending point.
* For a restore rehearsal use an isolated, bounded directory. Inflate both gzip members to their original store names, compare both SHA-256 values to preimage.json in order, restore the SQLite backup to a new path and run quick_check, then resolve the shared media by digest. An actual rollback needs a coordinated owner window and revision comparison. Preserve any intervening records or delivered revisions through an owner correction. Never replace a live DB or its WAL. Shared originals stay intact.
* After local confirmation, the retained pointer selects the immediately preceding state. Cleanup applies only to this command's superseded unpinned metadata and snapshot files. If interrupted after selection, `--finish-retention` verifies the pointer against the receipt before finishing cleanup. Historical backups from other processes are outside its scope.

## Local verification

The first live import attached 78 images with 78 new local origin events. All 78 card and optional slot pairs and PNG digests matched in the running API. A repeat dry run found no additions. Three records had no source still and retained an explicit design-proposal tag. Human review and delivery through a separate projection remain independent.
