# Canonical Mind edits

Configured Avatars read and write narrative Mind records through Second Brain.
Builder retains Avatar IDs, appearance, assets, Card custody and visual editing.
The Mind header shows the current canonical revision. The persisted visual Card
contains an owner reference instead of another authoritative Mind corpus.

The private ignored `data/avatar-mind-owner.json` binding (or
`HAPA_AVATAR_MIND_OWNER_CONFIG`) names one exact Avatar/namespace and existing
Second Brain CLI/database/access file. It must be mode0600 and use absolute
owner paths. The binding does not travel through the browser or Git. The current
deployment binds only `red-reaper`; other Avatars retain their existing behavior.
Canonical private views are local-only. Missing/denied owner access fails closed;
it never revives a legacy local Mind. No remote model or new service is started.

The existing UI full-Avatar saves and CLI `mind-set`, `mind-fact-set`, relationship
and context edits use the same owner adapter. `GET /api/avatars/:id/mind` includes
`canonicalMemory`; for a bound Avatar, `PUT` requires `{mind: patch,
expectedRevision: canonicalMemory.revision}`. Whole-Avatar/store writes retain
the read `mindOwner` revision. Conflicts require re-reading and reviewing the
edit; the adapter does not rebase or overwrite canon automatically.

UI saves serialize within the same live edit chain and consume only their own
accepted receipts. Failed saves hold later queued edits. Local drafts from a
different canonical revision stay in draft storage and are excluded from merge
and automatic replay, so deleted/private memory cannot be revived by a stale
cache. The original draft can be reviewed separately; a conflict is not acceptance.

One finite owner process handles each operation: 15-second deadline, then SIGTERM
and 750ms kill grace, bounded stdin/stdout and diagnostics, no shell or inherited
provider credentials. Concurrent reads share only the current in-flight snapshot;
no stale TTL cache is used. Owner record changes and their receipt are atomic.
Visual-store persistence is a separate transaction: a failed visual save after
canonical commit remains a partial outcome, resolved by owner readback.

The full pre-change Avatar store was verified once (336,588,357 bytes) as part of
the existing Hapa Harness recovery generation, within its 16 GiB checkpoint and
20 GiB aggregate budget. No media/model copies or historical backup deletions were
made. Same-volume rollback is not independent disk protection. Restore only the
affected Red fields after reviewing subsequent writes, with the canonical writer
stopped and this binding disabled; never overwrite unrelated later owner data.

Technical evidence: seven owner tests, eight Builder/queue/draft tests, production
build, and live API timestamp-only edit at owner head1085→1086 with unchanged
semantic Mind hash. Browser Mind header displayed canonical revision1086.
Full skill/tool mount, release benchmarks and human acceptance remain separate.

Reused surfaces are the existing Mind UI, API, CLI and canonical Avatar owner.
The meaningful learning is that source occurrence IDs and array presentation
order must remain separate, and legacy draft unioning is unsafe after ownership
cutover. No Tarot/3D behavior or media pipeline was changed.
