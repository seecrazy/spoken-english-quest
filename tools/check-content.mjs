import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import './register-test-loader.mjs';
const run = promisify(execFile);
const { contentBundle } = await import('../assets/scripts/domain/asset-layout.ts');
const { judge } = await import('../assets/scripts/domain/judge.ts');
const { loadDialog } = await import('../assets/scripts/domain/dialog.ts');
const { LEVELS, ROUND_LIMIT, STAGES_PER_LEVEL, STAGE_COUNT } = await import('../assets/scripts/domain/model.ts');
const { dialogueVoiceFallback, RECORDED_CUES } = await import('../assets/scripts/ui/voice-lines.ts');
const root = new URL('../assets/resources/levels/', import.meta.url);
const audio = new URL('../assets/voice_core/', import.meta.url);
const assets = new URL('../assets/', import.meta.url);
const packages = readdirSync(assets).filter((name) => /^voice_[a-c][12]_[123]$/.test(name));
function bundleFor(id) {
  const [level, number] = id.split('_');
  return contentBundle(level, Number(number));
}
function locate(id, fallback) {
  const bundle = bundleFor(id);
  return bundle ? new URL(`${bundle}/`, assets) : fallback;
}
const read = (name, folder = root) => {
  const source = readFileSync(new URL(name, folder), 'utf8');
  assert(!/\p{Script=Han}/u.test(source), `Non-English language content in ${name}`);
  return JSON.parse(source);
};
const catalog = read('catalog.json', new URL('catalog/', assets));
const expected = new Set();
const clips = new Set();
const originals = new Map();
const borrowed = [];
const followUpAudio = new Set();
const availableFollowUpAudio = new Set();
const requireAudio = process.argv.includes('--require-audio');
const availableClips = new Set();
let reusablePrompts = 0;
let scenes = 0;
let variants = 0;
let responseNodes = 0;

function validatePath(graph, id, roundCount, path, visited) {
  assert(!path.includes(id), `Cycle at ${id}: ${path.join(' -> ')}`);
  const node = graph.nodes[id];
  assert(node, `Node ${id} does not exist`);
  visited.add(id);
  if (node.speaker === 'npc' && node.next === null) return [roundCount];
  if (node.speaker === 'player') {
    assert(node.example?.trim(), `Missing sample in turn ${id}`);
    const previousExamples = path.map((previous) => graph.nodes[previous].example?.trim().toLowerCase());
    assert(!previousExamples.includes(node.example.trim().toLowerCase()), `Repeated sample in turn ${id}: ${node.example}`);
  }
  const targets = node.speaker === 'npc' ? [node.next]
    : typeof node.onPass === 'string' ? [node.onPass] : [node.onPass.good, node.onPass.ok];
  for (const target of targets) {
    assert(graph.nodes[target], `Missing target from ${id}`);
    assert.notEqual(graph.nodes[target].speaker, node.speaker, `Expected speakers to alternate at ${id}`);
  }
  return targets.flatMap((target) => validatePath(graph, target,
    roundCount + Number(node.speaker === 'player'), [...path, id], visited));
}

