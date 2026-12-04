"""Opt-in local sung syllable timing research adapter (no network/model fetching)."""
import argparse
import hashlib
import json
import math
import platform
import resource
import time
import wave
from pathlib import Path

import numpy as np

RATE, STEP = 16000, 320
MANIFEST = Path(__file__).with_name("aligner-models.json")


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def emit(path, data):
    # Never overwrite a previous receipt.
    encoded = json.dumps(data, indent=2, allow_nan=False) + "\n"
    with path.open("x", encoding="utf-8") as f:
        f.write(encoded)


def audio(path):
    with wave.open(str(path)) as f:
        if (f.getnchannels(), f.getsampwidth(), f.getframerate(), f.getcomptype()) != (1, 2, RATE, "NONE"):
            raise ValueError("provide 16 kHz mono signed 16-bit PCM WAV")
        n = f.getnframes()
        if not 400 <= n <= RATE * 360:
            raise ValueError("length must be 25 ms to 360 seconds")
        arr = np.frombuffer(f.readframes(n), dtype="<i2")
        if arr.size != n:
            raise ValueError("truncated WAV")
    return arr.astype(np.float32) / 32768.0


def windows(x):
    # Wav2Vec2's standard conv front-end has receptive field 400, stride 320.
    # Keep only assigned global frames so +/- 2s context cannot shift timestamps.
    count = 1 + (len(x) - 400) // STEP
    for first in range(0, count, 1500):
        final = min(first + 1500, count)
        begin_frame = max(0, first - 100)
        start = begin_frame * STEP
        end = min(len(x), (final + 100) * STEP + 400 - STEP)
        yield x[start:end], slice(first - begin_frame, final - begin_frame)


def wordplan(data):
    if not isinstance(data.get("words"), list) or not data["words"]:
        raise ValueError("expected non-empty words list")
    seen, out = set(), []
    for w in data["words"]:
        if not isinstance(w["id"], str) or not w["id"] or w["id"] in seen or not isinstance(w["text"], str) or not w["text"].strip() or not w["syllables"]:
            raise ValueError("invalid word")
        seen.add(w["id"])
        for s in w["syllables"]:
            if not isinstance(s["id"], str) or not s["id"] or s["id"] in seen or not isinstance(s["text"], str) or not s["text"].strip() or not isinstance(s["ctc"], str) or not s["ctc"] or not s["ctc"].isascii() or not all(c.isalpha() or c=="'" for c in s["ctc"]) or s["ctc"] != s["ctc"].lower():
                raise ValueError("explicit lowercase ASCII CTC letters required per syllable")
            seen.add(s["id"])
            out.append(dict(id=s["id"], text=s["text"], ctc=s["ctc"], word_id=w["id"]))
    return out


