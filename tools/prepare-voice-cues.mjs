import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const assets = new URL('../assets/', import.meta.url);
const target = new URL('cast/voice/', assets);
mkdirSync(target, { recursive: true });

// These intervals retain whole sentences from existing Tencent Cloud recordings.
const cues = [
  ['confirm', 'A2_15_A_3', 2.95, 4.45],
  ['take', 'A1_15_A_1', 3.15, 4.59],
  ['thanks-avery', 'A1_07_A_2', 0.32, 1.46],
  ['okay-avery', 'A1_06_A_3', 3.11, 4.65],
  ['okay-sam', 'A1_05_A_4', 0.31, 1.29],
  ['bag-count', 'A1_05_B_2', 2.78, 5.95],
  ['what-do-you-think', 'B2_01_A_1', 3.13, 4.14],
  ['okay-jordan', 'B2_01_A_6', 0.20, 0.85],
  ['see-priya', 'B2_01_B_3', 0.19, 1.30],
  ['wait-lily', 'A1_04_A_4', 1.95, 5.11],
  ['ask-lily', 'A1_04_A_1', 1.45, 3.22],
  ['c2-intro-a', 'C2_01_A_1', 0.17, 3.02],
  ['c2-intro-b', 'C2_01_B_1', 0.27, 2.48],
  ['c2-intro-c', 'C2_01_C_1', 0.27, 2.72],
  ['c2-next-a', 'C2_01_A_4', 0.20, 2.61],
  ['c2-next-b', 'C2_01_B_4', 0.31, 2.63],
  ['c2-next-c', 'C2_01_C_4', 0.22, 1.84],
];

for (const [name, audio, start, end] of cues) {
  const [level, stage] = audio.split('_');
  const directory = (level === 'A1' && Number(stage) <= 10) || (level === 'B2' && stage === '01')
    ? 'resources/audio/npc' : `voice_${level.toLowerCase()}_${Number(stage) <= 10 ? 1 : 2}`;
  const source = fileURLToPath(new URL(`${directory}/${audio}.mp3`, assets));
  const output = fileURLToPath(new URL(`${name}.mp3`, target));
  execFileSync('ffmpeg', [
    '-nostdin', '-v', 'error', '-y', '-i', source, '-ss', String(start), '-t', String(end - start),
    '-map_metadata', '-1', '-metadata', `artist=Tencent Cloud (original recording)`,
    '-metadata', `comment=Original cloud audio: ${audio}, ${start}s to ${end}s`,
    '-ar', '16000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '24k', output,
  ]);
}
