import array,json,pathlib,subprocess,wave
root=pathlib.Path.cwd(); out=root/'fixture';out.mkdir(exist_ok=True)
rate=16000
speakers=[]
combined=bytearray()
def zeros(seconds):
 return b'\0\0'*int(rate*seconds)
combined.extend(zeros(0.7))
for i,(name,text) in enumerate((
 ('Samantha','The river station opened at ten in the morning. I set the blue notebook next to the folding chart.'),
 ('Fred','I took the eastern trail around the harbor. There were three empty benches above the path.'),
 ('Samantha','Before we returned, I wrote down the tide and the wind. The lantern was already lit.'),
 ('Fred','I folded the map in half and put it away. Then we listened for the bell from the old tower.'),
)):
 src=out/f'turn{i}.aiff'
 subprocess.run(['/usr/bin/say','-v',name,'-r','165','-o',str(src),text],check=True,capture_output=True)
 raw=subprocess.check_output(['/opt/homebrew/bin/ffmpeg','-hide_banner','-loglevel','error','-nostdin','-i',str(src),'-ac','1','-ar',str(rate),'-f','s16le','-'])
 a=array.array('h');a.frombytes(raw)
 # Find outer active sample via 10ms local energy. Boundaries are of pasted utterance blocks, not real speech annotation.
 loud=[j for j in range(0,len(a)-160,160) if sum(z*z for z in a[j:j+160])/160>200**2]
 assert len(loud)>50
 a0,b=loud[0]*2,(loud[-1]+160)*2
 start=len(combined)//32
 combined.extend(raw[a0:b]);end=len(combined)//32
 combined.extend(zeros(1.0));speakers.append(dict(speaker='A' if i%2==0 else 'B',start_ms=start,end_ms=end))
with wave.open(str(out/'synthetic-two-speaker.wav'),'wb') as f:
 f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(combined)
with wave.open(str(out/'synthetic-silence.wav'),'wb') as f:
 f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(zeros(8))
(out/'reference.json').write_text(json.dumps(dict(task="Alternating non-overlapping synthetic voices; without human ground truth label timing.",sample_rate=rate,duration_ms=len(combined)//32,segments=speakers),indent=2)+'\n')
