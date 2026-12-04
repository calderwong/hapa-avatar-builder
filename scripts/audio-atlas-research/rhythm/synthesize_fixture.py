#!/usr/bin/env python3
"""Generate original synthetic annotated audio (not a music corpus)."""
from pathlib import Path
import hashlib, json, sys, wave
import numpy as np
SR=22050
out=Path(sys.argv[1]);out.mkdir(exist_ok=True)
for name,tempos in [('steady-120',[120]*24),('tempo-step-96-144',[96]*12+[144]*12)]:
 ts=[.45]
 for bpm in tempos[:-1]:ts.append(ts[-1]+60/bpm)
 wave_data=np.zeros(round((ts[-1]+.7)*SR));rng=np.random.default_rng(17893)
 beats=[];downs=[]
 def paste(start,data):
  k=round(start*SR);n=min(len(data),len(wave_data)-k);wave_data[k:k+n]+=data[:n]
 for i,(t,bpm) in enumerate(zip(ts,tempos)):
  beats.append(round(t*SR))
  if i%4==0:downs.append(beats[-1])
  n=np.arange(round(.21*SR))/SR
  if i%4 in (0,2):
   hz=51 if i%4==0 else 65
   sig=(.46 if i%4==0 else .33)*np.sin(2*np.pi*(hz*n-32*n*n))*np.exp(-22*n)
  else:
   sig=.30*(rng.normal(0,1,len(n))*.38+.32*np.sin(2*np.pi*175*n))*np.exp(-24*n)
  paste(t, sig)
  pitch=[110,130.8128,164.81,98][i//4%4]*.5
  n=np.arange(round(.4*SR))/SR
  paste(t,.11*(np.sin(2*np.pi*pitch*n)+.3*np.sin(4*np.pi*pitch*n))*np.exp(-7*n))
  n=np.arange(round(.055*SR))/SR
  noise=rng.uniform(-1,1,len(n)); hi=np.diff(noise,prepend=0)
  paste(t,.055*hi*np.exp(-55*n))
  paste(t+30/bpm,.055*np.roll(hi,111)*np.exp(-48*n))
 path=out/(name+'.wav')
 if path.exists():raise ValueError('Fixture already exists')
 with wave.open(str(path),'wb') as w:
  w.setparams((1,2,SR,0,'NONE','not compressed'))
  w.writeframes((wave_data.clip(-.95,.95)*32767).astype('<i2').tobytes())
 (out/(name+'.truth.json')).write_text(json.dumps(dict(source_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),sample_rate=SR,beat=beats,downbeat=downs,provenance='programmed drum exercise; not human annotations',tempos_bpm=tempos),indent=2)+'\n')
