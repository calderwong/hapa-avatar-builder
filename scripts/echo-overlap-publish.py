#!/usr/bin/env python3
"""Register a completed overlap cut using Builder's append-only cut and Song media APIs."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import urllib.request
from urllib.parse import quote, urlparse

spec = importlib.util.spec_from_file_location('cut', Path(__file__).with_name('echo-overlap-cut.py'))
cut = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cut)


def api(base, route, body=None, timeout=780):
    request = urllib.request.Request(base+route, data=json.dumps(body).encode() if body is not None else None,
                                     headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(error.read().decode()[:6000]) from error


def uri(path):
    return '/api/local-file?path='+quote(str(path), safe='')


def prepare(root, manifest, parent_id, recovery):
    plan = cut.read(manifest)
    folder = Path(manifest).resolve().parent
    state = cut.read(folder/'render-state.json')
    if state.get('status') != 'complete' or cut.digest(state['master']['path']) != state['master']['sha256']:
        raise ValueError('Verified complete master required')
    video = next(s for s in state['master']['probe']['streams'] if s['codec_type'] == 'video')
    dimensions = {'width': video['width'], 'height': video['height']}
    song = plan['songId']
    if Path(song).name != song or Path(parent_id).name != parent_id:
        raise ValueError('Unsafe song/cut id')
    project_path = root/'data/music-video-projects'/f'{song}-video-project.json'
    project = cut.read(project_path)['music_video_project']
    if abs(float(project['duration'])-plan['duration']) > .05:
        raise ValueError('Song duration differs from source edit')
    parent_path = root/'data/music-video-project-variants'/song/f'{parent_id}.json'
    parent = cut.read(parent_path)
    if parent.get('project_patch', {}).get('mediaConstraints', {}).get('requiredCharacterIds'):
        raise ValueError('Choose an unconstrained source cut or qualify the inherited cast requirement')
    identifier = 'h3-overlap-'+cut.digest(manifest)[:20]+'-master'
    rows = []
    for row in plan['scenes']:
        block = state['blocks'][str(row['index'])]
        if cut.digest(block['path']) != block['sha256']:
            raise ValueError('Committed block changed')
        start, end = row['startFrame']/plan['fps'], min(row['endFrame']/plan['fps'], plan['duration'])
        duration = block['frames']/plan['fps']
        rows.append({'section_id': f'h3-scene-{row["index"]:03d}', 'section_label': f'Scene {row["index"]+1}',
                     'section_type': 'generated-story', 'shot_index': row['index'], 'start_sec': start, 'end_sec': end,
                     'media_id': 'h3-edit-'+block['sha256'][:24], 'media_title': f'{plan["title"]} · scene {row["index"]+1}',
                     'media_uri': uri(block['path']), 'runtime_media_uri': uri(block['path']), 'media_type': 'video',
                     'transition': 'cut', 'camera_motion': 'static', 'camera_intensity': 0, 'camera_speed': 1,
                     'source_in_seconds': 0, 'source_out_seconds': duration,
                     'media_contract': {'mediaId': 'h3-edit-'+block['sha256'][:24], 'type': 'video',
                        'originalUri': uri(block['path']), 'runtimeUri': uri(block['path']),
                        'sourceInSeconds': 0, 'sourceOutSeconds': duration, 'durationSeconds': duration,
                        'dimensions': dimensions, 'fps': plan['fps']},
                     'edit_reason': 'Source-clock-preserving generated story. Incoming dissolve is baked into this block; no second transition.',
                     'decision_evidence': {'schemaVersion': 'hapa.echo.overlap-edit-evidence.v1',
                        'truthStatus': 'source-timed-generated-candidate', 'sourceJobId': row['jobId'],
                        'nativeSha256': row['sourceSha256'], 'songStartFrame': row['startFrame'],
                        'clipStartFrame': row['clipStartFrame'], 'incomingBlendFrames': row['incomingBlendFrames'],
                        'cutManifestUri': uri(manifest), 'cutManifestSha256': cut.digest(manifest)}})
    request = {'schemaVersion': 'hapa.echo.direction-variant-fork-request.v1', 'songId': song,
               'parentVariantId': parent_id, 'requestedId': identifier, 'title': plan['title'],
               'timeline': rows, 'visualizerTimeline': [],
               'projectPatch': {'audio_source_policy': 'master-only', 'lyrics_enabled': False, 'living_light_cues': [],
                   'persistent_shader_slots': [{'id': f'always-on-shader-{i}', 'enabled': False, 'shader_id': 'none'} for i in range(1,4)],
                   'score_dust_layer': None,
                   'director_patch_lineage': {'overlapCut': {'schemaVersion': cut.VERSION,
                       'manifestUri': uri(manifest), 'manifestSha256': cut.digest(manifest),
                       'masterUri': uri(state['master']['path']), 'masterSha256': state['master']['sha256'],
                       'sourceAudioSha256': plan['masterSha256'], 'reviewStatus': 'human-review-pending'}}}}
    media = {'role': 'finished-music-video', 'asset': {
        'id': 'h3-overlap-'+cut.digest(manifest)[:20]+'-master', 'name': plan['title'], 'type': 'video', 'uri': uri(state['master']['path']),
        'source': 'hapa-local-h3-overlap-editor', 'tags': ['song-story', 'h3', 'music-video', 'human-review-pending'],
        'metadata': {'sha256': state['master']['sha256'], **dimensions, 'duration': plan['duration'],
                     'frameRate': plan['fps'], 'sourcePath': state['master']['path'], 'cutId': identifier,
                     'sourceAudioSha256': plan['masterSha256'], 'cutManifestUri': uri(manifest),
                     'reviewStatus': 'human-review-pending'}}}
    recovery.mkdir(parents=True, exist_ok=True)
    snapshot = recovery/'recovery.json'
    if not snapshot.exists():
        paths = [root/'data/hapa-songs-store.json', root/'data/media-library.json', project_path,
                 root/'data/subscribers/latest.json', root/'data/subscribers/latest-summary.json']
        paths += list((root/'data/music-video-project-variants'/song).glob('*.json'))
        if sum(p.stat().st_size for p in paths if p.exists()) > 200*1024*1024:
            raise ValueError('Recovery metadata exceeds 200 MiB reservation')
        entries = []
        for p in paths:
            if not p.exists(): continue
            relative = str(p.relative_to(root))
            target = recovery/'objects'/cut.digest(p)
            target.parent.mkdir(exist_ok=True)
            if not target.exists(): shutil.copyfile(p, target)
            if cut.digest(p) != cut.digest(target): raise ValueError('Source changed during recovery snapshot')
            entries.append({'path': relative, 'sha256': cut.digest(target), 'object': str(target)})
        events = root/'data/subscribers/events.ndjson'
        cut.save(snapshot, {'scope': 'One Builder song-cut publication, source stores and all prior song cuts',
            'files': entries, 'parentId': parent_id, 'newCutId': identifier,
            'immutableMedia': 'Existing sources retained by reference; new outputs bound to cut.json and render-state.json',
            'appendOnlyEvents': {'path': str(events), 'bytes': events.stat().st_size, 'prefixSha256': cut.digest(events)},
            'restore': 'Serialize with owner. Restore affected Song/media records from verified objects through owner routes; preserve append-only events and unrelated later writes. New child can remain as superseded. Compiled derivatives are rebuildable from retained authoring inputs. No media deletion.',
            'status': 'prepared'})
    cut.save(recovery/'fork-request.json', request)
    cut.save(recovery/'media-request.json', media)
    return request, media


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root', required=True)
    p.add_argument('--manifest', required=True)
    p.add_argument('--parent', required=True)
    p.add_argument('--recovery', required=True)
    p.add_argument('--base', default='http://127.0.0.1:8797')
    p.add_argument('--apply', action='store_true')
    a = p.parse_args()
    if urlparse(a.base).hostname not in ('127.0.0.1', 'localhost', '::1'):
        raise ValueError('Local Builder only')
    root, recovery = Path(a.root).resolve(), Path(a.recovery).resolve()
    request, media = prepare(root, a.manifest, a.parent, recovery)
    if not a.apply:
        print(json.dumps({'prepared': request['requestedId'], 'shots': len(request['timeline'])})); return
    health = api(a.base, '/api/health')
    if Path(health['store']).resolve() != root/'data/avatar-store.json':
        raise ValueError('API is not the supplied canonical Builder')
    receipt_path = recovery/(request['requestedId']+'.publication.json')
    receipt = cut.read(receipt_path) if receipt_path.exists() else {}
    if not receipt.get('fork'):
        # Persist dispatch before request. An ambiguous prior dispatch is reconciled by stable child ID.
        child = root/'data/music-video-project-variants'/request['songId']/f'{request["requestedId"]}.json'
        if receipt.get('forkDispatched') and not child.exists():
            raise ValueError('Previous dispatch uncertain. Inspect owner before explicit recovery; no automatic replay')
        receipt['forkDispatched'] = True; cut.save(receipt_path, receipt)
        receipt['fork'] = api(a.base, '/api/echos/direction-variant/fork', request)
        cut.save(receipt_path, receipt)
    song = api(a.base, '/api/hapa-songs/'+request['songId'])
    if not any(x.get('id') == media['asset']['id'] and x.get('metadata', {}).get('cutId') == request['requestedId'] for x in song.get('media', [])):
        if receipt.get('mediaDispatched'):
            raise ValueError('Media dispatch uncertain; inspect owner before recovery')
        receipt['mediaDispatched'] = True; cut.save(receipt_path, receipt)
        api(a.base, '/api/hapa-songs/'+request['songId']+'/media', media)
    song = api(a.base, '/api/hapa-songs/'+request['songId'])
    attached = next(x for x in song.get('media', []) if x.get('id') == media['asset']['id'])
    if attached['uri'] != media['asset']['uri']: raise ValueError('Attachment readback mismatch')
    receipt.update(status='published', songId=request['songId'], cutId=request['requestedId'], mediaId=attached['id'])
    cut.save(receipt_path, receipt)
    # Certification must run in the serving owner's tool environment. A shell
    # can resolve a different Python/NumPy and produce a stale renderer identity.
    receipt['certification'] = api(a.base, '/api/echos/director-project/compile',
        {'songId': request['songId'], 'variantId': request['requestedId']})
    detail = api(a.base, '/api/echos/director-project?songId='+quote(request['songId'])+'&variantId='+quote(request['requestedId']))
    graph_receipt = detail['music_video_project']['director_show_graph_receipt']
    receipt['readiness'] = graph_receipt
    receipt['status'] = 'ready' if graph_receipt.get('status') == 'ready' else 'published-not-ready'
    cut.save(receipt_path, receipt)
    if receipt['status'] != 'ready':
        raise ValueError('Saved cut remains unready: '+str(graph_receipt.get('reason')))
    print(json.dumps(receipt, indent=2))


if __name__ == '__main__': main()
