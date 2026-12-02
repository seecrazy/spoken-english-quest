"""Derive compact NPC stress and pause timings from the shipped recordings."""
from array import array
from concurrent.futures import ThreadPoolExecutor
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SAMPLE_RATE = 8000
WINDOW = 320  # 40 ms frames
MIN_GAP = 8  # at most one mouth accent per 320 ms


def analyze(path):
    voice = array('h')
    voice.frombytes(subprocess.check_output([
        'ffmpeg', '-v', 'error', '-nostdin', '-i', str(path),
        '-ac', '1', '-ar', str(SAMPLE_RATE), '-f', 's16le', '-',
    ]))
    if sys.byteorder != 'little':
        voice.byteswap()
    rms = [math.sqrt(sum(v * v for v in voice[i:i + WINDOW]) / WINDOW)
           for i in range(0, len(voice), WINDOW)]
    if not rms or max(rms) < 250:
        raise ValueError(f'No audible speech in {path}')
    energy = [(rms[max(i - 1, 0)] + rms[i] * 2 + rms[min(i + 1, len(rms) - 1)]) / 4
              for i in range(len(rms))]
    loudest = max(energy)
    peaks = sorted((i for i, volume in enumerate(energy)
                    if volume > max(250, loudest * 0.26)
                    and (i == 0 or volume >= energy[i - 1])
                    and (i == len(energy) - 1 or volume >= energy[i + 1])),
                   key=lambda i: (-energy[i], i))
    selected = []
    for peak in peaks:
        if all(abs(peak - other) >= MIN_GAP for other in selected):
            selected.append(peak)
    strongest = selected[0] if selected else energy.index(loudest)
    quiet = max(160, loudest * 0.12)
    pauses = []
    start = None
    for frame, level in enumerate(energy):
        if level < quiet and start is None:
            start = frame
        elif level >= quiet and start is not None:
            if start > 0 and frame - start >= 5:
                pauses.append((start + frame) // 2)
            start = None
    key = f'cue:{path.stem}' if path.parent.name == 'voice' else path.stem
    return key, [strongest, sorted(selected or [strongest]), pauses]


def main():
    assets = ROOT / 'assets'
    index = assets / 'resources' / 'npc-voices.json'
    if index.exists():
        voices = sorted(assets / f'{path}.mp3' for path in set(json.loads(index.read_text()).values()))
    else:
        voices = sorted(path for path in assets.rglob('*.mp3')
                        if path.parent == assets / 'cast' / 'voice' or re.match(r'^[A-C][12]_\d+_', path.stem))
    with ThreadPoolExecutor(max_workers=min(10, os.cpu_count() or 1)) as pool:
        entries = dict(pool.map(analyze, voices))
    if len(entries) != len(voices):
        raise ValueError('Voice identifiers must be unique.')
    destination = assets / 'resources' / 'first-person' / 'voice-motion.json'
    destination.write_text(json.dumps(entries, separators=(',', ':'), sort_keys=True) + '\n')
    print(f'{len(entries)} recordings · {destination.stat().st_size} bytes')


if __name__ == '__main__':
    main()
