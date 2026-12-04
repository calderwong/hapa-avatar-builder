#!/usr/bin/env python3
"""Owner-local UTMOST evaluation bridge; not a production Atlas backend."""
import argparse
import hashlib
import io
import json
import math
import os
from pathlib import Path
import platform
import resource
import socket
import errno
import stat
import sys
import time
import wave

ROOT = Path(__file__).resolve().parent
SOURCE = "a97810a5f686ca873631b33a2545e66c4c9a57e0"
WEIGHT = "19ad4702b883b73a7642c0d389c77f17defd998f"
WEIGHT_SHA = "9f962ff1cd5d4e2fdd5ec39172bd5152b6fbe75317ed49687fa26599094d2173"
WEIGHT_NAME = "model.fp16.safetensors"
LIMIT = 24 * 1024 * 1024
EMOTIONS = ("Angry", "Happy", "Neutral", "Sad", "Surprise")

def scalar(raw, key, lower, upper):
    v = raw.get(key)
    if type(v) not in (float, int) or not math.isfinite(v) or not lower <= v <= upper:
        raise ValueError("invalid model field: " + key)
    return float(v)

def normalize(raw, target):
    raw_categories = raw.get("category")
    if not isinstance(raw_categories, dict) or set(raw_categories) != set(EMOTIONS):
        raise ValueError("invalid perceived category vector")
    p = {k: scalar(raw_categories, k, 0.0, 1.0) for k in EMOTIONS}
    label, origin = raw.get("emotion"), raw.get("emotion_source")
    if origin != ("given" if target else "predicted") or label != (target or max(p, key=p.get)):
        raise ValueError("mismatched expression conditioning")
    return {
        "quality_mos_1_to_5": scalar(raw, "qmos", 1.0, 5.0),
        "perceived_category_probabilities": p,
        "category_semantics": "Independent per-category listener-selection estimates; not a categorical distribution.",
        "perceived_leading_category": max(p, key=p.get),
        "requested_expression": target,
        "similarity_to_requested_expression_mos_1_to_5": scalar(raw, "emos", 1.0, 5.0) if target else None,
        "expression_conditioning": {"label": label, "source": "requested_by_operator" if target else "predicted_from_audio"},
        "perceived_vad_1_to_5": {k: scalar(raw, k, 1.0, 5.0) for k in ("valence", "arousal", "dominance")},
        "interpretation": "Estimated listener perception of this utterance, not the speaker's state or identity.",
    }

def digest(file):
    with file.open("rb") as f:
        h = hashlib.sha256()
        for c in iter(lambda: f.read(8 * 1024 * 1024), b""):
            h.update(c)
    return h.hexdigest()

def assert_offline():
    for address in (("127.0.0.1", 9), ("192.0.2.1", 9)):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
                probe.settimeout(0.4)
                result = probe.connect_ex(address)
        except OSError as e:
            result = e.errno
        if result not in (errno.EPERM, errno.EACCES):
            raise RuntimeError("offline sandbox required; use the runbook launcher")