for (const level of LEVELS) {
  const entries = catalog[level];
  assert.equal(entries.length, STAGES_PER_LEVEL[level]);
  assert.equal(new Set(entries.map(({ title }) => title)).size, entries.length, `Duplicate title in ${level}`);
  entries.forEach((entry, index) => {
    assert(entry.title.trim() && entry.objective.trim());
    const size = level.startsWith('A') ? 2 : 3;
    assert.equal(new Set(entry.locations).size, size);
    if (!entry.playable) return;
    const sceneId = String(index + 1).padStart(2, '0');
    const name = `${level}_${sceneId}.json`;
    expected.add(name);
    const scene = read(name, locate(name.slice(0, -5), root));
    assert.equal(scene.level, level);
    assert.equal(scene.id, index + 1);
    assert.equal(scene.title, entry.title);
    assert.equal(scene.objective, entry.objective);
    assert(Number.isInteger(scene.revision) && scene.revision > 0);
    assert.equal(scene.variants.length, size);
    scenes++;
    scene.variants.forEach((variant, offset) => {
      variants++;
      assert.equal(variant.id, `${level}_${sceneId}_${'ABC'[offset]}`);
      assert.equal(variant.location, entry.locations[offset]);
      const graph = loadDialog(variant);
      assert.equal(graph.nodes[graph.entry]?.speaker, 'npc');
      const visited = new Set();
      const rounds = validatePath(graph, graph.entry, 0, [], visited);
      assert.equal(visited.size, Object.keys(graph.nodes).length, `Unreachable nodes in ${variant.id}`);
      const allowed = { A1: [6], A2: [6, 8], B1: [8], B2: [8], C1: [12, 15], C2: [15] };
      assert(allowed[level].includes(variant.rounds));
      assert(rounds.every((count) => count === variant.rounds), `Wrong round count in ${variant.id}`);
      for (const node of Object.values(graph.nodes)) {
        if (node.speaker === 'npc') {
          if (node.audio.startsWith('cue:followup-')) {
            followUpAudio.add(node.audio);
            assert(node.line.trim() && !/\p{Script=Han}/u.test(node.line));
            const recorded = dialogueVoiceFallback(node);
            assert(recorded && recorded.line.trim(), `Missing follow-up audio fallback in ${variant.id}`);
            if (recorded.audio.startsWith('cue:')) {
              assert.equal(RECORDED_CUES[recorded.audio.slice(4)], recorded.line);
            } else borrowed.push({ fallback: recorded, source: node.audio });
            if (existsSync(new URL(`cast/voice/${node.audio.slice(4)}.mp3`, assets))) {
              availableFollowUpAudio.add(node.audio);
            }
            continue;
          }
          assert(node.line.trim() && node.audio.startsWith(`${variant.id}_`));
          assert(!clips.has(node.audio), `Duplicate clip id ${node.audio}`);
          const path = new URL(`${node.audio}.mp3`, locate(node.audio, audio));
          if (existsSync(path)) {
            availableClips.add(node.audio);
            originals.set(node.audio, { line: node.line, character: variant.character });
          }
          else {
            const fallback = dialogueVoiceFallback(node);
            assert(fallback, `No NPC clip or spoken fallback for ${node.audio}`);
            if (!fallback.audio.startsWith('cue:')) borrowed.push({ fallback, character: variant.character, source: node.audio });
            reusablePrompts++;
          }
          clips.add(node.audio);
        } else {
          responseNodes++;
          const { expect } = node;
          assert(node.hint.trim() && !/\p{Script=Han}/u.test(node.hint + node.example) &&
            expect.minSeconds >= 0.5 && expect.minSeconds <= ROUND_LIMIT[level]);
          if (expect.maxSilence !== undefined) assert(expect.maxSilence >= 0 && expect.maxSilence <= 1);
          const sets = [...(expect.groups ?? []).map((key) => scene.synonymGroups[key]),
            ...(expect.phrases ?? []), ...(expect.structures ?? []), ...(expect.connectors ?? []), ...(expect.complexForms ?? [])];
          assert(sets.length > 0 || expect.digits);
          assert(node.example?.trim(), `Missing spoken example in ${variant.id}`);
          const words = node.example.match(/[a-z\d]+(?:[’'-][a-z\d]+)*/gi) ?? [];
          const duration = words.length / 2;
          assert(duration <= ROUND_LIMIT[level], `Example exceeds ${ROUND_LIMIT[level]} seconds at 120 words/minute in ${variant.id}: ${node.example}`);
          const verdict = judge(level, { text: node.example, duration }, expect, scene.synonymGroups);
          assert(verdict.pass, `Example failed in ${variant.id}: ${node.example} (${verdict.message})`);
          if (expect.digits) {
            assert(Number.isInteger(expect.digits.length) && expect.digits.length > 0);
            assert(expect.digits.label.trim());
          }
          for (const set of sets) {
            assert(set?.label?.trim() && set.any?.length && set.any.every((phrase) => phrase.trim()));
            assert(Number.isInteger(set.followingWords ?? 0) && (set.followingWords ?? 0) >= 0);
          }
        }
      }
    });
  });
}
assert.deepEqual(new Set([root, ...packages.map((name) => new URL(name + '/', assets))].flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith('.json')))), expected);
for (const { fallback, character, source } of borrowed) {
  const original = originals.get(fallback.audio);
  assert(original && original.line === fallback.line && (!character || original.character === character), `Voice mismatch for ${source}`);
}
const files = [audio, ...packages.map((name) => new URL(name + '/', assets))].flatMap((folder) =>
  existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.mp3')) : []);
assert.deepEqual(new Set(files.map((name) => name.slice(0, -4))), availableClips);
for (const name of Object.keys(RECORDED_CUES)) {
  assert(existsSync(new URL(`cast/voice/${name}.mp3`, assets)), `Missing recorded cue ${name}`);
}
if (requireAudio) {
  const toGenerate = [...clips].filter((clip) => !availableClips.has(clip))
    .concat([...followUpAudio].filter((clip) => !availableFollowUpAudio.has(clip)));
  assert(!toGenerate.length, `Missing ${toGenerate.length} NPC audio files (first: ${toGenerate.slice(0, 3).join(', ')}). Run the configured TTS generator.`);
  const recordings = [
    ...files.map((name) => new URL(name, locate(name, audio))),
    ...[...availableFollowUpAudio].map((id) => new URL(`cast/voice/${id.slice(4)}.mp3`, assets)),
  ];
  for (let index = 0; index < recordings.length; index += 8) {
    await Promise.all(recordings.slice(index, index + 8).map(async (file) => {
      const path = fileURLToPath(file);
      const probe = JSON.parse((await run('ffprobe', ['-v', 'error', '-select_streams', 'a',
        '-show_entries', 'format=duration:format_tags=artist:stream=codec_name,sample_rate,channels', '-of', 'json', path],
        { encoding: 'utf8' })).stdout);
      const duration = Number(probe.format.duration);
      assert(!probe.format.tags?.artist?.startsWith('macOS '), `System voice in ${path}`);
      assert(Number.isFinite(duration) && duration >= 0.2, `Invalid clip ${path}`);
      assert.deepEqual(probe.streams, [{ codec_name: 'mp3', sample_rate: '16000', channels: 1 }],
        `Expected 16 kHz mono MP3 in ${path}`);
    }));
  }
}
console.log(`${STAGE_COUNT} English stages · ${scenes} playable scenes · ${variants} variants · ${responseNodes} response nodes · ${availableClips.size}/${clips.size} original NPC clips · ${reusablePrompts} original cue fallbacks · ${availableFollowUpAudio.size}/${followUpAudio.size} dedicated follow-up clips (recorded coverage for all)`);
