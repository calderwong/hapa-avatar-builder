# @hapa/card-mana

An offline ES module for sharing a card's eight color ratios between applications. The pure entry needs no dependencies, filesystem, decoder, server or default mana budget. Use the directory as a local package dependency or import its index.js directly. For Agent entry in a Hapa checkout, see the host's AGENTS.md and the hapa-card-mana skill.

The optional Node adapter decodes image bytes using sharp 0.34.5. For a standalone checkout, run `npm install` in the package directory when that adapter is needed. Hosts that already provide sharp can use the local node.js entry directly. The core remains usable with optional dependencies omitted.

```js
import { measureBytes } from '@hapa/card-mana/node';
const card = await measureBytes(bytes); // bytes is an encoded image Buffer
```

## Measure once

Decode the chosen artwork at original resolution to row-major straight RGBA8 in sRGB. Pass one buffer or consecutive strips with complete pixels. Alpha controls the vote, so a fully transparent input has no measurable mana. Width × height must be between 1 and 64 million pixels inclusive.

```js
import { meter, profile, percentages, split, whole } from './index.js';

const red = [239,106,91,255], green = [113,190,131,255];
const scan = meter(4,1);
scan.add(Uint8Array.from([...red, ...red, ...red, ...green]));
const card = profile(scan.finish());
console.log(percentages(card).red); // '75.00000000'
```

Retain the entire JSON-safe profile and associate it with the source image digest, rendition identity and decoder settings. Profiles carry no artwork, file paths, game rules or credentials. Each channel's exact fraction is `weights[color] / denominator`. The denominator equals the sum of all alpha bytes times 65,536. At the pixel limit, the maximum is 1,069,547,520,000,000, safely below 2⁵³. The numeric ratios are derived convenience values. Use the integer fractions when precision matters.

Optional `meter(width,height,grid)` adds a local concentration overlay with at most 96 × 96 tiles. The overlay stays outside the profile. `profile(reading)` validates a measurement or stored profile and recomputes ratios from the full weights. `percentages(reading, places=8)` formats each percentage independently with exact half-up rounding, so labels may not sum to precisely 100. Formatted values have no role in subsequent calculations.

## Choose application rules

```js
const groups = {
  heat: ['red','orange','yellow'],
  growth: ['green','blue'],
  spirit: ['purple','black','white'],
};
const craft = split(card, '2.5', groups); // 1.875 heat, 0.625 growth
const game = whole(card, 4);             // 3 red, 1 green
```

- `group(card, groups)` sums integer weights over a complete partition of all eight colors. Every color must occur once, including those whose weight happens to be zero.
- `split(card, amount, groups?)` multiplies each share by a nonnegative safe integer or decimal string with up to 64 digits on either side of the decimal point. It returns integer strings in `numerators` and one shared integer string in `denominator`. Use BigInt for arithmetic on those strings. This preserves repeating fractions and tiny amounts. A consumer combining multiple ingredients should sum the scaled fractions using a common denominator.
- `whole(card, budget, groups?)` apportions a nonnegative safe integer by largest remainder. It returns `{mana,tie}`. Equal remainders use palette order or the provided group's JavaScript key order. A cutoff tie sets `tie`. Apply this only at a boundary requiring whole units.

A higher-resolution card does not contribute more to a recipe. Scale each card's normalized fraction by its chosen ingredient quantity before pooling. Keep conversion settings on the consuming application. A profile does not imply a card's Dao, playable cost, ownership, publication or issuance.

## Provenance

Adapted from Hapa Versus Mana Lab v1.1 (scorer SHA-256 `38560a5ebb34d04cac0c02a08eefac3f841e63d48e29b084637db8fff932aee5`). The [eight Versus inks](https://github.com/calderwong/hapa-verseUs-prototype/blob/d7c7a6feed53cf96b64c6fade0ba09c2e4e18c29/src/hapa/presentation/palette.js) inform the calibration. Rainbow remains a game wildcard. Pink has no independent bucket. The pixel recipe uses interpolated OKLab lightness, chroma and hue memberships, then fixed-point per-pixel votes. Exactness applies to the measured vote fractions. Different artwork, decoders, color management or math implementations can change a measurement. Exchange a verified profile to share the exact same ratios across apps.

The JSON schema is `hapa.card-mana/v1`. The pixel recipe stays `hapa-versus/pixel-mana/1.1` for compatibility. Version future changes to the measurement separately from changes to game rules. Hapa.ai / Calder Wong and Hapa Avatar Builder contributors, MIT. Source media rights remain with their owners.
