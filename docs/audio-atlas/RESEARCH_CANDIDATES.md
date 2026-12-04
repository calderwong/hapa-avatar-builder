---
title: Audio Atlas research candidates
status: isolated opt-in research; no active defaults changed
updated: 2026-12-04
---

# Audio Atlas research candidates 🧵

This is an operator-invoked research lane in Avatar Builder, not a second Song
store or a new process behind the normal analysis button. It leaves incumbent
whole-song lyric timing, offline beat analysis, saved runs and promotion gates
alone. A machine result can be preserved and compared without becoming a
reviewed observation.

```sh
node cli/audio-atlas.mjs research catalog
node cli/audio-atlas.mjs research normalize demucs-mlx /ABS/raw.json \
  --audio=/ABS/source.wav --source-kind=synthetic > /ABS/research-receipt.json
node cli/audio-atlas.mjs research verify /ABS/research-receipt.json \
  --audio=/ABS/source.wav --raw=/ABS/raw.json
```

`normalize` accepts a bounded mono/stereo PCM WAV and an explicit source class,
`synthetic`, `public-attributed`, or `owner-authorized`. UTMOST accepts only
synthesized speech. The CLI binds the source WAV and unmodified raw receipt by
SHA-256, projects original timing into integer source samples, and checks typed
observations. It does not prove the raw output is authentic on its own: execution
evidence comes from the runner, its pinned artifacts, and the test receipts.
It does not write to the Atlas database, mark findings accepted or import audio.
No runner ships weights, downloaded source code or benchmark audio.

## Entry points on a workstation with separately provisioned pins

Run from the Builder checkout. Set the paths yourself for your isolated Python,
model, source and output areas. For the qualified workstation, the owner-local
benchmark folder separately records the exact tested paths. Only use audio you
have permission to analyze. Keep model frameworks and code off the network when
analyzing local audio.

| Candidate | Explicit entry point | Guard |
| --- | --- | --- |
| Tune Studio and stock MMS | `scripts/audio-atlas-research/alignment/atlas-aligner.py infer --backend tune --models "$ALIGN_MODELS" --wav "$WAV" --lyrics "$LYRICS_JSON" --out "$NEW_RAW" --run-id "$RUN_ID" --research-only` | English, 16 kHz mono PCM; CC BY-NC 4.0 research-only weights. Use `--boundary ctc` for the separately selectable head-off Tune arm, `--backend stock` for stock MMS. |
| Nemotron 3 | `scripts/audio-atlas-research/diarization/diarize.py --runner-root "$NEMOTRON_STAGING" --audio "$WAV" --repeat 3` | Requires the pinned external FluidAudio build and Core ML snapshot; recording-local slots only, never names. |
| Beat This Live | `scripts/audio-atlas-research/rhythm/beat_this_live_atlas.py --wav "$WAV" --output "$NEW_RAW" --upstream "$LIVE_SOURCE" --checkpoint "$LIVE_WEIGHT" --chunk-ms 80 --prove-prefix` | 22,050 Hz mono PCM16; causal file replay, not live audio-device qualification. Optionally supply source-bound `--truth` for scoring. |
| Demucs MLX | `scripts/audio-atlas-research/stems/atlas_demucs_mlx.py --enable-demucs-mlx --source "$WAV" --weights-dir "$DEMUCS_WEIGHTS" --out-dir "$NEW_OUTPUT_DIR" --repeat 3` | Explicit enable, 180 s limit, pinned MLX runtime and checkpoint; generated view only, new directory, no automatic source promotion. |
| UTMOST | `scripts/audio-atlas-research/expression/runner.py --assets-dir "$UTMOST_STAGING" --research-only --output "$NEW_RAW" "$WAV"` | Separate source/weights under CC BY-NC 4.0; OS-enforced network denial; one synthesized utterance per source; optional `--expression` is operator-supplied intent, not an inferred mental state. |

Run each Python entry with its documented dependencies and a no-network OS
profile. The Silicon Nexus proof used `sandbox-exec -p
'(version 1) (allow default) (deny network*)'` for all five copied commands.
The expression wrapper refuses to start if it cannot observe that denial.
Nemotron's `Package.swift` requires the copied **source distribution** of
FluidAudio 0.18.5 at the recorded revision in a separate build root; use
`swift build --scratch-path build -c release` there once the pinned source and
model are available. Do not copy the compiled binary or downloaded sources into
the Builder tree.

## What ran on the M3 Ultra

