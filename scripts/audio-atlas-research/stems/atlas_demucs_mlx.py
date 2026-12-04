#!/usr/bin/env python3
"""Owner-private, opt-in Audio Atlas generated stem view."""
import argparse
import hashlib
import importlib.metadata as md
import json
import math
import os
from pathlib import Path
import platform
import resource
import shutil
import sys
import time
import wave

MODEL = "htdemucs"
WEIGHT_REV = "35ecb1a906ec420b1a28069db575ad070d35860e"
WEIGHT_PINS = {
    "htdemucs.safetensors": (168005865, "339d267a7a6983a11eedbdc00413c602a65e9b9103f695fb5c2b2a481cd9d297"),
    "htdemucs_config.json": (4215, "23657b19db14771aecf366ceedbf846c1386836c10043c97f4569acf05526b78"),
}
PACKAGES = {"demucs-mlx":"1.6.1", "mlx":"0.32.5", "mlx-audio-io":"1.3.24", "mlx-spectro":"0.9.10"}
LABELS = ("drums", "bass", "other", "vocals")
PROFILE = "demucs-mlx-1.6.1-htdemucs"
OUT_SAMPLE_RATE = 44100
MAX_SECONDS = 180
DISK_RESERVE = 25_000_000_000

def sha256(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def describe_pcm(path):
    if not path.is_file() or path.suffix.lower() != ".wav":
        raise ValueError("one local PCM WAV file required")
    with wave.open(str(path), "rb") as w:
        ch, sample_bytes, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        # Prevent float or malformed compressed audio from silently reaching native code.
        if w.getcomptype() != "NONE" or ch not in (1,2) or sample_bytes not in (2,3,4):
            raise ValueError("use uncompressed mono/stereo PCM16/24/32 WAV")
        if not (8000 <= sr <= 96000 and 0 < n <= sr * MAX_SECONDS):
            raise ValueError(f"sample rate 8–96 kHz, duration >0–{MAX_SECONDS}s")
        if len(w.readframes(n)) != n*ch*sample_bytes:
            raise ValueError("truncated PCM payload")
    return dict(frames=n,sample_rate_hz=sr,channels=ch,bytes_per_sample=sample_bytes,seconds=n/sr)

def verify_weights(directory):
    for name, (size, digest) in WEIGHT_PINS.items():
        f = directory / name
        if f.is_symlink() or not f.is_file() or f.stat().st_size != size or sha256(f) != digest:
            raise ValueError(f"verified weights are required before offline inference: {name}")

def save_json_new(path, row):
    tmp = path.with_suffix(".json.incomplete")
    with tmp.open("x") as fp:
        json.dump(row, fp, indent=2, sort_keys=True, allow_nan=False)
        fp.write("\n")
        fp.flush()
        os.fsync(fp.fileno())
    tmp.rename(path)

def measure(a, turn_start):
    os.umask(0o077)
    source = a.source.resolve(strict=True)
    original = describe_pcm(source)
    source_hash = sha256(source)
    weights = a.weights_dir.resolve(strict=True)
    verify_weights(weights)
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        raise ValueError("this profile is qualified only on Apple Silicon")
    runtime = {k:md.version(k) for k in PACKAGES}
    if runtime != PACKAGES:
        raise ValueError(f"exact benchmark runtime required: expected {PACKAGES}, observed {runtime}")
    parent = a.out_dir.parent.resolve(strict=True)
    if shutil.disk_usage(parent).free < DISK_RESERVE + math.ceil(original["seconds"]*OUT_SAMPLE_RATE)*32+10_000_000:
        raise ValueError("insufficient output space within local disk reserve")
    dest = parent / a.out_dir.name
    if dest.exists() or dest.is_symlink():
        raise FileExistsError("a new output directory is required; no overwrite")
    os.environ.update(DEMUCS_MLX_NO_DOWNLOAD="1",HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",DEMUCS_MLX_CACHE_DIR=str(weights))
    import mlx.core as mx
    import numpy as np
    from demucs_mlx import Separator
    from demucs_mlx.audio import load_audio, save_audio
    if not mx.metal.is_available():
        raise RuntimeError("Metal is unavailable; no silent CPU fallback")
    mx.set_default_device(mx.gpu)
    mx.reset_peak_memory()
    start = time.perf_counter()
    sep = Separator(model=MODEL, seed=1204, shifts=1, overlap=.25, batch_size="auto", compile=a.compile,
                    attention_precision="fp16")
    mx.synchronize()
    init_seconds = time.perf_counter() - start
    runs = []
    dest.mkdir(mode=0o700)
    artifacts = []
    reconstruction = None
    for i in range(a.repeat):
        t0 = time.perf_counter()
        wave_mx, sr = load_audio(source, sr=sep.samplerate, dtype="float32")
        mx.eval(wave_mx)
        mx.synchronize()
        t1 = time.perf_counter()
        origin, stems = sep.separate_tensor(wave_mx, return_mx=True)
        mx.synchronize()
        t2 = time.perf_counter()
        shape = tuple(origin.shape)
        expected = original["frames"] * OUT_SAMPLE_RATE / original["sample_rate_hz"]
        if (sr != OUT_SAMPLE_RATE or shape[0] != 2 or abs(shape[-1]-expected)>2
                or set(stems) != set(LABELS)
                or any(tuple(s.shape)!=shape for s in stems.values())):
            raise RuntimeError("native model returned unexpected channels, frame grid, or stem set")
        run_dir = dest if i == 0 else (dest / (".warm-"+str(i)))
        if i:
            run_dir.mkdir(mode=0o700)
        for label in LABELS:
            # Float WAV preserves the waveform without per-stem normalization/clipping.
            save_audio(stems[label], run_dir / (label+".wav"), sr, clip="none", bits_per_sample=32, as_float=True)
        mx.synchronize()
        t3 = time.perf_counter()
        input_f64 = np.asarray(origin).astype(np.float64)
        rec = np.zeros(shape, dtype=np.float64)
        artifact_rows=[]
        for label in LABELS:
            f=run_dir/(label+".wav")
            read, observed_sr = load_audio(f,sr=sr,dtype="float32")
            sig=np.asarray(stems[label])
            actual=np.asarray(read)
            if observed_sr!=sr or actual.shape!=shape or not np.isfinite(actual).all():
                raise RuntimeError(f"bad written stem: {label}")
            if not np.array_equal(actual,sig):
                raise RuntimeError(f"float WAV readback changed samples: {label}")
            rec+=actual
            artifact_rows.append(dict(label=label, file=f.name, sha256=sha256(f), frames=shape[-1], channels=2,
                 sample_rate_hz=sr,peak=float(np.max(np.abs(actual))),rms=float(np.sqrt(np.mean(np.square(actual,dtype=np.float64)))),
                 role="generated_stem", encoding="float32_wave", sample_equal_readback=True))
        residual=float(np.sqrt(np.mean(np.square(rec-input_f64))))
        reference_rms=float(np.sqrt(np.mean(np.square(input_f64))))
        if i == 0:
            reconstruction=dict(input_rms=reference_rms,residual_rms=residual,
                residual_to_input_db=20*math.log10(residual/reference_rms) if residual>0 and reference_rms>0 else None)
            artifacts = artifact_rows
        else:
            # Verify and time full WAV encoding for warm iterations; clean up only files
            # this invocation owns, after checking that all four exact names were written.
            for s in LABELS: (run_dir/(s+".wav")).unlink()
            run_dir.rmdir()
        runs.append(dict(iteration=i, phase="cold_first_inference" if not i else "warm_same_process",
                decode_seconds=t1-t0,inference_seconds=t2-t1,encode_seconds=t3-t2,pipeline_seconds=t3-t0,
                inference_realtime_x=original["seconds"]/(t2-t1),pipeline_realtime_x=original["seconds"]/(t3-t0),
                validation_seconds=time.perf_counter()-t3, distinct_file_hashes=len({s["sha256"] for s in artifact_rows}),
                bit_identical_to_first=bool(i and [s["sha256"] for s in artifact_rows]==[s["sha256"] for s in artifacts])))
    sep.close()
    if sha256(source) != source_hash:
        raise RuntimeError("source changed; generated view is uncommitted")
    m=dict(schema="hapa.audio_atlas.generated_stems.v1",status="verified_generated_view",
           default_enabled=False, promotion="none", replaces_original=False,
           input=dict(sha256=source_hash,**original), model=dict(id=MODEL,profile=PROFILE,
               code_revision="9950c7daaa6ee3cf9622005e8be350c6c0163142",namespace="ssmall256/demucs-mlx",
               weights_revision=WEIGHT_REV,license="MIT",checkpoint_sha256=WEIGHT_PINS["htdemucs.safetensors"][1],
               checkpoint_config_sha256=WEIGHT_PINS["htdemucs_config.json"][1],runtime=runtime),
           settings=dict(compile=a.compile,shifts=1,seed=1204,overlap=.25,batch_size="auto",attention_precision="fp16"),
           source_map=dict(source_clock_hz=original["sample_rate_hz"],output_clock_hz=sr,zero_offset_samples=0,
               policy="same decoded timeline; native resampling to model rate; no mix alignment correction applied"),
           artifact_count=len(artifacts),artifacts=artifacts,reconstruction=reconstruction,
           telemetry=dict(hardware=dict(mx.device_info()),model_init_seconds=init_seconds,execution_seconds=time.perf_counter()-turn_start,
               peak_mlx_allocated_bytes=mx.get_peak_memory(),process_peak_rss_bytes=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
               runs=runs),network="offline; no downloads or cloud upload",qualification="synthetic/owner-local research only")
    save_json_new(dest/"receipt.json",m)
    return m

def main(argv=None):
    t0=time.perf_counter()
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--enable-demucs-mlx",action="store_true",required=True,help="explicitly enable this disabled-by-default experimental adapter")
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--weights-dir",type=Path,required=True)
    p.add_argument("--out-dir",type=Path,required=True)
    p.add_argument("--repeat",type=int,choices=range(1,5),default=1)
    p.add_argument("--compile",action=argparse.BooleanOptionalAction,default=True)
    a=p.parse_args(argv)
    try:
        receipt=measure(a,t0)
    except Exception as e:
        print(json.dumps(dict(status="failed_uncommitted",adapter=PROFILE,reason=type(e).__name__,detail=str(e)[:500])),file=sys.stderr)
        return 1
    print(json.dumps(receipt,sort_keys=True,allow_nan=False))
    return 0

if __name__=="__main__":
    sys.exit(main())
