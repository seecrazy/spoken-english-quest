import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { contentBundle } from '../assets/scripts/domain/asset-layout.ts';
import { LEVELS, ROUND_LIMIT, STAGES_PER_LEVEL } from '../assets/scripts/domain/model.ts';
import { Session } from '../assets/scripts/domain/session.ts';
import { canLight, canShift, connections, ISLANDS, newIsland, nextStop, practiceIsland, readIsland, readVoyage, voyagePath } from '../assets/scripts/domain/voyage.ts';

function readScene(level, id) {
  const bundle = contentBundle(level, id) ?? 'resources/levels';
  return JSON.parse(readFileSync(new URL(`../assets/${bundle}/${level}_${String(id).padStart(2, '0')}.json`, import.meta.url), 'utf8'));
}

test('all campaign and practice layouts can be solved from every reachable combination of landings and controls', () => {
  const practice = LEVELS.map((level) => {
    const scene = readScene(level, 1);
    return practiceIsland(scene, scene.variants[0]);
  });
  for (const island of [...ISLANDS, ...practice]) {
    const controls = island.mechanisms.map(({ id }) => id);
    const key = (state) => [state.at, ...controls.map((id) => state.stops[id] ?? 0), ...[...state.seals].sort()].join('|');
    const todo = [newIsland()];
    const seen = new Map([[key(todo[0]), []]]);
    const lit = [];
    for (let i = 0; i < todo.length; i++) {
      const state = todo[i];
      const from = key(state);
      if (canLight(island, state)) lit.push(from);
      const destinations = connections(island, state).flatMap(([a, b]) =>
        a === state.at ? [b] : b === state.at ? [a] : []);
      const station = island.stations.find(({ at }) => at === state.at && !state.seals.includes(at));
      const moves = destinations.map((at) => {
        assert.deepEqual(voyagePath(island, state, at), [at], island.title);
        return { ...state, at };
      });
      if (station) moves.push({ ...state, seals: [...state.seals, station.at] });
      for (const mechanism of island.mechanisms) if (canShift(mechanism, state)) {
        for (const direction of [-1, 1]) {
          moves.push({ ...state, stops: { ...state.stops, [mechanism.id]: nextStop(mechanism, state, direction) } });
        }
      }
      for (const next of moves) {
        const to = key(next);
        if (!seen.has(to)) { todo.push(next); seen.set(to, []); }
        seen.get(to).push(from);
      }
    }
    assert.ok(lit.length > 0, island.title);
    const wins = new Set(lit);
    for (let i = 0; i < lit.length; i++) for (const neighbor of seen.get(lit[i])) {
      if (!wins.has(neighbor)) { wins.add(neighbor); lit.push(neighbor); }
    }
    assert.equal(wins.size, todo.length, `A legal move must never strand the player in ${island.title}`);
  }
});

test('the passenger stays on the ferry while the far quay becomes reachable', () => {
  const island = ISLANDS[0];
  const [ferry] = island.mechanisms;
  const before = { at: 'ferry', stops: {}, seals: ['keeper'] };
  assert.equal(voyagePath(island, before, 'landing'), undefined);
  assert.ok(canShift(ferry, before));
  const after = { ...before, stops: { ferry: nextStop(ferry, before, 1) } };
  assert.deepEqual(voyagePath(island, after, 'light'), ['landing', 'light']);
  assert.equal(voyagePath(island, { ...after, seals: [] }, 'light'), undefined);
});

test('the seven keepers play the complete source conversations before earning their seals', () => {
  let turns = 0;
  for (const { stations } of ISLANDS) for (const station of stations) {
    const { level, id, variant: name } = station.lesson;
    const scene = readScene(level, id);
    const variant = scene.variants.find(({ id }) => id === name);
    assert.equal(variant.character, station.speaker);
    const session = new Session(scene, variant);
    while (session.node) {
      assert.equal(session.result, undefined);
      const node = session.node;
      if (node.speaker === 'npc') session.advanceNpc();
      else assert.ok(session.respond({ text: node.example, duration: ROUND_LIMIT[level] }).pass, name);
    }
    assert.equal(session.result.responses.length, variant.rounds);
    turns += variant.rounds;
  }
  assert.equal(turns, 44);
});

test('all 1,160 stage variants resolve to the same complete original dialogue in island practice', () => {
  let count = 0;
  for (const level of LEVELS) for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
    const scene = readScene(level, id);
    for (const variant of scene.variants) {
      const island = practiceIsland(scene, variant);
      const [station] = island.stations;
      assert.equal(island.stations.length, 1);
      assert.deepEqual(station.lesson, { level, id, variant: variant.id });
      assert.equal(station.speaker, variant.character);
      assert.equal(island.terraces.find(({ id }) => id === station.at).name, variant.location);
      assert.ok(island.passages.every(({ seal }) => !seal || seal === station.at));
      count++;
    }
  }
  assert.equal(count, 1160);
});

test('an island restores the exact dialogue node and accepted replies after reloading', () => {
  const scene = readScene('A1', 1);
  const [variant] = scene.variants;
  const island = practiceIsland(scene, variant);
  const session = new Session(scene, variant);
  session.advanceNpc();
  session.respond({ text: 'My name is Jamie.', duration: 2 });
  session.advanceNpc();
  const checkpoint = session.snapshot();
  const state = { ...newIsland(), at: 'keeper', dialogue: { keeper: checkpoint } };
  const restored = readIsland(island, JSON.parse(JSON.stringify(state)));
  assert.deepEqual(new Session(scene, variant, restored.dialogue.keeper).snapshot(), checkpoint);
  assert.equal(voyagePath(island, { ...restored, at: 'landing' }, 'light'), undefined);
});

test('voyage preserves legacy lit islands and reopens unfinished short dialogues', () => {
  const saves = { version: 1, islands: {
    0: { at: 'light', stops: { ferry: 40 }, seals: ['keeper', 'junk'] },
    1: { at: 'compass', stops: { compass: 1 }, seals: ['bakery'] },
    2: { at: 'invalid', stops: {}, seals: [] },
  }, lit: [0, 1, 2], last: 1 };
  const restored = readVoyage(JSON.stringify(saves));
  assert.deepEqual(restored.islands[0], { at: 'light', stops: { ferry: 0 }, seals: ['keeper'] });
  assert.deepEqual(restored.islands[1], newIsland());
  assert.equal(restored.version, 2);
  assert.equal(restored.islands[2], undefined);
  assert.deepEqual(restored.lit, [0]);
  assert.equal(restored.last, 1);
  const replay = readVoyage(JSON.stringify({ ...restored, replays: { 0: { at: 'keeper', stops: {}, seals: [] } } }));
  assert.equal(replay.replays[0].at, 'keeper');
  assert.deepEqual(replay.lit, [0]);
  assert.deepEqual(readVoyage('corrupt'), readVoyage(null));
});
