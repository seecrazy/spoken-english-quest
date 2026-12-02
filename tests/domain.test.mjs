import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pickVariant } from '../assets/scripts/domain/dialog.ts';
import { judge } from '../assets/scripts/domain/judge.ts';
import { Progress, STORAGE_KEY } from '../assets/scripts/domain/progress.ts';
import { Session } from '../assets/scripts/domain/session.ts';

const readScene = (id) => JSON.parse(readFileSync(new URL(`../assets/resources/levels/${id}.json`, import.meta.url), 'utf8'));
const a1 = readScene('A1_01');
const b2 = readScene('B2_01');
const sample = (text, duration = 2) => ({ text, duration });

function finishFollowUps(session) {
  while (session.node) {
    if (session.node.speaker === 'npc') session.advanceNpc();
    else assert.equal(session.respond(sample(session.node.example, 4)).pass, true);
  }
}

test('normalizes contractions and matches phrase boundaries and required trailing words', () => {
  const leadIn = { minSeconds: 0.5, groups: ['name'] };
  assert.equal(judge('A1', sample('Hi, I’m Alex!'), leadIn, a1.synonymGroups).pass, true);
  assert.equal(judge('A1', sample('My name is.'), leadIn, a1.synonymGroups).pass, false);
  assert.equal(judge('A1', sample('The blight is bright.'), { minSeconds: 0.5,
    phrases: [{ label: 'Confirm direction', any: ['right'] }] }, {}).pass, false);
});

test('a failed response retries the same node and carries the retry after resume', () => {
  const session = new Session(a1, a1.variants[0]);
  session.advanceNpc();
  assert.equal(session.respond(sample('Hi, hello!')).pass, false);
  assert.equal(session.snapshot().node, 'n1');
  const restored = new Session(a1, a1.variants[0], session.snapshot());
  ['My name is Alex.', 'I am from China.', 'Yes, I like it.'].forEach((answer) => {
    assert.equal(restored.respond(sample(answer)).pass, true);
    restored.advanceNpc();
  });
  assert.equal(restored.result, undefined);
  finishFollowUps(restored);
  assert.equal(restored.result.stars, 2);
  assert.equal(restored.result.retries, 1);
  assert.equal(restored.result.responses.length, 6);
});

test('key orders, directions and prices use the affirmed detail after a correction', () => {
  const cases = [
    ['A1_04', 0, "I would not like a latte, please.", 'Could I get a flat white?'],
    ['A1_03', 1, 'I turn left, actually I turn right.', 'Not right, I turn left.'],
    ['A1_03', 1, 'I turn right instead of left.', 'I turn left instead of right.'],
    ['A1_05', 1, 'It is not two dollars.', "It's two bucks."],
    ['A1_05', 1, 'It costs 2.50 dollars.', 'Three dollars. I mean $2.00.'],
  ];
  for (const [id, index, wrong, correct] of cases) {
    const scene = readScene(id);
    const turn = scene.variants[0].dialog.filter(({ speaker }) => speaker === 'player')[index];
    assert.equal(judge('A1', sample(wrong), turn.expect, scene.synonymGroups).pass, false, wrong);
    assert.equal(judge('A1', sample(correct), turn.expect, scene.synonymGroups).pass, true, correct);
  }
});

test('a short recognized beginner answer can pass without lowering advanced minimums', () => {
  const expected = { minSeconds: 0.65, phrases: [{ label: 'Confirm the choice', any: ['yes'] }] };
  assert.equal(judge('A1', sample('Yes.', 0.32), expected, {}).pass, true);
  assert.equal(judge('A2', sample('No.', 0.32), expected, {}).pass, false);
  assert.equal(judge('B2', sample('Yes.', 0.32), expected, {}).pass, false);
});

test('airport saves made before spoken choices resume on their original route', () => {
  const variant = a1.variants[1];
  const game = new Session(a1, variant);
  game.advanceNpc();
  game.respond(sample("I'm Jamie."));
  game.advanceNpc();
  game.respond(sample('No, I am not.'));
  const saved = game.snapshot();
  assert.equal(saved.node, 'n4_other');
  saved.node = saved.path[saved.path.length - 1] = 'n4';
  delete saved.responses.at(-1).alternate;
  assert.deepEqual(new Session(a1, variant, saved).snapshot(), saved);
});

