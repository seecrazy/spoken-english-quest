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

test('400 stages can be unlocked in order, with 1,160 variants and 5,180 response rounds', () => {
  let rounds = 0;
  let variants = 0;
  const { session } = progress();
  for (const level of LEVELS) {
    for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
      assert.equal(session.unlocked(level, id), true);
      const scene = readScene(level, id);
      for (const variant of scene.variants) {
        variants++;
        rounds += variant.rounds;
        session.complete(level, id, variant.id, 3);
      }
    }
  }
  assert.equal(rounds, 5180);
  assert.equal(variants, 1160);
  assert.deepEqual(session.totals(), { cleared: 400, stars: 1200, variants: 1160, highest: 'C2' });
});

test('all stage variants can walk to the briefing, host, and submission station', () => {
  for (const level of LEVELS) {
    for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
      for (const variant of readScene(level, id).variants) {
        const plan = fieldPlan(variant.theme, variant.id);
        assert.ok(walkable(plan, plan.start));
        let place = plan.start;
        for (const spot of plan.spots) {
          const path = route(plan, place, spot, true);
          assert.ok(path, `${variant.id}: cannot reach ${spot.id}`);
          place = path.at(-1) ?? place;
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
  assert.equal(new Session(scene, scene.variants[0], saved).result?.responses.length, 5);
  const oldBrowser = { ...saved, responses: saved.responses.map((reply) => ({ ...reply, matches: [{}] })) };
  const restored = new Session(scene, scene.variants[0], oldBrowser);
  assert.deepEqual(restored.result?.responses.map(({ matches }) => matches), [[], [], [], [], []]);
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
  debate.advanceNpc();
  assert.equal(debate.result.responses.length, 5);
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
