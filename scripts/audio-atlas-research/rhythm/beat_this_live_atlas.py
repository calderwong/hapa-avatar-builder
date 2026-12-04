#!/usr/bin/env python3
"""Owner-local Beat This! Live Zero experiment. Explicit bounded PCM replay, no downloads."""
import argparse, hashlib, inspect, json, math, pathlib, resource, socket, statistics, sys, time, wave
ROOT=pathlib.Path(__file__).resolve().parent
REV='353065f154b50442b1bddfa5c020a40f0e64c564'
SHA='f95ddc8ce271dee67b1e14a883326017dbee95ef270ffb944a2af02733ab2ccd'
SOURCE_TREE_SHA='fe78204f26baab9f56bf2d13b764d644f4aabda18934a82e8ca7c0a1eea3610e'
SR=22050
HOP=441
FFT=1024
def denied(*a,**k): raise RuntimeError('Rhythm worker network disabled')
def digest(p):
 with p.open('rb') as f:
  h=hashlib.sha256()
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def local_imports():
 socket.socket.connect=denied
 socket.socket.connect_ex=denied
 import numpy as np
 import torch
 torch.set_num_threads(1);torch.set_num_interop_threads(1)
 return np,torch
def read_wav(p,np):
 with wave.open(str(p),'rb') as w:
  if not (w.getframerate()==SR and w.getsampwidth()==2 and w.getnchannels() in (1,2)
          and 2*SR<=w.getnframes()<=60*SR):
   raise ValueError('Use 2–60 sec of uncompressed PCM16 mono or stereo at 22,050 Hz')
  n=w.getnframes(); c=w.getnchannels()
  out=np.frombuffer(w.readframes(n),dtype='<i2').reshape(-1,c)
  if len(out)!=n:raise ValueError('Truncated WAV')
  return out.astype(np.float32).mean(axis=1)/32768.0
def install_cpu_attention(torch):
 from beat_this.model.roformer import Attend
 original=Attend.forward
 def forward(self,q,k,v,use_kv_cache=False):
  w=self.sw_attention_window_size
  if not w or use_kv_cache:return original(self,q,k,v,use_kv_cache=use_kv_cache)
  if self.training or not self.causal_transformer or w%self.BLOCK:raise RuntimeError('Unexpected attention mode')
  # Same inclusive sliding-window mask as pinned upstream _get_block_mask:
  # q-window <= k <= q. Original FlexAttention explicitly supplies no scale.
  qi=torch.arange(q.shape[-2],device=q.device)[:,None]
  ki=torch.arange(k.shape[-2],device=k.device)[None,:]
  keep=(ki<=qi)&(ki>=qi-w)
  return torch.nn.functional.scaled_dot_product_attention(q,k,v,attn_mask=keep)
 Attend.forward=forward
def load(torch,upstream,ckpt):
 if digest(ckpt)!=SHA:raise ValueError('Checkpoint SHA-256 does not match the reviewed official artifact')
 if upstream.name != 'beat_this_live-'+REV:raise ValueError('Supply the reviewed exact upstream checkout')
 all_source=tuple((upstream/'beat_this').rglob('*.py'))
 if len(all_source)!=15 or any(f.is_symlink() or not f.is_file() or f.stat().st_size>1024*1024 for f in all_source):
  raise ValueError('Unexpected upstream source files')
 pins={f.relative_to(upstream).as_posix():digest(f) for f in all_source}
 if hashlib.sha256(json.dumps(pins,sort_keys=True,separators=(',',':')).encode()).hexdigest()!=SOURCE_TREE_SHA:
  raise ValueError('Upstream source bytes changed')
 if 'beat_this' in sys.modules:raise RuntimeError('Use an isolated worker, not the offline analyzer process')
 sys.path.insert(0,str(upstream))
 from beat_this.model.beat_tracker import BeatThis
 from beat_this.preprocessing import LogMelSpect
 install_cpu_attention(torch)
 if set(torch.serialization.get_unsafe_globals_in_checkpoint(str(ckpt)))!={'pathlib.PosixPath'}:
  raise ValueError('Unexpected checkpoint globals')
 # This checkpoint stores a training path in its metadata. Path construction alone
 # is allowlisted. The model never uses that path, and unsafe unpickling is not used.
 with torch.serialization.safe_globals([pathlib.PosixPath]):
  raw=torch.load(ckpt,map_location='cpu',weights_only=True)
 hp=raw['hyper_parameters']
 if not (hp['causal_transformer'] is True and hp['causal_convolution'] is True
         and hp['sw_attention_window_size']==256 and hp['label_shift']==-3):
  raise ValueError('Unexpected causal architecture or label shift')
 model=BeatThis(**{k:v for k,v in hp.items() if k in inspect.signature(BeatThis).parameters})
 model.load_state_dict({k.removeprefix('model.'):v for k,v in raw['state_dict'].items()})
 return model.eval(),LogMelSpect()
