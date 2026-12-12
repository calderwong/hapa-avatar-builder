---
name: hapa-card-mana
description: Measure or retrieve Hapa artwork's exact eight-color mana ratios, inspect Avatar Builder coverage, and apply consumer-specific grouping or payouts for crafting, games and other applications.
---

# Hapa Card Mana

For Hapa work, use the shared grounding and Agent Start in the Hapa checkout before the relevant owner's instructions. Avatar Builder owns its card index. The portable measurement package lives in `packages/card-mana` under the canonical Builder checkout. Resolve the active checkout from the task or the workstation's `~/Desktop/hapa-avatar-builder` alias. Use its `AGENTS.md` and local guide for current operational limits.

## Choose the source

- For a known card, retrieve its exact family and ID. Confirm the indexed artwork digest and recipe correspond to the requested image. Distinct cards can share identical artwork and retain distinct identities.
- For a new image, measure the original authorized file. Preserve the selected rendition and decode settings. A different crop, border or color conversion can change the result. A thumbnail gives an independent preview measurement.
- For coverage, read status first. Report measured, missing, stale and failed entries separately. Fully transparent or unavailable images have no measurement. Never stand in a neutral or zero distribution. Use the owner's scan only when indexing is requested. Respect pauses and reuse committed measurements. Investigate held items before repeating a failed run.

From the Builder root, choose the command matching the user's scope.

```sh
node cli/card-mana.mjs get "$KIND" "$CARD_ID"
node cli/card-mana.mjs image "$ART_FILE"
node cli/card-mana.mjs status
node cli/card-mana.mjs export > "$PRIVATE_OUTPUT"
node cli/card-mana.mjs scan
```

For a local library export, use a new private output file. Join each ready entry in `cards` to `images[card.digest].profile`. Coverage is in `summary`.

The Builder API also exposes `GET /api/card-mana?kind=…&id=…` and `GET /api/card-mana/status`. Use the existing owner session. Keep files in place and keep private paths and images out of shared exports.

## Preserve fractions

Use `packages/card-mana/README.md` for the ES module contract. For raw pixels feed original-resolution, straight sRGB RGBA8 to `meter(width,height)`, call `add` for each consecutive strip, then `profile(meterInstance.finish())`. For an existing reading or profile use `profile(reading)` directly. Save schema, recipe, integer weights, denominator and source identity. Store application policy separately.

- Exact share = `weights[color] / denominator`. All eight weights must sum to the denominator. Use `percentages(card, 8)` for labels, increasing the precision when tiny positive values round to zero. Never use rounded labels for later calculations.
- For crafting use `split(card, '2.5', groups)` or a user-selected amount. Each group's integer-string numerator is divided by the common integer-string denominator. Convert strings to BigInt for arithmetic. Normalize each ingredient separately before mixing.
- For whole-unit play use `whole(card, budget, groups)` only with an application-defined integer budget. Preserve the profile. Report cutoff ties when relevant.
- Omit groups for the original eight channels. If grouping is requested, supply an object mapping group names to disjoint color arrays covering Red, Orange, Yellow, Green, Blue, Purple, Black and White exactly once, with lowercase keys for color IDs. Rainbow is a separate wildcard mechanic. Suit and payment cost are independent of measurement.

Do not infer a fixed supply, recipe yield, mint permission or competitive balance from a profile alone.
