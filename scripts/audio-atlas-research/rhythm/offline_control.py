#!/usr/bin/env python3
"""Replay the installed Atlas Beat This final0 path on one identical waveform."""
import argparse,json,os,pathlib,time
from beat_this_live_atlas import digest,local_imports,read_wav,score,SR
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--wav',type=pathlib.Path,required=True)
p.add_argument('--output',type=pathlib.Path,required=True)
p.add_argument('--truth',type=pathlib.Path,required=True)
p.add_argument('--checkpoint',type=pathlib.Path,required=True)
a=p.parse_args()
if a.output.exists():p.error('Append-only fixture receipts')
sha=digest(a.checkpoint)
if sha!='8c328b45f59d8dd3dff219253ff6a8d6482be57d0133a29140e2febbf8eb8331':p.error('Installed Atlas checkpoint changed')
t=json.loads(a.truth.read_text());source_hash=digest(a.wav)
if t['source_sha256']!=source_hash or t['sample_rate']!=SR:p.error('Wrong truth')
os.environ['TORCH_FORCE_WEIGHTS_ONLY_LOAD']='1'
np,torch=local_imports()
from beat_this.inference import Audio2Beats
from importlib.metadata import version
pcm=read_wav(a.wav,np)
st=time.perf_counter()
tracker=Audio2Beats(checkpoint_path=str(a.checkpoint),device='cpu',float16=False,dbn=False)
load=time.perf_counter()-st; start=time.perf_counter()
with torch.inference_mode():beats,downbeats=tracker(pcm,SR)
elapsed=time.perf_counter()-start
samples={k:[round(float(x)*SR) for x in v] for k,v in [('beat',beats),('downbeat',downbeats)]}
out=dict(schema='hapa.audio_atlas.rhythm_offline_control/v1',backend='installed-beat-this-final0',package=version('beat-this'),device='cpu',source_sha256=source_hash,checkpoint_sha256=sha,duration_s=len(pcm)/SR,load_s=load,analysis_s=elapsed,samples=samples,scores={k:score(v,t[k]) for k,v in samples.items()},timing_comparison='Offline full waveform; no live lead time.')
with a.output.open('x') as f:json.dump(out,f,indent=2,allow_nan=False)
print(json.dumps(out))
