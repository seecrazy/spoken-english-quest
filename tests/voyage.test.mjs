import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { canLight, canShift, connections, ISLANDS, newIsland, nextStop, readVoyage, voyagePath, voyageReply } from '../assets/scripts/domain/voyage.ts';

test('all six islands can be solved from every reachable combination of landings and controls', () => {
  for (const island of ISLANDS) {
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

test('every keeper uses a packaged voice and accepts the intended spoken meaning', () => {
  const index = JSON.parse(readFileSync('assets/resources/npc-voices.json', 'utf8'));
  for (const { stations } of ISLANDS) for (const station of stations) {
    for (const [turn, item] of station.turns.entries()) {
      assert.ok(index[item.audio], item.audio);
      assert.ok(voyageReply(station, turn, { text: item.example, duration: 3 }), item.example);
      assert.equal(voyageReply(station, turn, { text: item.other, duration: 3 }), false, item.other);
    }
  }
  const [station] = ISLANDS[1].stations;
  assert.ok(voyageReply(station, 0, { text: 'Right, actually I turn left.', duration: 2 }));
  assert.equal(voyageReply(station, 0, { text: 'Not left. I turn right.', duration: 2 }), false);
});

test('voyage restores a moving platform by its saved stop and only trusts finished islands', () => {
  const saves = { version: 1, islands: {
    0: { at: 'light', stops: { ferry: 40 }, seals: ['keeper', 'junk'] },
    1: { at: 'compass', stops: { compass: 1 }, seals: ['bakery'] },
    2: { at: 'invalid', stops: {}, seals: [] },
  }, lit: [0, 1, 2], last: 1 };
  const restored = readVoyage(JSON.stringify(saves));
  assert.deepEqual(restored.islands[0], { at: 'light', stops: { ferry: 0 }, seals: ['keeper'] });
  assert.deepEqual(restored.islands[1], saves.islands[1]);
  assert.equal(restored.islands[2], undefined);
  assert.deepEqual(restored.lit, [0]);
  assert.equal(restored.last, 1);
  assert.deepEqual(readVoyage('corrupt'), readVoyage(null));
});
