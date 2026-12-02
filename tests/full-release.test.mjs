import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { contentBundle } from '../assets/scripts/domain/asset-layout.ts';
import { LEVELS, STAGES_PER_LEVEL } from '../assets/scripts/domain/model.ts';
import { fieldPlan } from '../assets/scripts/domain/mission/field.ts';
import { route, walkable } from '../assets/scripts/domain/mission/maps.ts';
import { Progress } from '../assets/scripts/domain/progress.ts';
import { Session } from '../assets/scripts/domain/session.ts';

function readScene(level, id) {
  const group = contentBundle(level, id);
  const root = group ?? 'resources/levels';
  return JSON.parse(readFileSync(new URL(`../assets/${root}/${level}_${String(id).padStart(2, '0')}.json`, import.meta.url), 'utf8'));
}
function progress() {
  const values = new Map();
  const disk = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return { session: new Progress(disk), disk };
}

function completeEveryPath(scene, variant) {
  const pending = [{}];
  const results = [];
  while (pending.length) {
    const { save, choice } = pending.pop();
    let game = new Session(scene, variant, save);
    let steps = 0;
    let chooseSavedBranch = choice;
    while (game.node) {
      const before = game.snapshot();
      const location = `${variant.id}/${before.node}`;
      assert.ok(++steps <= variant.rounds * 2 + 1, `Dialogue did not terminate: ${location}`);
      assert.equal(game.result, undefined, location);
      const node = game.node;
      if (node.speaker === 'npc') {
        game.advanceNpc();
        continue;
      }
      if (before.node === 'followup-p1') {
        assert.equal(game.respond({ text: '', duration: 2 }).pass, false, location);
        assert.equal(game.snapshot().node, before.node, location);
        const resume = JSON.parse(JSON.stringify(game.snapshot()));
        game = new Session(scene, variant, resume);
        assert.deepEqual(game.snapshot(), resume, location);
      }
      const branches = typeof node.onPass !== 'string' && node.onPass.good !== node.onPass.ok ? node.onPass : undefined;
      if (branches && !chooseSavedBranch) pending.push({ save: before, choice: 'ok' });
      if (node.alternate && !chooseSavedBranch) pending.push({ save: before, choice: 'alternate' });
      const alternate = chooseSavedBranch === 'alternate';
      const quality = chooseSavedBranch === 'ok' ? 'ok' : 'good';
      chooseSavedBranch = undefined;
      const verdict = game.respond({
        text: alternate ? node.alternate.example : node.example, duration: Math.max(1.4, node.expect.minSeconds),
        silenceRatio: quality === 'ok' ? 0.31 : 0.1,
      });
      assert.equal(verdict.pass, true, verdict.message ?? location);
      if (alternate) {
        assert.equal(game.snapshot().node, node.alternate.next, location);
        game = new Session(scene, variant, JSON.parse(JSON.stringify(game.snapshot())));
        assert.equal(game.snapshot().node, node.alternate.next, location);
      } else if (branches) assert.equal(game.snapshot().node, branches[quality], location);
    }
    assert.equal(game.result?.responses.length, variant.rounds, variant.id);
    assert.equal(game.result.retries, 1, variant.id);
    assert.equal(game.result.stars, 2, variant.id);
    results.push(game.result);
  }
  return results;
}

test('all 400 stages and every dialogue branch play, retry, resume, score, and unlock in order', () => {
  let rounds = 0, variants = 0, paths = 0;
  const { session, disk } = progress();
  const allowed = { A1: [6], A2: [6, 8], B1: [8], B2: [8], C1: [12, 15], C2: [15] };
  for (const level of LEVELS) {
    for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
      assert.equal(session.unlocked(level, id), true);
      const scene = readScene(level, id);
      for (const variant of scene.variants) {
        assert.ok(allowed[level].includes(variant.rounds), variant.id);
        const results = completeEveryPath(scene, variant);
        paths += results.length;
        variants++;
        rounds += variant.rounds;
        session.complete(level, id, variant.id, results[0].stars);
      }
    }
  }
  assert.equal(rounds, 13840);
  assert.equal(variants, 1160);
  assert.equal(paths, 2122);
  assert.deepEqual(new Progress(disk).totals(), { cleared: 400, stars: 800, variants: 1160, highest: 'C2' });
});

test('all stage variants can walk directly to the host or explore the briefing', () => {
  for (const level of LEVELS) {
    for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
      for (const variant of readScene(level, id).variants) {
        const plan = fieldPlan(variant.theme, variant.id);
        assert.ok(walkable(plan, plan.start));
        for (const spot of plan.spots) {
          const path = route(plan, plan.start, spot, true);
          assert.ok(path, `${variant.id}: cannot reach ${spot.id}`);
        }
      }
    }
  }
});