def viterbi(logits, letters, blank):
    """Standard full-sequence CTC Viterbi; free blank leading/trailing silence."""
    t, classes = logits.shape
    if not 0 <= blank < classes or not letters or any(not 0 <= x < classes or x == blank for x in letters):
        raise ValueError("unsupported token or blank")
    states = np.full(2 * len(letters) + 1, blank, dtype=np.int32)
    if t * len(states) > 32_000_000 or t < len(letters):
        raise ValueError("alignment size outside research bounds")
    states[1::2] = letters
    scores = np.full(len(states), -np.inf, dtype=np.float64)
    scores[0] = 0
    skips = np.zeros(len(states), dtype=bool)
    skips[3::2] = states[3::2] != states[1:-2:2]
    trace = np.empty((t, len(states)), dtype=np.uint8)
    indices = np.arange(len(states))
    for i in range(t):
        step = np.r_[-np.inf, scores[:-1]]
        skip = np.r_[-np.inf, -np.inf, scores[:-2]]
        skip[~skips] = -np.inf
        choices = np.stack((scores, step, skip))
        direction = choices.argmax(axis=0)
        trace[i] = direction
        scores = choices[direction, indices] + logits[i, states]
    state = len(states) - 1
    if scores[state - 1] > scores[state]:
        state -= 1
    if not math.isfinite(scores[state]):
        raise ValueError("no finite CTC path")
    hits = [[] for _ in letters]
    for i in range(t - 1, -1, -1):
        if state % 2:
            hits[state // 2].append(i)
        state -= int(trace[i, state])
    if state != 0 or not all(hits):
        raise ValueError("incomplete CTC path")
    return [(frames[-1], frames[0] + 1) for frames in hits]


def boundaries(spans, probs, threshold=.3, radius=15):
    """Research approximation: unique ordered local peaks near raw CTC starts."""
    if probs.ndim != 1 or not np.isfinite(probs).all() or np.any((probs < 0) | (probs > 1)):
        raise ValueError("bad boundary probabilities")
    peaks = [i for i, p in enumerate(probs)
             if p >= threshold and (i == 0 or p > probs[i-1]) and (i+1 == len(probs) or p >= probs[i+1])]
    used, result = set(), []
    for i, (start, end) in enumerate(spans):
        lower = result[-1][0] + 1 if result else 0
        upper = min(end, spans[i+1][0]) if i+1 < len(spans) else end
        nearby = [j for j in peaks if j not in used and lower <= j < upper and abs(j-start) <= radius]
        pick = min(nearby, key=lambda j:(-float(probs[j]), abs(j-start), j)) if nearby else start
        if nearby:
            used.add(pick)
        result.append((pick, end, bool(nearby)))
    # A snap into the preceding gap narrows the previous span rather than
    # inventing overlapping adjacent syllables.
    return [(s, min(e, result[i+1][0]) if i+1 < len(result) else e, changed)
            for i, (s, e, changed) in enumerate(result)]


def infer(args):
    import onnxruntime as ort

    spec = read(MANIFEST)[args.backend]
    for name, expected in spec["files"].items():
        p = args.models / name
        if p.stat().st_size != expected["bytes"] or sha(p) != expected["sha256"]:
            raise ValueError("pinned model does not match: " + name)
    wav_hash, lyric_hash = sha(args.wav), sha(args.lyrics)
    y = audio(args.wav)
    syllables = wordplan(read(args.lyrics))
    vocab = read(args.models / "vocab.json")
    blank = vocab.get("<blank>", vocab.get("<pad>", vocab.get("-", 0)))
    if not isinstance(blank, int):
        raise ValueError("unknown blank")
    pattern = [vocab[letter] for s in syllables for letter in s["ctc"]]
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = args.threads
    opts.inter_op_num_threads = 1
    opts.log_severity_level = 3
    begin = time.perf_counter()
    enc = ort.InferenceSession(str(args.models / spec["encoder"]), sess_options=opts, providers=["CPUExecutionProvider"])
    head = ort.InferenceSession(str(args.models / "boundary.onnx"), sess_options=opts, providers=["CPUExecutionProvider"]) if args.backend == "tune" and args.boundary == "refine" else None
    load = time.perf_counter() - begin
    takes = []
    for _ in range(args.repeat):
        beg = time.perf_counter()
        all_logits, all_hidden = [], []
        name = enc.get_inputs()[0].name
        typ = enc.get_inputs()[0].type
        for chunk, kept in windows(y):
            pred = enc.run(None, {name: chunk[None,:].astype(np.float16 if typ=="tensor(float16)" else np.float32)})
            logits = pred[0][0, kept, :]
            if logits.size == 0 or not np.isfinite(logits).all():
                raise ValueError("invalid encoder output")
            all_logits.append(logits)
            if head:
                all_hidden.append(pred[1][0, kept, :])
        logits = np.concatenate(all_logits)
        if logits.shape[0] != 1 + (len(y)-400)//STEP:
            raise ValueError("encoder frame grid not compatible with 20 ms stride")
        tokens = viterbi(logits, pattern, blank)
        loc, spans = 0, []
        for s in syllables:
            n = len(s["ctc"])
            spans.append((tokens[loc][0], tokens[loc+n-1][1]))
            loc += n
        if head:
            hidden = np.concatenate(all_hidden)[None, :, :].astype(np.float32)
            probs = head.run(None, {head.get_inputs()[0].name: hidden})[0].reshape(-1)
            if probs.size != logits.shape[0]:
                raise ValueError("boundary frame count mismatch")
            refined = boundaries(spans, probs)
        else:
            refined = [(s, e, False) for s, e in spans]
        takes.append(time.perf_counter() - beg)
    nbytes = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if platform.system() != "Darwin":
        nbytes *= 1024
    provenance = dict(model=spec["repo"], model_revision=spec["revision"], runtime="onnxruntime:"+ort.__version__,
                      provider="CPUExecutionProvider", source_audio_hash=wav_hash, lyrics_sha256=lyric_hash,
                      analysis_run_id=args.run_id, license="CC BY-NC 4.0",
                      boundary_method="local-ordered-peak" if head else "ctc-only")
    rows = [dict(type="syllable", text=a["text"], id=a["id"], word_id=a["word_id"], vocal_track_id="vocals_01",
                 start_ms=20*s, end_ms=20*e, raw_ctc_start_ms=20*raw[0], boundary_peak_selected=picked,
                 estimated=True, pitch_contour_ref=None, confidence=None, provenance=provenance)
            for a, raw, (s,e,picked) in zip(syllables, spans, refined)]
    emit(args.out, dict(contract="hapa.audio-atlas.research-alignment/v1", backend=args.backend, provenance=provenance,
                        inference_times_s=takes, model_load_s=load, audio_duration_s=len(y)/RATE, peak_rss_bytes=nbytes,
                        platform=platform.platform(), machine=platform.machine(), threads=args.threads,
                        frames=int(logits.shape[0]), rows=rows))


def score(args):
    ref = read(args.reference)
    pred = [read(p) for p in args.predictions]
    gold = ref["onsets_ms"]
    if not gold or any(not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v) or v<0 for v in gold.values()):
        raise ValueError("invalid or empty reference")
    out = []
    for a in pred:
        for key in ("source_audio_hash", "lyrics_sha256"):
            if a["provenance"][key] != ref[key]:
                raise ValueError("reference and prediction do not have the same input: "+key)
        pairs = [(r["id"], r["start_ms"]) for r in a["rows"]]
        if len({k for k,_ in pairs}) != len(pairs):
            raise ValueError("duplicate syllable IDs")
        ix = dict(pairs)
        missing = sorted(set(gold)-set(ix))
        deltas = {k:abs(ix[k]-v) for k,v in gold.items() if k in ix}
        errors = list(deltas.values())
        out.append(dict(backend=a["backend"], references=len(gold), matched=len(errors), missing_ids=missing,
                        unexpected_ids=sorted(set(ix)-set(gold)), errors_ms=deltas,
                        median_ms=float(np.median(errors)) if errors else None,
                        p90_ms=float(np.percentile(errors,90)) if errors else None,
                        strict_gross_rate=(len(missing)+sum(x>500 for x in errors))/len(gold),
                        comparison_complete=not missing,
                        inference_times_s=a.get("inference_times_s"), cold_including_model_load_s=a["model_load_s"]+a["inference_times_s"][0] if a.get("inference_times_s") else None,
                        peak_rss_bytes=a.get("peak_rss_bytes"), provenance=a["provenance"]))
    emit(args.out, dict(contract="hapa.audio-atlas.research-alignment-score/v1",
                        reference_kind=ref["reference_kind"], arms=out))


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd",required=True)
    a = sub.add_parser("infer")
    a.add_argument("--backend",choices=("stock","tune"),required=True)
    for name in ("models","wav","lyrics","out"):
        a.add_argument("--"+name,type=Path,required=True)
    a.add_argument("--run-id", required=True)
    a.add_argument("--boundary",choices=("refine","ctc"),default="refine",help="Tune only: compare the research refinement against raw CTC starts")
    a.add_argument("--threads",type=int,choices=range(1,17),default=8)
    a.add_argument("--repeat",type=int,choices=range(1,6),default=2)
    a.add_argument("--research-only",action="store_true",required=True)
    b=sub.add_parser("score")
    b.add_argument("--reference",type=Path,required=True)
    b.add_argument("--out",type=Path,required=True)
    b.add_argument("predictions",type=Path,nargs="+")
    args=p.parse_args()
    (infer if args.cmd=="infer" else score)(args)


if __name__=="__main__":
    main()