test('both B2 branches remain stable after restoring, with eight judged rounds', () => {
  for (const [duration, branch] of [[4, 'challenge'], [12, 'support']]) {
    let session = new Session(b2, b2.variants[0]);
    session.advanceNpc();
    assert.equal(session.respond(sample('I see your point, but I am concerned about the launch.', duration)).pass, true);
    assert.equal(session.snapshot().node, `n1_${branch}`);
    session = new Session(b2, b2.variants[0], session.snapshot());
    session.advanceNpc();
    assert.equal(session.snapshot().node, `p1_${branch}`);
    ['Because a bug could affect the customer.', 'We could run a pilot before we launch.',
      'If the results are good, we can launch.'].forEach((answer) => {
      assert.equal(session.respond(sample(answer, 4)).pass, true);
      session.advanceNpc();
    });
    assert.equal(session.result, undefined);
    finishFollowUps(session);
    assert.equal(session.result.responses.length, 8);
  }
});

test('invalid checkpoints restart at the variant entry', () => {
  const session = new Session(a1, a1.variants[0]);
  session.advanceNpc();
  const save = session.snapshot();
  assert.equal(new Session(a1, a1.variants[0], { ...save, path: ['n0', 'n5'], node: 'n5' }).snapshot().node, 'n0');
  assert.equal(new Session(a1, a1.variants[0], { ...save, revision: 99 }).snapshot().node, 'n0');
});

test('a fresh variant takes priority, and replays avoid immediate repeats', () => {
  const [first, second] = a1.variants;
  assert.equal(pickVariant(a1.variants, { cleared: { [first.id]: 3 }, lastVariant: first.id }, () => 0), second);
  assert.equal(pickVariant(a1.variants, { cleared: { [first.id]: 3, [second.id]: 2 }, lastVariant: second.id }, () => 0), first);
});

test('official completion persists maximum stars and unlocks the next scene', () => {
  const persisted = new Map();
  const storage = { getItem: (key) => persisted.get(key) ?? null, setItem: (key, value) => persisted.set(key, value) };
  const progress = new Progress(storage);
  const id = a1.variants[0].id;
  progress.complete('A1', 2, 'A1_02_A', 3);
  assert.equal(progress.stars('A1', 2), 0);
  progress.complete('A1', 1, id, 3);
  progress.complete('A1', 1, id, 1);
  assert.equal(new Progress(storage).stars('A1', 1), 3);
  assert.equal(new Progress(storage).unlocked('A1', 2), true);
  assert.equal(new Progress(storage).unlocked('A2', 1), false);
  assert.equal(JSON.parse(persisted.get(STORAGE_KEY)).resume, undefined);
  assert(!persisted.get(STORAGE_KEY).includes('My name is Alex'));
});

test('completion of all twenty scenes unlocks the next level', () => {
  const progress = new Progress({ getItem: () => null, setItem: () => {} });
  for (let id = 1; id <= 20; id++) {
    assert.equal(progress.unlocked('A2', 1), false);
    progress.complete('A1', id, `A1_${String(id).padStart(2, '0')}_A`, 1);
  }
  assert.equal(progress.unlocked('A2', 1), true);
  assert.equal(progress.unlocked('A2', 2), false);
});

test('malformed saved JSON and failing storage leave the session usable', () => {
  const progress = new Progress({
    getItem: () => '{',
    setItem: () => { throw new Error('Storage unavailable'); },
  });
  progress.complete('A1', 1, a1.variants[0].id, 2);
  assert.equal(progress.stars('A1', 1), 2);
  assert.equal(progress.storageFailed, true);
});

test('motion preferences persist and older saves keep the device default', () => {
  const data = new Map();
  const disk = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const progress = new Progress(disk);
  assert.equal(progress.settings.reducedMotion, undefined);
  progress.setSettings({ ...progress.settings, reducedMotion: true });
  const restored = new Progress(disk);
  assert.equal(restored.settings.reducedMotion, true);
  restored.setSettings({ ...restored.settings, reducedMotion: false });
  assert.equal(new Progress(disk).settings.reducedMotion, false);
});