test('legacy unlocked levels and new three-digit checkpoints survive reload', () => {
  const { disk } = progress();
  const histories = {};
  for (const level of LEVELS.slice(0, 5)) {
    for (let id = 1; id <= 20; id++) histories[`${level}_${id}`] = { cleared: { [`${level}_${String(id).padStart(2, '0')}_A`]: 2 } };
  }
  disk.setItem('eqg_progress_v1', JSON.stringify({ version: 1, histories }));
  const old = new Progress(disk);
  assert.equal(old.unlocked('C2', 1), true);
  assert.equal(old.unlocked('C2', 21), false);
  assert.equal(old.unlocked('B2', 21), true);
  for (let id = 1; id <= 160; id++) old.complete('C2', id, `C2_${String(id).padStart(2, '0')}_B`, 3);
  const migrated = new Progress(disk);
  assert.equal(migrated.stars('C2', 160), 3);
  assert.equal(migrated.unlocked('C2', 161), false);
  assert.equal(migrated.unlocked('C1', 80), false);

  const scene = readScene('C2', 160);
  const field = new Session(scene, scene.variants[0]);
  while (field.node) {
    if (field.node.speaker === 'npc') field.advanceNpc();
    else assert.equal(field.respond({ text: field.node.example, duration: 4 }).pass, true);
  }
  migrated.checkpoint(field.snapshot());
  const saved = new Progress(disk).resume;
  assert.equal(saved.node, null);
  assert.equal(new Session(scene, scene.variants[0], saved).result?.responses.length, 15);
  const oldBrowser = { ...saved, responses: saved.responses.map((reply) => ({ ...reply, matches: [{}] })) };
  const restored = new Session(scene, scene.variants[0], oldBrowser);
  assert.deepEqual(restored.result?.responses.map(({ matches }) => matches), Array.from({ length: 15 }, () => []));
});

test('a revision-one checkpoint keeps its branch and enters the new rounds before delivery', () => {
  const scene = readScene('C2', 160);
  const variant = scene.variants[0];
  const { followUp, ...legacyData } = variant;
  const legacy = new Session({ ...scene, revision: 1 }, { ...legacyData, rounds: 5 });
  legacy.advanceNpc();
  assert.equal(legacy.respond({ text: legacy.node.example, duration: 3 }).quality, 'good');
  const early = legacy.snapshot();
  const resumed = new Session(scene, variant, early).snapshot();
  assert.deepEqual(resumed, { ...early, revision: 2 });

  while (legacy.node) {
    if (legacy.node.speaker === 'npc') legacy.advanceNpc();
    else assert.equal(legacy.respond({ text: legacy.node.example, duration: 4 }).pass, true);
  }
  assert.equal(legacy.result.responses.length, 5);
  const extended = new Session(scene, variant, legacy.snapshot());
  assert.equal(extended.snapshot().responses.length, 5);
  assert.equal(extended.snapshot().node, 'followup-n1');
  assert.equal(extended.result, undefined);
});

test('C1 strong opening reaches an interruptible challenge and C2 requires a complex ending', () => {
  const scene = readScene('C1', 2);
  const session = new Session(scene, scene.variants[0]);
  session.advanceNpc();
  assert.equal(session.respond({ text: 'I think the main issue is interruption.', duration: 3 }).quality, 'good');
  assert.equal(session.node.interruptible, true);
  session.advanceNpc();
  assert.equal(session.respond({ text: session.node.example, duration: 4 }).pass, true);

  const precise = readScene('C2', 1);
  const debate = new Session(precise, precise.variants[0]);
  for (let turn = 0; turn < 4; turn++) {
    debate.advanceNpc();
    assert.equal(debate.respond({ text: debate.node.example, duration: 4 }).pass, true);
  }
  debate.advanceNpc();
  assert.equal(debate.respond({ text: 'We should think about the best decision tomorrow.', duration: 4 }).pass, false);
  assert.equal(debate.respond({ text: debate.node.example, duration: 4 }).pass, true);
  for (;;) {
    debate.advanceNpc();
    if (debate.snapshot().node === 'followup-p10') break;
    assert.equal(debate.respond({ text: debate.node.example, duration: 4 }).pass, true);
  }
  assert.equal(debate.respond({ text: 'I would record the concern about negotiation.', duration: 4 }).pass, false);
  assert.equal(debate.respond({ text: debate.node.example, duration: 4 }).pass, true);
  debate.advanceNpc();
  assert.equal(debate.result.responses.length, 15);
});

test('daily rewards are idempotent and weekly results leave campaign progress untouched', () => {
  const { session, disk } = progress();
  const midday = new Date(2026, 10, 29, 12).getTime();
  assert.equal(session.visit(midday).hints, 1);
  assert.equal(session.visit(midday).hints, 1);
  assert.equal(session.visit(midday + 86400000).streak, 2);
  assert.equal(session.visit(midday + 3 * 86400000).streak, 1);
  assert.equal(session.spendHint(), true);
  session.completeWeekly(10, 3);
  session.completeWeekly(10, 1);
  assert.equal(new Progress(disk).visit(midday).weeklyBest, 3);
  assert.equal(session.totals().cleared, 0);
  session.completeWeekly(11, 2);
  assert.equal(session.visit(midday).weeklyBest, 2);
});