def source_read(file):
    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or not 44 <= st.st_size <= LIMIT:
            raise ValueError("WAV must be a bounded regular file")
        data = f.read(LIMIT + 1)
    if len(data) != st.st_size:
        raise ValueError("file changed while reading")
    with wave.open(io.BytesIO(data), "rb") as w:
        sr, width, chans, frames = w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
        if width != 2 or chans not in (1, 2) or sr not in (16000, 22050, 24000, 32000, 44100, 48000):
            raise ValueError("expected mono/stereo 16-bit PCM WAV at a supported sample rate")
        if not 0.25 <= frames/sr <= 15:
            raise ValueError("expected one utterance, 0.25 to 15 seconds")
        pcm = w.readframes(frames)
        if len(pcm) != frames * chans * width or not any(pcm):
            raise ValueError("empty or incomplete WAV")
    return pcm, sr, chans, frames, hashlib.sha256(data).hexdigest()

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("audio", type=Path, nargs="+")
    ap.add_argument("--research-only", action="store_true", required=True, help="Acknowledge CC BY-NC and synthesized-speech scope.")
    ap.add_argument("--expression", choices=EMOTIONS)
    ap.add_argument("--repeat", type=int, choices=(1, 2, 3), default=2)
    ap.add_argument("--output", type=Path, required=True, help="Exclusive-create result JSON path.")
    ap.add_argument("--assets-dir", type=Path, default=ROOT)
    a = ap.parse_args()
    assets=a.assets_dir.resolve(strict=True)
    if len(a.audio) > 4 or a.output.exists() or a.output.is_symlink():
        ap.error("use at most four utterances and a new output path")
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", HF_HUB_DISABLE_IMPLICIT_TOKEN="1")
    assert_offline()
    clips = [source_read(path) for path in a.audio]
    weights = assets / "model" / WEIGHT_NAME
    pins = json.loads((ROOT / "pins.json").read_text())
    source_dir = assets / "source" / "utmost"
    python_files = {f.name for f in source_dir.glob("*.py") if not f.name.startswith("._")}
    if python_files != set(pins["python"]) or any((source_dir/f).is_symlink() or digest(source_dir/f)!=h for f,h in pins["python"].items()):
        raise ValueError("pinned upstream source changed")
    config = assets / "model" / "config.json"
    if config.is_symlink() or digest(config) != pins["config"]:
        raise ValueError("pinned upstream config changed")
    verified_start = time.monotonic()
    if weights.is_symlink() or weights.stat().st_size != 849427992 or digest(weights) != WEIGHT_SHA:
        raise ValueError("UTMOST checkpoint size or digest mismatch")
    verify_s = time.monotonic() - verified_start
    start = time.monotonic()
    sys.path.insert(0, str(assets / "source"))
    import torch
    import utmost
    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    model = utmost.load(assets / "model", device="cpu", fp16=True)
    load_s = time.monotonic() - start
    results = []
    for j in range(a.repeat):
        for i, (pcm, sr, chans, frames, sha) in enumerate(clips):
            audio = torch.frombuffer(bytearray(pcm), dtype=torch.int16).reshape(-1, chans).T.contiguous()
            start = time.monotonic()
            raw = model.predict(audio, sample_rate=sr, emotion=a.expression, batch_size=1)
            elapsed = time.monotonic() - start
            results.append(dict(clip_index=i, pass_index=j, warm=(i > 0 or j > 0), source_audio_sha256=sha,
                                start_ms=0, end_ms=round(frames * 1000 / sr), original_sample_rate=sr, audio_seconds=frames/sr,
                                wall_seconds=elapsed, real_time_factor=elapsed/(frames/sr), output=normalize(raw, a.expression)))
    peak_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    receipt = {
        "schema": "hapa.audio-atlas.perceived-vocal-expression/v1",
        "scope": "isolated_non_commercial_research",
        "candidate": "sarulab-speech/UTMOST",
        "source_revision": SOURCE, "weights_revision": WEIGHT, "weights_sha256": WEIGHT_SHA,
        "license": "CC-BY-NC-4.0", "no_upload": True, "network": "OS deny network transport checked with two sentinel connections", "input_unit": "one_synthesized_utterance_per_audio_file",
        "authoritative_atlas_write": False, "device": "CPU", "compute_dtype": str(model.dtype), "torch": torch.__version__,
        "platform": platform.platform(), "weights_verify_seconds": verify_s, "cold_import_and_load_seconds": load_s,
        "peak_process_rss_bytes": peak_rss if sys.platform == "darwin" else peak_rss * 1024, "records": results,
    }
    with a.output.open("x", encoding="utf-8") as f:
        json.dump(receipt, f, indent=2, allow_nan=False)
        f.write("\n")
    print(json.dumps({k: receipt[k] for k in ("schema", "device", "torch", "cold_import_and_load_seconds", "peak_process_rss_bytes")}))
    print(json.dumps([{"r": r["real_time_factor"], "q": r["output"]["quality_mos_1_to_5"]} for r in results]))

if __name__ == "__main__":
    main()
