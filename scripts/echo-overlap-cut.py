#!/usr/bin/env python3
"""Source-clock-preserving overlap editor. No inference, service launch or paid API."""
import argparse
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import signal
import subprocess
import time

VERSION = 'hapa.echo.overlap-cut.v1'


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda: f.read(4 * 1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def read(path):
    return json.loads(Path(path).read_text())


def save(path, value):
    path = Path(path)
    data = (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()
    if len(data) > 16 * 1024 * 1024:
        raise ValueError('Metadata exceeds 16 MiB limit')
    tmp = path.with_suffix(path.suffix + '.tmp')
    with tmp.open('wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)


def run(argv, timeout=300):
    """One owned child, no shell/forks/GUI/retry. Bound cleanup on any exit."""
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR', 'LANG') if k in os.environ}
    env['HAPA_OVERLAP_MEDIA_CHILD'] = '1'
    child = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             env=env, start_new_session=True)
    try:
        out, err = child.communicate(timeout=timeout)
        if child.returncode:
            raise RuntimeError(err.decode(errors='replace')[-4000:])
        return out
    finally:
        if child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait(timeout=3)


def probe(path):
    return json.loads(run([shutil.which('ffprobe'), '-v', 'error', '-show_streams',
                           '-show_format', '-of', 'json', str(path)], 60))


def check_store(root, output, expected_device=None):
    root = Path(root).resolve(strict=True)
    output = Path(output).resolve()
    if not output.is_relative_to(root) or root.stat().st_dev == Path.home().stat().st_dev:
        raise ValueError('Registered external store required; no SSD fallback')
    if expected_device is not None and root.stat().st_dev != expected_device:
        raise ValueError('External device changed')
    return root.stat().st_dev


def plan_cut(source, song_id, title, fps=24, onsets=None):
    """Input scenes carry song_start/end_frame and original keyframe source time."""
    scenes = source['scenes']
    duration = float(source['duration'])
    frames = math.ceil(duration * fps)
    events = (onsets or {}).get('events', [])
    strengths = sorted(e['strength'] for e in events)
    strong = strengths[int(.7 * (len(strengths)-1))] if strengths else math.inf
    rows = []
    for i, scene in enumerate(scenes):
        start, end = int(scene['song_start_frame']), int(scene['song_end_frame'])
        anchor = round(float(scene['keyframe_start_seconds']) * fps)
        if start != (rows[-1]['endFrame'] if rows else 0) or end <= start:
            raise ValueError('Scenes must cover the master continuously, in order')
        local = start - anchor
        if local < 0 or end-anchor > 9*fps:
            raise ValueError('Scene lies outside its nine-second source window')
        nearby = [e for e in events if abs(e['source_seconds']-start/fps) <= .35]
        strength = max((e['strength'] for e in nearby), default=0)
        fade = 0 if i == 0 else (6 if strength >= strong else 10 if nearby else 16)
        fade = min(fade, (end-start)//3)
        if fade < 2: fade = 0
        prior = scenes[i-1] if i else None
        prior_local = start-round(prior['keyframe_start_seconds']*fps) if prior else None
        if prior and prior_local+fade > 9*fps:
            raise ValueError('Transition exceeds outgoing source handle')
        rows.append({'index': i, 'startFrame': start, 'endFrame': end,
                     'sourceStartFrame': anchor, 'clipStartFrame': local,
                     'source': scene['native_video'], 'sourceSha256': scene['native_sha256'],
                     'jobId': scene.get('job_id'), 'incomingBlendFrames': fade,
                     'outgoingSource': prior['native_video'] if prior else None,
                     'outgoingClipStartFrame': prior_local,
                     'transitionReason': 'strong measured drum attack' if strength >= strong else
                                         'near measured drum attack' if nearby else 'quiet/unknown onset: gentle dissolve',
                     'onsetStrength': strength, 'rate': 1.0, 'generation': scene.get('generation', {})})
    if not rows or rows[-1]['endFrame'] != frames:
        raise ValueError('Coverage must end at ceil(master duration × fps)')
    return {'schemaVersion': VERSION, 'songId': song_id, 'title': title, 'fps': fps,
            'duration': duration, 'frameCount': frames, 'master': source['source_audio'],
            'masterSha256': source['source_audio_sha256'], 'scenes': rows,
            'audioPolicy': 'Uninterrupted original master at 1x; generated audio discarded',
            'onsetQualification': (onsets or {}).get('method', 'none; retain supplied boundaries'),
            'reviewStatus': 'human-review-pending'}


def source_edit_from_takes(takes, onsets=None):
    """Adapt any completed source-timed song run; never shift clips to fill gaps."""
    fps = int(takes.get('fps', 24))
    if fps != 24: raise ValueError('This qualified recipe requires 24 fps takes; do not reinterpret frame indices')
    clips = sorted(takes['clips'], key=lambda c: c['songStartSeconds'])
    duration = float(takes['duration'])
    if not clips or clips[0]['songStartSeconds'] != 0:
        raise ValueError('First take must cover song time zero')
    starts = [float(c['songStartSeconds']) for c in clips]
    if len(set(starts)) != len(starts): raise ValueError('Select exactly one take per source window')
    bounds = [0]
    for start in starts[1:]:
        candidates = [e for e in (onsets or {}).get('events', []) if start <= e['source_seconds'] <= start+.3]
        bounds.append(round((max(candidates,key=lambda e:e['strength'])['source_seconds'] if candidates else start)*fps))
    bounds.append(math.ceil(duration*fps))
    scenes = []
    for i, c in enumerate(clips):
        if bounds[i+1]/fps > starts[i]+float(c['durationSeconds'])+1e-6:
            raise ValueError('Missing source coverage; generate/recover the actual missing window')
        scenes.append({'song_start_frame':bounds[i], 'song_end_frame':bounds[i+1],
                       'keyframe_start_seconds':starts[i], 'native_video':c['path'],
                       'native_sha256':c['sha256'], 'job_id':c.get('jobId'),
                       'generation':c.get('generation', {})})
    return {'duration':duration, 'source_audio':takes['master'], 'source_audio_sha256':takes['masterSha256'], 'scenes':scenes}


def filters(row, fps, last):
    n = row['endFrame']-row['startFrame']
    start = row['clipStartFrame']
    base = f"trim=start_frame={start}:end_frame={start+n},setpts=PTS-STARTPTS,fps={fps},setsar=1,format=yuv420p"
    fade = row['incomingBlendFrames']
    if fade:
        old = row['outgoingClipStartFrame']
        # Both inputs describe the SAME song interval. Crossfade changes pixels, never time.
        chain = (f'[0:v]{base},split=2[head][tail];'
                 f'[head]trim=end_frame={fade},setpts=PTS-STARTPTS[h];'
                 f'[tail]trim=start_frame={fade},setpts=PTS-STARTPTS[t];'
                 f'[1:v]trim=start_frame={old}:end_frame={old+fade},setpts=PTS-STARTPTS,'
                 f'fps={fps},setsar=1,format=yuv420p[o];'
                 f"[o][h]blend=all_expr='A*(1-min(1,max(0,(N-1)/{fade-1})))+B*min(1,max(0,(N-1)/{fade-1}))':shortest=1[b];"
                 '[b][t]concat=n=2:v=1:a=0[j]')
    else:
        chain = f'[0:v]{base}[j]'
    finishing = []
    if row['index'] == 0:
        finishing.append('fade=t=in:start_frame=0:nb_frames=12')
    if last:
        finishing.append(f'fade=t=out:start_frame={max(0,n-18)}:nb_frames=18')
    return chain + ';[j]' + (','.join(finishing) if finishing else 'null') + '[v]'


def check_video(path, frames, fps):
    info = probe(path)
    v = next(s for s in info['streams'] if s['codec_type'] == 'video')
    if int(v['nb_frames']) != frames or v['r_frame_rate'] != f'{fps}/1':
        raise ValueError('Rendered frame count/rate differs from edit')
    return info


def render(manifest_path, limit=None):
    manifest_path = Path(manifest_path).resolve()
    folder = manifest_path.parent
    plan = read(manifest_path)
    check_store(plan['storeRoot'], folder, plan['device'])
    cap = plan['budgetBytes']
    def capacity(reserve=0):
        check_store(plan['storeRoot'], folder, plan['device'])
        total = sum(p.stat().st_size for p in folder.rglob('*') if p.is_file())
        if total+reserve > cap or shutil.disk_usage(folder).free < reserve+512*1024*1024:
            raise ValueError('Cut budget or external free-space reserve exhausted')
        if (folder/'STOP').exists():
            raise RuntimeError('Paused by STOP; completed work retained')
    with (folder/'render.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if digest(plan['master']) != plan['masterSha256']:
            raise ValueError('Master changed')
        dimensions = set()
        for row in plan['scenes']:
            if digest(row['source']) != row['sourceSha256']:
                raise ValueError('Native take changed')
            video = next(s for s in probe(row['source'])['streams'] if s['codec_type'] == 'video')
            if video['r_frame_rate'] != f'{plan["fps"]}/1':
                raise ValueError('Take frame rate differs; source frame indices cannot be reinterpreted')
            dimensions.add((video['width'], video['height']))
            needed = row['clipStartFrame']+row['endFrame']-row['startFrame']
            if int(video.get('nb_frames', 0)) < needed:
                raise ValueError('Take is shorter than its source window')
        if len(dimensions) != 1: raise ValueError('Takes must share dimensions for same-clock blending')
        state_path = folder/'render-state.json'
        state = read(state_path) if state_path.exists() else {'manifestSha256': digest(manifest_path), 'blocks': {}}
        if state['manifestSha256'] != digest(manifest_path):
            raise ValueError('Recipe changed; create a new cut directory')
        ffmpeg = shutil.which('ffmpeg')
        fps = plan['fps']
        (folder/'blocks').mkdir(exist_ok=True)
        count = 0
        for row in plan['scenes']:
            capacity(40*1024*1024)
            key = str(row['index'])
            target = folder/'blocks'/f'{row["index"]:03d}.mp4'
            receipt = state['blocks'].get(key)
            if receipt:
                if not target.is_file() or digest(target) != receipt['sha256']:
                    raise ValueError('Committed block missing or changed; inspect before recovery')
                continue
            frames = row['endFrame']-row['startFrame']
            if not target.exists():
                temp = target.with_suffix('.partial.mp4')
                args = [ffmpeg, '-nostdin', '-v', 'error', '-y', '-threads', '2', '-i', row['source']]
                if row['incomingBlendFrames']:
                    args += ['-threads', '2', '-i', row['outgoingSource']]
                args += ['-filter_complex_threads', '2', '-filter_complex', filters(row, fps, row is plan['scenes'][-1]),
                         '-map', '[v]', '-an', '-frames:v', str(frames), '-r', str(fps),
                         '-c:v', 'libx264', '-threads', '4', '-preset', 'fast', '-crf', '18',
                         '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p',
                         '-video_track_timescale', '12288', '-movflags', '+faststart', '-fs', str(32*1024*1024), str(temp)]
                started = time.monotonic()
                run(args, 300)
                check_video(temp, frames, fps)
                with temp.open('rb') as f:
                    os.fsync(f.fileno())
                temp.replace(target)
                elapsed = time.monotonic()-started
            else:
                check_video(target, frames, fps)
                elapsed = None
            state['blocks'][key] = {'path': str(target), 'sha256': digest(target), 'frames': frames, 'seconds': elapsed}
            save(state_path, state)
            count += 1
            print(json.dumps({'complete': len(state['blocks']), 'total': len(plan['scenes']), 'seconds': elapsed}), flush=True)
            if limit and count >= limit:
                return
        capacity(600*1024*1024)
        target = folder/'master-cut.mp4'
        if not target.exists():
            listing = folder/'blocks.ffconcat'
            paths = [state['blocks'][str(r['index'])]['path'] for r in plan['scenes']]
            if any("'" in p or '\n' in p for p in paths):
                raise ValueError('Unsupported quote/newline in render directory')
            listing.write_text('ffconcat version 1.0\n'+''.join(f"file '{p}'\n" for p in paths))
            temp = folder/'master-cut.partial.mp4'
            run([ffmpeg, '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing),
                 '-i', plan['master'], '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
                 '-c:a', 'aac', '-b:a', '320k', '-af', f'atrim=duration={plan["duration"]},asetpts=PTS-STARTPTS',
                 '-t', str(plan['frameCount']/fps), '-movflags', '+faststart', '-fs', str(512*1024*1024), str(temp)], 600)
            check_video(temp, plan['frameCount'], fps)
            with temp.open('rb') as f:
                os.fsync(f.fileno())
            temp.replace(target)
        info = check_video(target, plan['frameCount'], fps)
        audio = next(s for s in info['streams'] if s['codec_type'] == 'audio')
        if abs(float(audio['duration'])-plan['duration']) > .05:
            raise ValueError('Master audio duration mismatch')
        state.update(status='complete', master={'path': str(target), 'sha256': digest(target), 'probe': info})
        save(state_path, state)
        print(json.dumps({'status': 'complete', 'path': str(target)}))


def main():
    if os.environ.get('HAPA_OVERLAP_MEDIA_CHILD'):
        raise RuntimeError('Child may not re-enter orchestrator')
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='command', required=True)
    plan = sub.add_parser('plan')
    source = plan.add_mutually_exclusive_group(required=True)
    source.add_argument('--source-edit')
    source.add_argument('--takes', help='Completed source-timed takes JSON for any song')
    plan.add_argument('--onsets')
    plan.add_argument('--song-id', required=True)
    plan.add_argument('--title', required=True)
    plan.add_argument('--store-root', required=True)
    plan.add_argument('--output', required=True)
    rend = sub.add_parser('render')
    rend.add_argument('manifest')
    rend.add_argument('--limit', type=int)
    args = p.parse_args()
    if args.command == 'plan':
        device = check_store(args.store_root, args.output)
        output = Path(args.output)
        output.mkdir(parents=True, exist_ok=True)
        onsets = read(args.onsets) if args.onsets else None
        source_path = args.source_edit or args.takes
        source = read(source_path)
        if args.takes: source = source_edit_from_takes(source, onsets)
        result = plan_cut(source, args.song_id, args.title, onsets=onsets)
        result.update(storeRoot=str(Path(args.store_root).resolve()), device=device, budgetBytes=2*1024**3,
                      sourceEditSha256=digest(source_path), sourceEdit=str(Path(source_path).resolve()))
        target = output/'cut.json'
        if target.exists():
            if read(target) != result:
                raise ValueError('Existing cut differs; select a new output directory')
        else:
            save(target, result)
        print(target)
    else:
        render(args.manifest, args.limit)


if __name__ == '__main__':
    main()
