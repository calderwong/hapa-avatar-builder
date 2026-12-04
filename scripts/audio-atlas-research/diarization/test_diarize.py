import unittest
from diarize import score,validate,REV,RUNTIME
def segment(s,a,b):return dict(speaker=s,start_ms=a,end_ms=b)
def receipt(rows):
    return dict(model_revision=REV,runtime_revision=RUNTIME,frame_ms=10,duration_ms=100,
      passes=[dict(index=0,inference_seconds=.21,frames=10,segments=rows)])
class Contracts(unittest.TestCase):
    def test_slots_are_permuted_per_file(self):
        h=validate(receipt([segment('speaker-7',0,50),segment('speaker-3',60,100)]))
        a=score(h,dict(duration_ms=100,segments=[segment('A',0,50),segment('B',60,100)]))[0]
        self.assertEqual(a['fixture_unadjusted_error_rate'],0)
        self.assertEqual(a['fixture_matched_ms'],90)
    def test_reject_invalid_identity_or_duration(self):
        with self.assertRaises(ValueError):validate(receipt([segment('named human',0,50)]))
        with self.assertRaises(ValueError):validate(receipt([segment('speaker-3',0,101)]))
    def test_silence_is_not_accuracy_claim(self):
        h=validate(receipt([]))
        a=score(h,dict(duration_ms=100,segments=[]))[0]
        self.assertIsNone(a['fixture_unadjusted_error_rate'])
        self.assertEqual(a['fixture_false_alarm_ms'],0)
    def test_disagreement_with_expected_boundaries_gets_reported(self):
        h=validate(receipt([segment('speaker-7',0,100)]))
        a=score(h,dict(duration_ms=100,segments=[segment('A',0,90)]))[0]
        self.assertEqual(a['fixture_false_alarm_ms'],10)
        self.assertEqual(a['fixture_miss_ms'],0)
if __name__=="__main__": unittest.main()
