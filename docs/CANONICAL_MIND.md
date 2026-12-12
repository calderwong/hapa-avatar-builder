# Using Second Brain for an Avatar Mind

This optional local integration connects one Avatar to its existing Second
Brain namespace. Builder keeps the visual Card and assets. The owner retains
the narrative records. Public demo data and unbound local Avatars require no
Second Brain installation.

## Configure the local operator

Use a compatible Second Brain owner with `builder_memory.py`. Confirm the
namespace, grant and recovery point with the owner first. Keep your service
configuration outside source control. Set `HAPA_AVATAR_MIND_OWNER_CONFIG` to
the private JSON file or use the ignored `data/avatar-mind-owner.json`.

| Field | Value |
| --- | --- |
| `contract` | `hapa.builder-memory-service/v1` |
| `avatarId` | The operator-selected existing Avatar ID |
| `namespaceId` | `avatar:` followed by the same ID |
| `python`, `script` | Absolute paths to the owner interpreter and `builder_memory.py` |
| `db`, `accessFile` | Absolute paths to the owner database and access file |

Make the file readable only by its owner, for example with mode `0600`. Keep
the access file, records, real IDs and paths off the public branch. The adapter
uses the configured local program and passes data through standard input.
The browser cannot select an executable or grant. The hosted Pages demo
does not run an owner service.

## Save and recover

- In Mind, check the displayed owner and current revision before saving.
  Edits from one active queue follow the receipts for that queue. If a save
  fails, subsequent queued edits are held.
- A bound Mind read includes `canonicalMemory`. For an update use
  `expectedRevision` from that read. After a conflict, fetch the current
  revision, compare the intended edit and review any held local draft.
- The owner commits a Mind edit before Builder persists its visual record.
  If the second save fails or the owner times out, inspect both stores before
  retrying. The earlier commit may already have succeeded.
- If a Card already references an external owner and that binding disappears,
  restore the configuration before editing. Do not reconstruct Mind data from
  an old local draft.

## Verification

```sh
node --test tests/avatar-drafts.test.mjs tests/avatar-save-queue.test.mjs tests/tarot-media-history.test.mjs
HAPA_SECOND_BRAIN_TEST_ROOT="$SECOND_BRAIN_SOURCE" node --test tests/avatar-mind-owner.test.mjs
```

Set `SECOND_BRAIN_SOURCE` to a trusted compatible source checkout containing
`test_avatar_memory.py` and `builder_memory.py`. The integration check runs
a local Python owner with a synthetic temporary database and an isolated
fixture grant. It skips when no test root is supplied. Never point a fixture
at a live grant or database. A passing fixture does not verify your deployment.

## Why the draft check matters

The owner tracks individual occurrences. A draft from an older revision can
contain records that were deliberately removed. Combining lists by position
would restore them. The current draft check holds that edit for review and
preserves deletions. Tarot normalization likewise preserves the original
creation time of existing media when another item is attached.