| Candidate | Measured result | Decision |
| --- | --- | --- |
| Tune Studio | Four research-use NUS clips, two songs and two singers, 52 mapped annotated syllable onsets. Median/P90: stock MMS 70.0/128.3 ms, Tune + head 61.1/115.6 ms, Tune CTC-only 58.1/104.5 ms. No errors >500 ms in these three arms. | Preserve explicit research comparison. No default alignment change; boundary head did not help on this pilot, and the six-song / 180-reference gate was not met. |
| Nemotron 3 | 25.02 s synthetic two-voice fixture: both anonymous slots in all three repeats, 6.1% fixture error, no confusion; silence had no segments. Warm median inference 79 ms; cold model load 44.6 s. | Useful optional segmentation candidate. No real-world speaker-accuracy claim; CPU+ANE requested but actual accelerator placement was not measured. |
| Beat This Live | Exact causal prefix readback. Beat/downbeat F1 on steady click fixture .958/.923 vs offline .980/.923; tempo transition .727/.615 vs offline .678/.571. Approximate median emission was 114/106 ms late in those cases; 80 ms chunk compute P95 152/172 ms. | Keep offline production. CPU causal inference works, but predictive delivery did not qualify and real device scheduling was not measured. |
| Demucs MLX | Same 120 s synthetic stereo input, model family and synchronized measurement: warm median pipeline 0.830 s on MLX vs 3.241 s stock PyTorch MPS, 3.90× faster. Candidate peak MLX allocation 5.00 GB. | Best immediate opt-in for generated stems. Exact output readback and same-model numerical agreement do not establish separation or alignment quality on real music. |
| UTMOST | Six real CPU inference calls over two synthetic utterances; warm ~8.6–9.4× real time. Preserves separate 1–5 valence/arousal/dominance, independent category scores, and null intended-expression similarity without a supplied target. | Keep in noncommercial synthetic-TTS research only. No accuracy, speaker identification or true emotion claim. |

For the sung pilot's 40 word-initial onsets, Tune and stock returned 40/40.
The incumbent Qwen3 worker returned 32/40; on those exact 32 positions its
median was 24.25 ms, versus 62.92 ms for Tune + head. Completeness and
matched-case accuracy are separate. The four clips are not certified held out
from Tune training and do not replace listening review. Missing model positions
remain missing. The receipt can derive a word *hull* from syllable boundaries
without presenting it as an independently measured word.

The research rhythm payload retains input availability separately from the
estimated beat timestamp. A causal model can be late; its event timestamp does
not tell you when a consumer could act. Stem observations retain source bounds,
generated artifact hash and output WAV rate/count. They are not a master
substitution or a drift correction. Perceived category scores are independent
and must not be rescaled into a single probability distribution.

## Provenance and next gate

- [Tune Studio checkpoint](https://huggingface.co/tuneperfect/tunestudio-aligner/tree/3564dc1bf90f62ce479b93be173a772d6ca8a279);
  stock [MMS ONNX](https://huggingface.co/onnx-community/mms-300m-1130-forced-aligner-ONNX/tree/2100fb247d8e43962eef24491597fbeb8b469531).
  [NUS-48E source terms](https://huggingface.co/datasets/guey-khala-mari/NUS-48E/blob/4bed1dc4e0dd77808edb3f3be87cb144a5ec3a06/corpus/README.txt):
  Duan, Fang, Li, Sim and Wang, APSIPA ASC 2013. Research-use clips stay local.
- [Nemotron paper](https://arxiv.org/abs/2611.12246),
  [Core ML checkpoint](https://huggingface.co/FluidInference/nemotron-3-diarization-coreml/tree/25a90f97f254428d4b30374b76af9c74fdee8327),
  [FluidAudio 0.18.5](https://github.com/FluidInference/FluidAudio/releases/tag/v0.18.5).
  Weight license: OpenMDW 1.1; do not assume permission beyond the license.
- [Beat This Live source](https://github.com/CPJKU/beat_this_live/tree/353065f154b50442b1bddfa5c020a40f0e64c564).
  Exact Zero checkpoint and upstream source SHA pins are in the runner.
- [Demucs MLX 1.6.1](https://pypi.org/project/demucs-mlx/1.6.1/),
  [selected checkpoint](https://huggingface.co/ssmall256/demucs-mlx/tree/35ecb1a906ec420b1a28069db575ad070d35860e).
- [UTMOST paper](https://arxiv.org/abs/2612.00824) and pinned
  [weights](https://huggingface.co/sarulab-speech/UTMOST/tree/19ad4702b883b73a7642c0d389c77f17defd998f).
  Production licensing, human perception validation and integration are separate.

Turn-to-Lore reflection: reuse Builder's immutable run, source clock, review
and playback contracts; don't create another Song store. A model executing
locally is different from accurate timing, acceptable latency, permission
to deploy, or genuine ANE residency. The useful next gate is a blind,
source-bound real-song comparison for Demucs and an independently annotated
six-song corpus for syllables. A tuned boundary head and a causal forward
pass were not by themselves the gains the watch suggested. Preserve all raw
arms and test replays. This report is a reusable Lesson Card candidate; it
does not replace original receipts or the December 4 watcher request.
