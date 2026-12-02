"""Render and package the complete NPC corpus through a local StyleTTS2 server."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
from tempfile import NamedTemporaryFile
from time import sleep
from urllib.error import URLError
from uuid import NAMESPACE_URL, uuid5

from styletts_client import StyleTTS

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
CACHE = ROOT / 'build/styletts-cache'
VERSION = 1
SEED = 97
PRESETS = {101050: '1789_142896_000022_000005', 402000: '1221-135767-0014',
           403010: '5', 403013: '4', 403014: '3'}
PACE = {0.7: 0.85, 0.8: 0.90, 0.9: 0.96, 1: 1.0}
PACKAGE_BYTES = 2_700_000


def corpus():
    source = runpy.run_path(str(ROOT / 'tools/generate-audio.py'))
    for name, parameters, tempo in source['clips']():
        key = f'cue:{name}' if name.startswith(('followup-', 'pilot-')) else name
        yield key, parameters['Text'], PRESETS[parameters['VoiceType']], PACE[tempo]
    for row in (ROOT / 'content/shared-voices.tsv').read_text(encoding='utf-8').splitlines():
        name, level, actor, line = row.split('|', 3)
        voice = source['voice_parameters'](line, actor)['VoiceType']
        yield f'cue:{name}', line, PRESETS[voice], PACE[source['SPEEDS'][level]]


def recipe_id(recipe):
    return hashlib.sha256(json.dumps(recipe, ensure_ascii=False).encode('utf-8')).hexdigest()[:24]


def render(client, recipe, bitrate):
    key = recipe_id(recipe)
    wave = CACHE / f'{key}.wav'
    output = CACHE / f'{key}-{bitrate}k.mp3'
    if output.is_file():
        return output
    if not wave.is_file():
        if client is None:
            raise RuntimeError('Missing cached WAV. Supply --url to generate it.')
        for attempt in range(3):
            try:
                data = client.synthesize(*recipe[:3], SEED)
                break
            except (RuntimeError, URLError, OSError) as error:
                if attempt == 2:
                    raise error
                sleep(attempt + 1)
        partial = CACHE / f'{key}.tmp'
        partial.write_bytes(data)
        partial.replace(wave)
    partial = CACHE / f'{key}-{bitrate}k.tmp.mp3'
    # Cap peaks across presets and preserve the dialogue's intended pace.
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(wave),
                    '-af', 'loudnorm=I=-20:TP=-2:LRA=7', '-ar', '16000', '-ac', '1',
                    '-c:a', 'libmp3lame', '-abr', '1', '-b:a', f'{bitrate}k', '-map_metadata', '-1',
                    '-metadata', 'artist=StyleTTS2', '-metadata', f'comment=styletts-v{VERSION}:{key}',
                    str(partial)], check=True, capture_output=True)
    partial.replace(output)
    return output


def publish_file(path, data):
    if path.is_file() and path.read_bytes() == data:
        return
    with NamedTemporaryFile(dir=CACHE, delete=False) as temporary:
        temp_path = Path(temporary.name)
        temporary.write(data)
    try:
        temp_path.replace(path)
    finally:
        temp_path.unlink(missing_ok=True)


def write_meta(path, importer, files, user_data, version):
    name = path.relative_to(ASSETS).as_posix()
    meta = {'ver': version, 'importer': importer, 'imported': True,
            'uuid': str(uuid5(NAMESPACE_URL, 'spoken-english-quest/' + name)),
            'files': files, 'subMetas': {}, 'userData': user_data}
    publish_file(path.with_name(path.name + '.meta'), (json.dumps(meta, indent=2) + '\n').encode('utf-8'))


def package(groups, files):
    manifest = {}
    bundle = 0
    used = set()
    shared, scenes = [], []
    for recipe, ids in groups.items():
        pool = shared if len(ids) >= 5 or any(id.startswith('cue:') for id in ids) else scenes
        pool.append((recipe, ids))
    for pool in (shared, scenes):
        size = PACKAGE_BYTES
        for recipe, ids in pool:
            source = files[recipe]
            clip_bytes = source.stat().st_size
            if size + clip_bytes > PACKAGE_BYTES:
                bundle += 1
                size = 0
                folder = ASSETS / f'voice_npc_{bundle}'
                folder.mkdir(exist_ok=True)
                write_meta(folder, 'directory', [], {'isBundle': True, 'bundleName': folder.name,
                           'bundleConfigID': 'default', 'priority': 1}, '1.2.0')
            name = recipe_id(recipe)
            target = folder / f'{name}.mp3'
            publish_file(target, source.read_bytes())
            write_meta(target, 'audio-clip', ['.json', '.mp3'], {'downloadMode': 0}, '1.0.0')
            used.add(target)
            size += clip_bytes
            manifest.update({id: f'{folder.name}/{name}' for id in ids})
    destination = ASSETS / 'resources/npc-voices.json'
    publish_file(destination, (json.dumps(manifest, sort_keys=True, separators=(',', ':')) + '\n').encode('utf-8'))
    write_meta(destination, 'json', ['.json'], {}, '2.0.1')
    # Remove earlier generated entries only after the new index has been published.
    for folder in ASSETS.glob('voice_npc_*'):
        if not folder.is_dir():
            continue
        for file in folder.glob('*.mp3'):
            if file not in used:
                file.unlink()
                file.with_suffix('.mp3.meta').unlink(missing_ok=True)
        if not any(folder.iterdir()):
            folder.rmdir()
            folder.with_suffix('.meta').unlink(missing_ok=True)
    print(f'{len(manifest)} NPC IDs, {len(files)} recordings, {bundle} voice bundles, '
          f'{sum(file.stat().st_size for file in files.values())} bytes.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default=os.getenv('EQG_STYLETTS_URL'), help='Local StyleTTS2 Gradio URL')
    parser.add_argument('--jobs', type=int, default=3)
    parser.add_argument('--bitrate', type=int, default=12, choices=(8, 10, 12, 14, 16))
    parser.add_argument('--cache-only', action='store_true', help='Synthesize audio without updating the game assets')
    args = parser.parse_args()
    if not 1 <= args.jobs <= 6:
        parser.error('--jobs must be between 1 and 6')
    client = StyleTTS(args.url) if args.url else None
    if client and not set(PRESETS.values()) <= client.presets:
        parser.error(f'Missing StyleTTS2 presets: {sorted(set(PRESETS.values()) - client.presets)}')
    groups = {}
    for id, text, preset, pace in corpus():
        recipe = (text, preset, pace, VERSION, SEED, StyleTTS.OPTIONS)
        groups.setdefault(recipe, []).append(id)
    CACHE.mkdir(parents=True, exist_ok=True)
    print(f'{sum(map(len, groups.values()))} NPC IDs / {len(groups)} unique synthesis requests. '
          f'{len(list(CACHE.glob("*.wav")))} cached WAV files.', flush=True)
    files, failures = {}, []
    with ThreadPoolExecutor(max_workers=args.jobs) as executor:
        futures = {executor.submit(render, client, recipe, args.bitrate): recipe for recipe in groups}
        for count, future in enumerate(as_completed(futures), 1):
            recipe = futures[future]
            try:
                files[recipe] = future.result()
            except (RuntimeError, OSError, subprocess.CalledProcessError) as error:
                failures.append(groups[recipe][0])
                print(f'Failed {groups[recipe][0]}: {error}', flush=True)
            if count % 25 == 0 or count == len(groups):
                print(f'{count}/{len(groups)} complete ({len(failures)} failures)', flush=True)
    if failures:
        raise SystemExit(f'{len(failures)} recordings need a retry. Successful recordings were cached.')
    print(f'{sum(file.stat().st_size for file in files.values())} bytes of compressed audio.', flush=True)
    if not args.cache_only:
        package(groups, files)


if __name__ == '__main__':
    main()