class PeakStream:
 # Online equivalent of the upstream SCLM (threshold 1, lookahead 1, shift 3,
 # beat cooldown 5 frames, downbeat cooldown 10 and anywhere within peak window).
 def __init__(self):
  from collections import deque
  self.window=deque(maxlen=3); self.last_b=self.last_d=-10**9
 def append(self,i,b,d):
  self.window.append((b,d))
  if len(self.window)!=3:return []
  left,center,right=self.window
  if center[0]<max(1,left[0],right[0]) or i-self.last_b<5:return []
  self.last_b=i
  ans=['beat']
  if max(x[1] for x in self.window)>=1 and i-self.last_d>=10:
   self.last_d=i;ans.append('downbeat')
  return ans
def predict(torch,model,spect,pcm,chunk_ms,cut=None):
 x=torch.from_numpy(pcm)
 n=min(len(x),cut) if cut is not None else len(x)
 hop_chunk=int(round(SR*chunk_ms/1000))
 timings=[]; events=[]; clock=0.0; prev_frame=0; logits=[]; marks=[]
 peak=PeakStream()
 for end in range(hop_chunk,n+hop_chunk,hop_chunk):
  end=min(end,n)
  # Centered STFT mels are admitted only after the last real PCM sample in
  # that STFT window has arrived. There is no access to the unarrived suffix.
  if end<=FFT//2:continue
  count=min((end-FFT//2)//HOP+1, (n-1)//HOP+1)
  if count<=prev_frame:continue
  st=time.perf_counter()
  with torch.inference_mode():
   frames=spect(x[:end])[:count]
   # Full-prefix recomputation is an intentionally simple causal reference,
   # not the author's efficient convolution/KV streaming engine.
   z=model(frames.unsqueeze(0))
   out=torch.stack((z['beat'][0,prev_frame:count],z['downbeat'][0,prev_frame:count]),dim=1).float().cpu().tolist()
  for j,(b,d) in enumerate(out):
   i=prev_frame+j; logits.append((b,d))
   for kind in peak.append(i,b,d):
    sample=(i+2)*HOP
    if sample<n: marks.append((kind,sample,i,end))
  dt=time.perf_counter()-st
  clock=max(clock,end/SR)+dt
  timings.append(dt*1000)
  for kind,sample,i,end in marks:
   events.append(dict(kind=kind,sample=sample,seconds=sample/SR,decision_frame=i,observed_through_sample=end,
                      estimated_emission_s=clock,estimated_lead_ms=(sample/SR-clock)*1000))
  marks.clear();prev_frame=count
 return events, timings, logits
def stats(v):
 if not v:return {}
 v=sorted(v); return {'min':v[0],'median':statistics.median(v),'p95':v[math.ceil(len(v)*.95)-1],'max':v[-1]}
def score(events,truth,tolerance_ms=70):
 a=sorted(int(x) for x in events);b=sorted(int(x) for x in truth);i=j=0;errors=[]
 tol=tolerance_ms*SR/1000
 while i<len(a) and j<len(b):
  delta=a[i]-b[j]
  if abs(delta)<=tol:errors.append(abs(delta)*1000/SR);i+=1;j+=1
  elif delta<0:i+=1
  else:j+=1
 n=len(errors)
 return dict(predictions=len(a),references=len(b),matches=n,tolerance_ms=tolerance_ms,
             f1=2*n/(len(a)+len(b)) if (a or b) else None,absolute_error_ms=stats(errors))
def main():
 a=argparse.ArgumentParser(description=__doc__)
 a.add_argument('--wav',type=pathlib.Path,required=True)
 a.add_argument('--output',type=pathlib.Path,required=True)
 a.add_argument('--truth',type=pathlib.Path)
 a.add_argument('--upstream',type=pathlib.Path,default=ROOT/'upstream')
 a.add_argument('--checkpoint',type=pathlib.Path,default=ROOT/'beat_this_live_zero.ckpt')
 a.add_argument('--chunk-ms',type=int,choices=(40,80,100),default=80)
 a.add_argument('--prove-prefix',action='store_true')
 args=a.parse_args()
 if args.output.exists():a.error('Output already exists; retain earlier experiment receipts')
 np,torch=local_imports()
 start=time.perf_counter();model,spect=load(torch,args.upstream.resolve(strict=True),args.checkpoint)
 load_s=time.perf_counter()-start
 pcm=read_wav(args.wav,np); st=time.perf_counter()
 events,lat,frames=predict(torch,model,spect,pcm,args.chunk_ms)
 elapsed=time.perf_counter()-st
 proof=None
 if args.prove_prefix:
  block=round(SR*args.chunk_ms/1000)
  cut=(len(pcm)//2//block)*block
  prefix_events,_,prefix_logits=predict(torch,model,spect,pcm[:cut],args.chunk_ms)
  # Future predictions extending past the cut aren't scored within the prefix.
  same=[(e['kind'],e['sample'],e['observed_through_sample']) for e in events
        if e['sample']<cut and e['observed_through_sample']<=cut]
  wanted=[(e['kind'],e['sample'],e['observed_through_sample']) for e in prefix_events]
  delta=float(np.max(np.abs(np.asarray(frames[:len(prefix_logits)])-np.asarray(prefix_logits))))
  proof=dict(prefix_samples=cut,comparison_frames=len(prefix_logits),max_abs_logit_delta=delta,event_equal=same==wanted)
  if delta>1e-6 or same!=wanted:raise RuntimeError('Prefix causality readback failed')
 out=dict(schema='hapa.audio_atlas.rhythm_live_experiment/v1',backend='beat-this-live-zero',
          source_sha256=digest(args.wav),duration_s=len(pcm)/SR,sample_rate=SR,
          runtime=dict(torch=torch.__version__,device='cpu',threads=1,attention='eager masked SDPA; upstream inclusive causal sliding mask',
                       downstream_licensing='MIT upstream code and published weights'),
          provenance=dict(upstream_rev=REV,upstream_tree_sha256=SOURCE_TREE_SHA,checkpoint_sha256=SHA),
          mode='causal_waveform_prefix_replay_cpu',chunk_ms=args.chunk_ms,
          frontend_future_audio_ms=1000*FFT/2/SR,
          label_shift_frames=3,postprocess_lookahead_frames=1,
          prediction_offset_from_decision_frame_ms=40,
          frontier_only_pcm=True,tail_frames_requiring_future_context='not flushed',
          frame_count=len(frames),load_s=load_s,replay_wall_s=elapsed,
          process_peak_rss_bytes=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
          process_seconds_per_audio_second=elapsed/(len(pcm)/SR),chunk_compute_ms=stats(lat),
          estimated_lead_ms=stats([e['estimated_lead_ms'] for e in events if e['kind']=='beat']),
          event_count=len(events),prefix_equivalence=proof,events=events,
          timing_boundary='Unpaced file replay; simulated sample-arrival and observed compute only; no microphone, callback scheduling or device latency.')
 if args.truth:
  t=json.loads(args.truth.read_text())
  if t['sample_rate']!=SR or t['source_sha256']!=out['source_sha256']:raise ValueError('Mismatched reference')
  out['scores']={kind:score([e['sample'] for e in events if e['kind']==kind],t[kind]) for kind in ('beat','downbeat')}
 with args.output.open('x') as f:json.dump(out,f,indent=2,allow_nan=False);f.write('\n')
 print(json.dumps({k:v for k,v in out.items() if k!='events'},allow_nan=False))
if __name__=='__main__':main()
