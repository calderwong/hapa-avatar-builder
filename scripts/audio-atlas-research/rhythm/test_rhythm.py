import os,pathlib,sys,unittest,wave
from beat_this_live_atlas import PeakStream,score,install_cpu_attention
sys.path.insert(0,str(pathlib.Path(os.environ.get('ATLAS_RHYTHM_UPSTREAM') or pathlib.Path(__file__).with_name('upstream')).resolve(strict=True)))
class RhythmTests(unittest.TestCase):
 def test_upstream_sclm_parity(self):
  import numpy as np
  import torch
  from beat_this.model.postprocessor import Postprocessor
  rng=np.random.default_rng(2026); b=rng.normal(size=600);d=rng.normal(size=600)
  b_ref,d_ref=Postprocessor('shifted_causal_local_max').shifted_causal_local_max(
      torch.as_tensor(b),torch.as_tensor(d),shift=3,sclm_lookahead_size=1)
  p=PeakStream(); x={'beat':[],'downbeat':[]}
  for i,(bb,dd) in enumerate(zip(b,d)):
   for k in p.append(i,bb,dd):x[k].append(i+2)
  self.assertEqual(x['beat'],np.rint(b_ref[0]*50).astype(int).tolist())
  self.assertEqual(x['downbeat'],np.rint(d_ref[0]*50).astype(int).tolist())
 def test_mask_matches_reference_and_is_causal(self):
  import torch
  from beat_this.model.roformer import Attend
  install_cpu_attention(torch)
  dg=torch.Generator().manual_seed(27)
  q,k,v=(torch.rand((1,2,9,4),generator=dg) for _ in range(3))
  layer=Attend(causal_transformer=True,sw_attention_window_size=256).eval()
  layer.BLOCK=1
  layer.sw_attention_window_size=3
  out=layer(q,k,v)
  want=[]
  for i in range(9):
   lo=max(0,i-3)
   att=(q[:,:,i:i+1]@k[:,:,lo:i+1].transpose(-2,-1))/2
   want.append(torch.softmax(att,dim=-1)@v[:,:,lo:i+1])
  torch.testing.assert_close(out,torch.cat(want,dim=2),atol=3e-7,rtol=1e-6)
  v[:,:,5:]=70
  torch.testing.assert_close(out[:,:,:5],layer(q,k,v)[:,:,:5],atol=0,rtol=0)
 def test_scores_are_one_to_one_and_boundary_inclusive(self):
  x=score([1000,1002,2000],[1000,3544],70)
  self.assertEqual((x['matches'],x['predictions'],x['references']),(1,3,2))
  self.assertAlmostEqual(x['f1'],.4)
  self.assertEqual(score([441],[0],20)['matches'],1)
 def test_downbeat_is_beat_subset(self):
  p=PeakStream()
  self.assertEqual(p.append(0,0.1,2),[])
  self.assertEqual(p.append(1,2.0,0),[])
  self.assertEqual(p.append(2,0.1,0),['beat','downbeat'])
  self.assertEqual(p.append(3,2,2),[])
  self.assertEqual(p.append(4,0.1,2),[])
if __name__=='__main__':unittest.main()
