import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { angleDelta, BASE_FOV, bearing, EYE_HEIGHT, FirstPersonTravel, routeLength, spatialMix, TILE_METRES, tileAt, viewFeedback } from '../assets/scripts/domain/mission/first-person.ts';
import { fieldPlan } from '../assets/scripts/domain/mission/field.ts';
import { distance, MAPS, sameTile, walkable } from '../assets/scripts/domain/mission/maps.ts';
import { Progress } from '../assets/scripts/domain/progress.ts';

const idle = { forward: 0, side: 0, sprint: false };

test('first-person guidance can interact with every point across the venue layouts and all seven missions', () => {
  const catalog = JSON.parse(readFileSync(new URL('../assets/catalog/catalog.json', import.meta.url), 'utf8'));
  const themes = new Set(Object.values(catalog).flatMap((entries) => entries.flatMap(({ themes }) => themes)));
  const stages = [...themes].flatMap((theme) => ['A', 'B', 'C'].map((variant) => fieldPlan(theme, 'scene_' + variant)));
  for (const map of [...stages, ...Object.values(MAPS)]) {
    const view = new FirstPersonTravel(map, map.start);
    for (const spot of map.spots) {
      let from = tileAt(view.position);
      let reached;
      assert.equal(view.guide(spot), true, spot.id);
      for (let i = 0; i < 1200 && view.guided; i++) {
        view.step(1 / 60, idle, (tile) => {
          assert.ok(walkable(map, tile));
          assert.equal(distance(from, tile), 1);
          from = tile;
        }, (target) => { reached = target; }, true);
      }
      assert.equal(reached, spot, spot.id);
      assert.equal(view.focus(map.spots), spot, spot.id);
    }
  }
});

test('manual movement stops at furniture and movement overrides a route', () => {
  const map = { cols: 7, rows: 7, start: { x: 2, y: 3 }, spots: [{ x: 4, y: 4 }], blocks: [{ x: 3, y: 3, w: 1, h: 1 }] };
  const view = new FirstPersonTravel(map, map.start);
  assert.equal(view.guide(map.spots[0]), true);
  const walked = [];
  for (let i = 0; i < 80; i++) view.step(1 / 60, { forward: 0, side: 1, sprint: true }, (tile) => walked.push(tile), assert.fail);
  assert.equal(view.guided, false);
  assert.equal(walked.length, 0);
  assert.ok(sameTile(tileAt(view.position), map.start));
  assert.ok(view.position.x <= 2.32);
  assert.equal(view.focus(map.spots), undefined);
});

test('guidance measures the walk around furniture and turns before stepping', () => {
  const target = { x: 4, y: 3 };
  const map = { cols: 7, rows: 7, start: { x: 2, y: 3 }, spots: [target], blocks: [{ x: 3, y: 3, w: 1, h: 1 }] };
  const view = new FirstPersonTravel(map, map.start);
  const path = view.pathTo(target);
  assert.deepEqual(path, [{ x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 }]);
  assert.equal(view.pathTo(target), path);
  assert.equal(routeLength(view.position, path), 3 * TILE_METRES);
  assert.equal(view.guide(target), true);
  assert.equal(view.guidedTarget, target);
  assert.equal(view.nextWaypoint, path[0]);
  view.yaw = bearing(view.position, path[0]) + 180;
  assert.equal(view.step(1 / 60, idle, assert.fail, assert.fail).moved, 0);
  view.stop();
  assert.equal(view.guidedTarget, undefined);
  assert.deepEqual(view.waypoints, []);
  assert.equal(path.length, 3);
});

test('focus follows the rendered aim and wraps after repeated full turns', () => {
  const target = { x: 3, y: 2 };
  const start = { x: 2, y: 2 };
  const view = new FirstPersonTravel({ cols: 6, rows: 6, blocks: [], spots: [target] }, start, target);
  assert.equal(view.focus([target]), target);
  assert.equal(view.focus([target], { yaw: 0, pitch: 0 }), undefined);
  assert.equal(view.focus([target], { yaw: 1170, pitch: 0 }), target);
  assert.equal(angleDelta(1090, 0), -10);
});

test('camera feedback stays within the FOV range, and reduced motion fixes eye height', () => {
  assert.equal(viewFeedback(1, 1, 1, true, 0, false).fov, 74);
  assert.equal(viewFeedback(1, 1, 0, false, 1, false).fov, 68);
  assert.deepEqual(viewFeedback(1, 1, 1, true, 1, true), { eye: EYE_HEIGHT, lateral: 0, fov: BASE_FOV });
});

test('spatial sound follows rotation and fades with distance', () => {
  const at = { x: 0, y: 0 }, source = { x: 2, y: 0 };
  assert.ok(spatialMix(at, 0, source).pan > 0.8);
  assert.ok(spatialMix(at, 180, source).pan < -0.8);
  assert.ok(spatialMix(at, 0, source).gain > spatialMix(at, 0, { x: 6, y: 0 }).gain);
});

test('view and sensitivity preferences survive a settings reload', () => {
  let saved = JSON.stringify({ version: 2, histories: {}, settings: { sound: true, recordMode: 'hold' } });
  const disk = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  const profile = new Progress(disk);
  assert.equal(profile.settings.presentation, undefined);
  profile.setSettings({ ...profile.settings, presentation: 'overview', lookSensitivity: 'slow', reducedMotion: true });
  const next = new Progress(disk);
  assert.equal(next.settings.presentation, 'overview');
  assert.equal(next.settings.lookSensitivity, 'slow');
  assert.equal(next.settings.reducedMotion, true);
});
