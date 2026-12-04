#!/usr/bin/env python3
"""Explicit one-file, no-network Core ML diarization bridge for Audio Atlas."""
import argparse, hashlib, itertools, json, math, os, pathlib, re, subprocess, sys, tempfile, time, wave
ROOT = pathlib.Path(__file__).resolve().parent
PIN = "68e797fd93a66f005024ecfd298a5d630cb59675b8f74d28df4dbc58337a49b1"
REV = "25a90f97f254428d4b30374b76af9c74fdee8327"
RUNTIME = "84f3724aa6fd7b53cb90360270acdf0276665fb4"
def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
def validate(d):
    if d.get("model_revision")!=REV or d.get("runtime_revision")!=RUNTIME or d.get("frame_ms")!=10:raise ValueError("native runtime/model receipt mismatch")
    dur=d["duration_ms"]
    if type(dur)!=int or not 0<dur<=600000:raise ValueError("invalid duration")
    if not 1<=len(d["passes"])<=5:raise ValueError("invalid passes")
    for i,p in enumerate(d["passes"]):
        if p["index"]!=i or not math.isfinite(p["inference_seconds"]) or p["inference_seconds"]<=0 or not abs(p["frames"]*10-dur)<=100:raise ValueError("invalid frame receipt")
        for s in p["segments"]:
            if not re.fullmatch(r"speaker-[0-7]",s["speaker"]) or type(s["start_ms"])!=int or type(s["end_ms"])!=int or not 0<=s["start_ms"]<s["end_ms"]<=dur:raise ValueError("invalid anonymous segment")
    return d
def score(native,ref):
    ref_segs=ref["segments"]; dur=ref["duration_ms"]
    if abs(dur-native["duration_ms"])>10 or not 0<dur<=600000:raise ValueError("fixture duration mismatch")
    ref_labels=sorted({s["speaker"] for s in ref_segs}); assert len(ref_labels)<=2
    mids=list(range(5,dur,10))
    def bins(segs):
        ans=[set() for t in mids]
        for s in segs:
            a=max(0,(s['start_ms']+4)//10);b=min(len(ans),(s['end_ms']+4)//10)
            for j in range(a,b):ans[j].add(s['speaker'])
        return ans
    ref_frames=bins(ref_segs)
    results=[]
    for p in native["passes"]:
        pred=p["segments"]; pred_labels=sorted({s["speaker"] for s in pred})
        pred_frames=bins(pred)
        # Assign anonymous output slots injectively to each reference slot, maximizing overlap.
        assignments=itertools.permutations(pred_labels+[f"unmatched{i}" for i in range(max(0,len(ref_labels)-len(pred_labels)))],len(ref_labels))
        def count(mapped):
            corr=miss=fa=confuse=0
            for r,h in zip(ref_frames,pred_frames):
                hits=len({mapped[lab] for lab in r}&h)
                corr+=hits;miss+=max(0,len(r)-len(h));fa+=max(0,len(h)-len(r));confuse+=min(len(r),len(h))-hits
            return corr,miss,fa,confuse
        col=max((count(dict(zip(ref_labels,labels))) for labels in assignments),key=lambda x:x[0])
        support=sum(len(r) for r in ref_frames)
        results.append(dict(reference_speakers=len(ref_labels),detected_slots=len(pred_labels),fixture_reference_speaker_ms=10*support,
          fixture_matched_ms=10*col[0],fixture_miss_ms=10*col[1],fixture_false_alarm_ms=10*col[2],fixture_confusion_ms=10*col[3],
          fixture_unadjusted_error_rate=round(sum(col[1:])/support,6) if support else None))
    return results
def run(a):
    source=a.audio.resolve(strict=True)
    if source.suffix.lower()!=".wav" or source.stat().st_size>96_000_000:raise ValueError("bounded local WAV required")
    file_id=sha(source)
    with wave.open(str(source),"rb") as f:
        duration=f.getnframes()/f.getframerate()
        if f.getcomptype()!="NONE" or not (0<duration<=600) or not 1<=f.getnchannels()<=2:raise ValueError("PCM WAV up to ten minutes; mono or stereo")
    pins_path=a.runner_root/"candidate-pins.json"
    if sha(pins_path)!=PIN: raise ValueError("pinned model manifest altered")
    pins=json.loads(pins_path.read_text())
    model_dir=a.runner_root/"candidate"
    for pin in pins["files"]:
        path=model_dir/pin["path"]
        if path.is_symlink() or not path.is_file() or path.stat().st_size!=pin["size"] or sha(path)!=pin["sha256"]: raise ValueError("invalid pinned model file")
    binary=a.runner_root/"build/release/atlas-nemotron3"
    if not binary.is_file(): raise ValueError("isolated native binary not installed")
    binary_hash=sha(binary)
    with tempfile.TemporaryDirectory(prefix="atlas-diarization-") as t:
        out=pathlib.Path(t)/"result.json"
        start=time.monotonic()
        proc=subprocess.run([str(binary),str(source),str(model_dir),str(out),str(a.repeat)],capture_output=True,text=True,timeout=240,check=True)
        elapsed=time.monotonic()-start
        rec=validate(json.loads(out.read_text()))
    if sha(source)!=file_id or sha(binary)!=binary_hash: raise ValueError("source changed during inference")
    rec["schema"]="hapa.audio.atlas.watcher.diarization.v1"
    rec["source_audio_sha256"]=file_id
    rec["runtime_binary_sha256"]=binary_hash
    rec["model_manifest_sha256"]=PIN
    rec["end_to_end_seconds"]=round(elapsed,6)
    rec["confidence"]=None
    for p in rec["passes"]:
        p["speaker_slots"]=len({s["speaker"] for s in p["segments"]})
        p["inference_realtime_factor"]=round(rec["duration_ms"]/1000/p["inference_seconds"],4)
    if a.reference:
        rec["fixture_score"]=score(rec,json.loads(a.reference.read_text()))
    return rec
def cli():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--audio",type=pathlib.Path,required=True)
    p.add_argument("--runner-root",type=pathlib.Path,default=ROOT)
    p.add_argument("--reference",type=pathlib.Path)
    p.add_argument("--repeat",type=int,choices=range(1,6),default=1)
    a=p.parse_args()
    print(json.dumps(run(a),sort_keys=True))
if __name__=="__main__":cli()
