import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import numpy as np

P=Path(__file__).with_name("atlas-aligner.py")
S=importlib.util.spec_from_file_location("a",P)
A=importlib.util.module_from_spec(S)
S.loader.exec_module(A)

class Unit(unittest.TestCase):
 def test_ctc_repeat_requires_blank(self):
  a=np.full((6,3),-50.,dtype=float)
  for i,id in enumerate([0,1,0,1,2,0]):a[i,id]=0
  self.assertEqual(A.viterbi(a,[1,1,2],0),[(1,2),(3,4),(4,5)])

 def test_ctc_impossible(self):
  with self.assertRaises(ValueError):A.viterbi(np.zeros((2,3)),[1,1],0)

 def test_boundary_order_unique(self):
  s=[(5,10),(10,15),(17,20)]
  q=np.zeros(30)
  q[[8,11,18]]=[.9,.8,.7]
  b=A.boundaries(s,q)
  self.assertEqual(b,[(8,10,True),(11,15,True),(18,20,True)])
  self.assertTrue(all(b[i][1]<=b[i+1][0] for i in (0,1)))

 def test_nan_probabilities_fail(self):
  with self.assertRaises(ValueError):A.boundaries([(1,3)],np.array([0.,float("nan"),0.]))

 def test_adjacent_windows_exact_index_coverage(self):
  data=np.arange((16000*65)+237)
  expected=list(range(0,1+(len(data)-400)//320))
  actual=[]
  for x,s in A.windows(data):
   grid=np.arange(1+(len(x)-400)//320)+x[0]//320
   actual.extend(grid[s].tolist())
  self.assertEqual(actual,expected)

 def test_duplicate_syllable_identity_refused(self):
  t={"words":[{"id":"w","text":"echo","syllables":[{"id":"s","text":"e","ctc":"e"},{"id":"s","text":"cho","ctc":"cho"}]}]}
  with self.assertRaises(ValueError):A.wordplan(t)

 def test_missing_is_not_a_pass_and_hash_is_required(self):
  with tempfile.TemporaryDirectory() as name:
   from types import SimpleNamespace
   d=Path(name)
   p=d/"prediction"
   r=d/"reference"
   o=d/"score"
   provenance={"source_audio_hash":"audio","lyrics_sha256":"lyrics"}
   r.write_text(json.dumps(dict(reference_kind="fixture", onsets_ms={"one":0,"two":100},**provenance)))
   p.write_text(json.dumps(dict(backend="mock",provenance=provenance,rows=[dict(id="one",start_ms=10)])))
   A.score(SimpleNamespace(reference=r,predictions=[p],out=o))
   m=json.loads(o.read_text())["arms"][0]
   self.assertEqual(m["strict_gross_rate"],.5)
   self.assertFalse(m["comparison_complete"])
   provenance["lyrics_sha256"]="different"
   p.write_text(json.dumps(dict(backend="mock",provenance=provenance,rows=[])))
   with self.assertRaises(ValueError):A.score(SimpleNamespace(reference=r,predictions=[p],out=d/"other"))

if __name__=="__main__":unittest.main()
