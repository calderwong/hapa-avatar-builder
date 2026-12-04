import copy
import hashlib
import json
import os
from pathlib import Path
import unittest

import runner

ROOT = Path(os.environ.get('ATLAS_UTMOST_EVIDENCE') or Path(__file__).resolve().parent)
P = {"Angry": .1,"Happy": .2,"Neutral": .8,"Sad": .09,"Surprise": .04}
VALID = dict(qmos=3.1,emos=4.4,valence=3.0,arousal=2.0,dominance=3.5,
             emotion="Neutral",emotion_source="predicted",category=P)

class Expression(unittest.TestCase):
    def test_independent_probability_and_null_requested_target(self):
        x = runner.normalize(VALID,None)
        self.assertAlmostEqual(sum(x["perceived_category_probabilities"].values()),1.23)
        self.assertEqual(x["perceived_leading_category"],"Neutral")
        self.assertIsNone(x["similarity_to_requested_expression_mos_1_to_5"])
        self.assertIn("not the speaker",x["interpretation"])

    def test_requested_expression_distinct_from_perception(self):
        x=runner.normalize(dict(VALID,emotion="Happy",emotion_source="given"),"Happy")
        self.assertEqual(x["perceived_leading_category"],"Neutral")
        self.assertEqual(x["requested_expression"],"Happy")
        self.assertEqual(x["similarity_to_requested_expression_mos_1_to_5"],4.4)
        self.assertEqual(x["expression_conditioning"]["source"],"requested_by_operator")

    def test_fail_closed_for_invalid_model_outputs(self):
        for cases in (dict(VALID, qmos=float("nan")),dict(VALID, category={}),dict(VALID,valence=True),
                      dict(VALID,emotion="Happy"),dict(VALID,emotion_source="given")):
            with self.assertRaises(ValueError):
                runner.normalize(cases,None)

    def test_actual_local_source_sample_identity(self):
        p=ROOT/"fixtures"/"ordinary.wav"
        pcm,sr,ch,n,h=runner.source_read(p)
        self.assertEqual((sr,ch,len(pcm)),(16000,1,2*n))
        self.assertEqual(h,hashlib.sha256(p.read_bytes()).hexdigest())

    def test_reject_non_audio(self):
        with self.assertRaises(Exception):
            runner.source_read(ROOT/"runner.py")

    def test_real_receipts(self):
        a=json.loads((ROOT/"receipts"/"actual-predicted.json").read_bytes())
        b=json.loads((ROOT/"receipts"/"actual-target-neutral.json").read_bytes())
        self.assertEqual(a["weights_sha256"],runner.WEIGHT_SHA)
        self.assertEqual(a["compute_dtype"],"torch.float32")
        self.assertEqual((len(a["records"]),len(b["records"])),(4,2))
        self.assertTrue(all(v["real_time_factor"] > 0 for x in (a,b) for v in x["records"]))
        self.assertTrue(all(v["output"]["similarity_to_requested_expression_mos_1_to_5"] is None for v in a["records"]))
        self.assertTrue(all(1 <= v["output"]["similarity_to_requested_expression_mos_1_to_5"] <= 5 for v in b["records"]))
        for x in (a,b):
            self.assertFalse(x["authoritative_atlas_write"])
            self.assertEqual(x["scope"],"isolated_non_commercial_research")
            grouped={}
            for r in x["records"]:
                if r["clip_index"] in grouped:
                    self.assertEqual(r["output"],grouped[r["clip_index"]])
                grouped[r["clip_index"]]=r["output"]

if __name__=="__main__":
    unittest.main()
