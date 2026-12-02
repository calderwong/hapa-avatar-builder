import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('cut', Path(__file__).parents[1]/'scripts/echo-overlap-cut.py')
cut = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cut)


class OverlapTests(unittest.TestCase):
    def source(self):
        return {'duration': 11.91, 'source_audio': 'master.wav', 'source_audio_sha256': 'hash',
                'scenes': [{'song_start_frame': start, 'song_end_frame': end,
                            'keyframe_start_seconds': anchor, 'native_video': str(i), 'native_sha256': str(i)}
                           for i, (start, end, anchor) in enumerate([(0, 98, 0), (98, 196, 4), (196, 286, 8)])]}

    def test_both_transition_inputs_follow_the_master_clock(self):
        plan = cut.plan_cut(self.source(), 'song', 'cut')
        for i, row in enumerate(plan['scenes'][1:], 1):
            for offset in range(row['incomingBlendFrames']):
                song_frame = row['startFrame']+offset
                self.assertEqual(row['sourceStartFrame']+row['clipStartFrame']+offset, song_frame)
                self.assertEqual(plan['scenes'][i-1]['sourceStartFrame']+row['outgoingClipStartFrame']+offset, song_frame)
        self.assertEqual(sum(r['endFrame']-r['startFrame'] for r in plan['scenes']), 286)

    def test_gap_and_out_of_window_fail_closed(self):
        source = self.source()
        source['scenes'][1]['song_start_frame'] += 1
        with self.assertRaises(ValueError): cut.plan_cut(source, 'song', 'cut')
        source = self.source()
        source['scenes'][1]['keyframe_start_seconds'] = 5
        with self.assertRaises(ValueError): cut.plan_cut(source, 'song', 'cut')

    def test_onsets_change_transition_not_song_duration(self):
        source = self.source()
        plan = cut.plan_cut(source, 'song', 'cut', onsets={'events': [{'source_seconds': 98/24, 'strength': 1}]})
        self.assertEqual(plan['scenes'][1]['incomingBlendFrames'], 6)
        self.assertEqual(plan['scenes'][2]['incomingBlendFrames'], 16)
        self.assertEqual(plan['frameCount'], 286)

    def test_internal_disk_refused(self):
        with self.assertRaises(ValueError): cut.check_store(Path.home(), Path.home()/'cut')

    def test_generic_takes_keep_origins_and_reject_missing_coverage(self):
        takes = {'master':'master.wav','masterSha256':'hash','duration':11.91,
                 'clips':[{'songStartSeconds':i*4,'durationSeconds':9,'path':str(i),'sha256':str(i),
                           'generation':{'keyframeId':str(i)}} for i in range(3)]}
        plan=cut.plan_cut(cut.source_edit_from_takes(takes),'song','cut')
        self.assertEqual([r['sourceStartFrame'] for r in plan['scenes']], [0,96,192])
        self.assertEqual(plan['scenes'][2]['generation']['keyframeId'],'2')
        takes['clips'][1]['durationSeconds']=2
        with self.assertRaises(ValueError): cut.source_edit_from_takes(takes)
        takes['fps']=30
        with self.assertRaises(ValueError): cut.source_edit_from_takes(takes)


if __name__ == '__main__': unittest.main()
