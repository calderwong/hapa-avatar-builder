#!/usr/bin/env python3
"""Produce a deterministic, freely reusable stereo PCM mixture; no third-party material."""
import argparse
import numpy as np
from pathlib import Path
import wave
p=argparse.ArgumentParser()
p.add_argument("dest",type=Path)
p.add_argument("--seconds",type=int,default=24,choices=(12,24,60,120))
p.add_argument("--sample-rate",type=int,default=44100,choices=(44100,48000))
a=p.parse_args()
rng=np.random.default_rng(1204)
sr=a.sample_rate
t=np.arange(sr*a.seconds,dtype=np.float32)/sr
def env(period,attack,decay):
    x=t%period
    return np.minimum(x/attack,1.0)*np.exp(-x/decay)
clock=t%.5
kick=0.24*np.sin(2*np.pi*(50*clock+2*(-np.expm1(-clock*18))))*np.exp(-42*clock)
snare_phase=(t+.5)%1.0
noise=0.022*rng.standard_normal(len(t)).astype(np.float32)*np.exp(-34*snare_phase)
bass=(0.12*np.sin(2*np.pi*82.41*t)+0.034*np.sin(2*np.pi*164.82*t))*env(.75,.023,.31)
keys=(0.07*np.sin(2*np.pi*246.94*t)+0.045*np.sin(2*np.pi*329.63*t))*(0.45+0.3*np.sin(2*np.pi*0.65*t))
voice_phase=2*np.pi*166*t+0.86*np.sin(2*np.pi*5.3*t)
voice=(.072*np.sin(voice_phase)+.043*np.sin(voice_phase*2)+.015*np.sin(voice_phase*4))*env(1.28,.06,.34)
x=np.column_stack((kick+noise+bass+keys+voice,kick+noise*0.8+bass+keys*0.48+voice*0.91))
assert abs(x).max()<1
with a.dest.open("xb") as raw:
 with wave.open(raw,"wb") as out:
    out.setnchannels(2);out.setsampwidth(2);out.setframerate(sr)
    out.writeframes(np.round(x*32767).astype("<i2").tobytes())
