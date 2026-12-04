"""Create a synthetic monosyllable fixture in a new operator-selected directory."""
import argparse, hashlib, json, shutil, subprocess, wave
from pathlib import Path
import numpy as np

def j(path,value):
    path.write_text(json.dumps(value,indent=2)+"\n",encoding="utf-8")

def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle,"sha256").hexdigest()

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument("--out-dir",type=Path,required=True)
args=ap.parse_args()
z=args.out_dir
if shutil.which("ffmpeg") is None:raise SystemExit("ffmpeg must already be installed")
z.mkdir(mode=0o700)
# Explicitly synthetic speech with independently composed sample-clock fixture labels.
# These are acoustic boundaries of isolated synthesized monosyllables, not human annotations of songs.
text=["light","moon","rain","bright","day","blue","gold","wind","home"]
y=[np.zeros(6400,dtype=np.int16)]
refs={}
total=6400
words=[]
for i,word in enumerate(text):
 id=f"s{i+1:02}"
 af,wv=z/f"{id}.aiff",z/f"{id}.wav"
 subprocess.run(["/usr/bin/say","-v","Samantha","-r","135","-o",str(af),word],check=True)
 subprocess.run(["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-y","-i",str(af),"-ac","1","-ar","16000","-c:a","pcm_s16le",str(wv)],check=True)
 with wave.open(str(wv)) as a:
  x=np.frombuffer(a.readframes(a.getnframes()),dtype="<i2")
 hits=np.flatnonzero(np.abs(x.astype(np.int32))>max(128,.012*np.abs(x.astype(np.int32)).max()))
 assert hits.size
 x=x[hits[0]:hits[-1]+1]
 refs[id]=total*1000/16000
 words.append({"id":f"w{i+1:02}","text":word,"syllables":[{"id":id,"text":word,"ctc":word}]})
 silence=np.zeros(4500+i%3*960,dtype=np.int16)
 y.extend((x,silence))
 total+=len(x)+len(silence)
wav=z/"synthetic-nexus.wav"; lyric=z/"lyrics.json"
with wave.open(str(wav),"wb") as a:
 a.setparams((1,2,16000,0,"NONE","not compressed"));a.writeframes(np.concatenate(y).astype("<i2").tobytes())
j(lyric,{"words":words})
j(z/"reference.json",{"reference_kind":"synthetic_macOS_Samantha_isolated_monosyllable_acoustic_onset_threshold_not_sung_gold","source_audio_hash":digest(wav),"lyrics_sha256":digest(lyric),"onsets_ms":refs})
print("synthesized",total/16000,"seconds and",len(refs),"sample-clock onsets")
