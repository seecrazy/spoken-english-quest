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
const { MISSION_BRIEFS, scenarioBrief } = await import('../assets/scripts/domain/scenario.ts');
const { MAPS } = await import('../assets/scripts/domain/mission/maps.ts');
const { LEVELS, ROUND_LIMIT, STAGES_PER_LEVEL, STAGE_COUNT } = await import('../assets/scripts/domain/model.ts');
const { dialogueVoiceFallback, RECORDED_CUES } = await import('../assets/scripts/ui/voice-lines.ts');
const { PILOT_VOICES } = await import('../assets/scripts/domain/follow-up-prompts.ts');
const root = new URL('../assets/resources/levels/', import.meta.url);
const audio = new URL('../assets/voice_core/', import.meta.url);
const assets = new URL('../assets/', import.meta.url);
const packages = readdirSync(assets).filter((name) => /^voice_[a-c][12]_[123]$/.test(name));
const voiceIndexFile = new URL('resources/npc-voices.json', assets);
const voiceIndex = existsSync(voiceIndexFile) ? JSON.parse(readFileSync(voiceIndexFile, 'utf8')) : {};
const bundledVoices = new Map();
for (const [id, path] of Object.entries(voiceIndex)) {
  assert.match(path, /^voice_npc_\d+\/[0-9a-f]{24}$/);
  const url = new URL(`${path}.mp3`, assets);
  assert(existsSync(url) && existsSync(new URL(`${path}.mp3.meta`, assets)), `Missing shared voice asset for ${id}`);
  bundledVoices.set(id, url);
}
const cuePath = (id) => bundledVoices.get(id) ?? new URL(`cast/voice/${id.slice(4)}.mp3`, assets);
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
const scenarios = new Set();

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
    : [...(typeof node.onPass === 'string' ? [node.onPass] : [node.onPass.good, node.onPass.ok]),
      ...(node.alternate ? [node.alternate.next] : [])];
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
      const brief = scenarioBrief(scene, variant);
      assert(brief.situation.length >= 32 && brief.situation.length <= 220 && brief.task.length >= 28 &&
        brief.task.length <= 170 && !/\p{Script=Han}/u.test(brief.situation + brief.task), `Missing or unreadable scenario in ${variant.id}`);
      assert.notEqual(brief.situation, `You are at ${variant.location}, speaking with ${variant.character}.`, `No authored case for ${variant.id}`);
      assert.notEqual(brief.task, scene.objective, `No concrete task in ${variant.id}`);
      if (level >= 'B1' && variant.id.split('_').slice(0, 2).join('_') !== 'B2_01') {
        const opening = graph.nodes[graph.entry];
        assert(brief.situation.startsWith(opening.briefing ?? opening.line.split('Here is the situation. ')[1]));
        assert.equal(brief.reference?.detail, variant.followUp.action, `Missing proposal information for ${variant.id}`);
      }
      scenarios.add(variant.id);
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
            if (existsSync(cuePath(node.audio))) {
              availableFollowUpAudio.add(node.audio);
            }
            continue;
          }
          assert(node.line.trim() && node.audio.startsWith(`${variant.id}_`));
          assert(!clips.has(node.audio), `Duplicate clip id ${node.audio}`);
          const path = bundledVoices.get(node.audio) ?? new URL(`${node.audio}.mp3`, locate(node.audio, audio));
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
          if (node.alternate) {
            const alternate = judge(level, { text: node.alternate.example, duration }, expect, scene.synonymGroups);
            assert(alternate.pass && node.alternate.whenMatched.some((phrase) => alternate.matches.includes(phrase)), `Invalid alternate reply in ${variant.id}`);
            assert(!node.alternate.whenMatched.some((phrase) => verdict.matches.includes(phrase)), `Both examples lead to the alternate reply in ${variant.id}`);
          }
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
assert.deepEqual(Object.keys(MISSION_BRIEFS).sort(), Object.keys(MAPS).sort());
for (const id of Object.keys(MAPS)) {
  const brief = MISSION_BRIEFS[id];
  assert(brief.situation.length >= 32 && brief.task.length >= 28, `Missing mission brief for ${id}`);
}
assert.deepEqual(new Set([root, ...packages.map((name) => new URL(name + '/', assets))].flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith('.json')))), expected);
for (const { fallback, character, source } of borrowed) {
  const original = originals.get(fallback.audio);
  assert(original && original.line === fallback.line && (!character || original.character === character), `Voice mismatch for ${source}`);
}
const files = [audio, ...packages.map((name) => new URL(name + '/', assets))].flatMap((folder) =>
  existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.mp3')) : []);
for (const name of files) assert(clips.has(name.slice(0, -4)), `Unrecognized recording ${name}`);
const sharedCues = Object.keys(RECORDED_CUES).map((name) => `cue:${name}`);
for (const name of sharedCues) assert(existsSync(cuePath(name)), `Missing recorded cue ${name}`);
const pilotAudio = PILOT_VOICES.map(({ audio }) => cuePath(audio));
const availablePilotAudio = pilotAudio.filter((path) => existsSync(path));
const expectedVoices = new Set([...clips, ...followUpAudio, ...PILOT_VOICES.map(({ audio }) => audio), ...sharedCues]);
for (const id of bundledVoices.keys()) assert(expectedVoices.has(id), `Unrecognized shared voice ${id}`);
if (requireAudio) {
  if (bundledVoices.size) assert.deepEqual(new Set(bundledVoices.keys()), expectedVoices);
  const toGenerate = [...clips].filter((clip) => !availableClips.has(clip))
    .concat([...followUpAudio].filter((clip) => !availableFollowUpAudio.has(clip)),
      PILOT_VOICES.filter((_, index) => !existsSync(pilotAudio[index])).map(({ audio }) => audio));
  assert(!toGenerate.length, `Missing ${toGenerate.length} NPC audio files (first: ${toGenerate.slice(0, 3).join(', ')}). Run the configured TTS generator.`);
  const recordings = [...new Set([...expectedVoices].map((id) => id.startsWith('cue:') ? cuePath(id).href
    : (bundledVoices.get(id) ?? new URL(`${id}.mp3`, locate(id, audio))).href))].map((href) => new URL(href));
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
console.log(`${STAGE_COUNT} English stages · ${scenes} playable scenes · ${scenarios.size}/${variants} scenario briefs · ${Object.keys(MISSION_BRIEFS).length} mission briefs · ${responseNodes} response nodes · ${availableClips.size}/${clips.size} original NPC clips · ${reusablePrompts} original cue fallbacks · ${availableFollowUpAudio.size}/${followUpAudio.size} dedicated follow-up clips · ${availablePilotAudio.length}/${pilotAudio.length} dedicated pilot clips`);
