import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { angleDelta, BASE_FOV, bearing, EYE_HEIGHT, FirstPersonTravel, routeLength, spatialMix, TILE_METRES, tileAt, viewFeedback } from '../assets/scripts/domain/mission/first-person.ts';
import { fieldPlan } from '../assets/scripts/domain/mission/field.ts';
import { distance, MAPS, route, sameTile, walkable } from '../assets/scripts/domain/mission/maps.ts';
import { fieldObjects, missionObjects } from '../assets/scripts/domain/mission/world-props.ts';
import { Progress } from '../assets/scripts/domain/progress.ts';
import { ART, axisBetween, bevelBox, lip, profile } from '../assets/scripts/ui/first-person/forms.ts';
import { Gait, MOTIONS, reachPose, speechPose } from '../assets/scripts/domain/mission/performance.ts';
import { blinkAt, DialogueExpression, EXPRESSION_BLEND, EXPRESSION_HOLD, EXPRESSIONS, expressionFor, glanceAt, HeadMotion } from '../assets/scripts/domain/mission/expression.ts';

const idle = { forward: 0, side: 0, sprint: false };

test('the shared scale keeps four art modules per tile and a four-head character', () => {
  const { unit, person } = ART;
  assert.equal(unit * 4, TILE_METRES);
  assert.equal(person.height / person.head, 4);
  const thirds = [person.noseBase - person.chin, person.brow - person.noseBase, person.hairline - person.brow];
  assert.ok(thirds.every((section) => Math.abs(section - 0.118) < 1e-8));
  assert.ok(person.ankle < person.knee && person.knee < person.hip && person.hip < person.shoulder);
});

test('bevels, hollow rims and branch profiles have physical bounds and outward triangle winding', () => {
  const bevel = bevelBox([1, 2, 0.25], ART.edge);
  const rim = lip(0.24, 0.18, 0.035, 12);
  const branch = profile([[0, 0.10, 0.10], [0.3, 0.08, 0.055], [1, 0.02, 0.021, 0.015]], 'ellipse', 10);
  const [from, to] = [[2, 0, 1], [3, 2, -1]];
  const { length, rotate } = axisBetween(from, to);
  assert.deepEqual(rotate([0, length, 0]), [1, 2, -2]);
  assert.ok(bevel.positions.some((value, i) => i % 3 === 1 && value === 1));
  const radii = rim.positions.filter((_, i) => i % 3 === 0).map((x, i) => Math.hypot(x, rim.positions[i * 3 + 2]));
  assert.ok(Math.abs(Math.min(...radii) - 0.09) < 1e-8);
  assert.ok(Math.abs(Math.max(...radii) - 0.12) < 1e-8);

  for (const mesh of [bevel, rim, branch]) {
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const indices = mesh.indices.slice(i, i + 3).map((index) => index * 3);
      const [a, b, c] = indices.map((index) => mesh.positions.slice(index, index + 3));
      const [x, y, z] = b.map((value, axis) => value - a[axis]);
      const [u, v, w] = c.map((value, axis) => value - a[axis]);
      const [nx, ny, nz] = mesh.normals.slice(indices[0], indices[0] + 3);
      assert.ok((y * w - z * v) * nx + (z * u - x * w) * ny + (x * v - y * u) * nz > 0);
    }
  }
});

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

test('every authored object in all themed layouts and missions has a reachable contact point', () => {
  const catalog = JSON.parse(readFileSync(new URL('../assets/catalog/catalog.json', import.meta.url), 'utf8'));
  const themes = new Set(Object.values(catalog).flatMap((entries) => entries.flatMap(({ themes }) => themes)));
  const areas = Object.entries(MAPS).map(([id, grid]) => ({ id, grid, objects: missionObjects(id) }));
  for (const theme of themes) for (const letter of ['A', 'B', 'C']) {
    const id = theme + '_' + letter, grid = fieldPlan(theme, id);
    areas.push({ id, grid, objects: fieldObjects(theme, grid, id) });
  }
  for (const { id, grid, objects } of areas) {
    assert.ok(grid.spots.length + objects.length >= 10, id);
    assert.equal(new Set(objects.map(({ id }) => id)).size, objects.length, id);
    for (const prop of objects) assert.ok(route(grid, grid.start, prop, true), `${id}: ${prop.title}`);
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

test('movement eases into its stride and settles after releasing the controls', () => {
  const map = { cols: 12, rows: 12, start: { x: 5, y: 8 }, spots: [], blocks: [] };
  const view = new FirstPersonTravel(map, map.start);
  const walking = { forward: 1, side: 0, sprint: false };
  const gait = new Gait();
  const dt = 1 / 60;
  const step = (controls) => view.step(dt, controls, () => {}, assert.fail);
  const first = step(walking);
  assert.ok(first.moved > 0 && first.moved < 0.01);
  assert.ok(gait.update(first.moved, dt, first.drive, false).tilt > 0);
  let last = first, plants = 0;
  for (let i = 0; i < 42; i++) {
    last = step(walking);
    const pose = gait.update(last.moved, dt, last.drive, false);
    if (pose.planted) plants++;
  }
  assert.ok(last.moved > first.moved * 4);
  assert.ok(plants >= 2);
  const braking = step(idle);
  assert.ok(braking.moved > 0 && braking.moved < last.moved);
  for (let i = 0; i < 30; i++) step(idle);
  assert.equal(step(idle).moved, 0);
});

test('reach poses anticipate, hold at the contact frame and settle without overshoot', () => {
  for (const [kind, { contact, end }] of Object.entries(MOTIONS)) {
    assert.equal(reachPose(kind, 0), 0);
    assert.ok(reachPose(kind, contact * 0.27) < 0);
    assert.equal(reachPose(kind, contact), 1);
    assert.equal(reachPose(kind, contact + 0.05), 1);
    assert.ok(reachPose(kind, end - 0.10) < 1);
    assert.equal(reachPose(kind, end), 0);
  }
});

test('the shipped NPC stress timings have spaced mouth beats and one dominant gesture', () => {
  const timings = JSON.parse(readFileSync(new URL('../assets/resources/first-person/voice-motion.json', import.meta.url), 'utf8'));
  let index;
  try { index = JSON.parse(readFileSync(new URL('../assets/resources/npc-voices.json', import.meta.url), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (index) assert.deepEqual(new Set(Object.keys(timings)), new Set(Object.values(index).map((path) => path.split('/')[1])));
  else assert.ok(Object.keys(timings).length > 1700);
  for (const [id, [dominant, beats, pauses]] of Object.entries(timings)) {
    assert.ok(beats.includes(dominant), id);
    assert.ok(beats.every((beat, i) => Number.isInteger(beat) && beat >= 0 && (!i || beat - beats[i - 1] >= 8)), id);
    assert.ok(pauses.every((pause, i) => Number.isInteger(pause) && pause > 0 && (!i || pause > pauses[i - 1])), id);
  }
  const pose = (seconds) => speechPose({ seconds, timing: [25, [10, 25, 44], []] });
  assert.deepEqual(pose(0.66), { mouth: 0, accent: 0 });
  assert.deepEqual(pose(0.40), { mouth: 1, accent: 0 });
  assert.deepEqual(pose(1), { mouth: 1, accent: 1 });
  assert.deepEqual(pose(1.76), { mouth: 1, accent: 0 });
  assert.deepEqual(speechPose(undefined), { mouth: 0, accent: 0 });
});

test('the six acting presets can be selected from the line or an explicit script direction', () => {
  assert.equal(expressionFor('The entrance is down the hall.'), 'calm');
  assert.equal(expressionFor('What would you choose?'), 'curious');
  assert.equal(expressionFor('Hi there! What would you like?'), 'friendly');
  assert.equal(expressionFor('We need to check the evidence.'), 'serious');
  assert.equal(expressionFor('I’m sorry to hear about the delay.'), 'sad');
  assert.equal(expressionFor('Oh! I did not expect that.'), 'surprised');
  assert.equal(expressionFor('Oh! I did not expect that.', 'calm'), 'calm');
  assert.ok(EXPRESSIONS.surprised.width >= 1 && EXPRESSIONS.surprised.jaw < 0.7);
  const { variants } = JSON.parse(readFileSync(new URL('../assets/voice_a1_2/A1_16.json', import.meta.url), 'utf8'));
  assert.deepEqual(variants.map(({ dialog }) => dialog[0].expression), ['sad', 'surprised']);
});

test('expressions blend at a phrase cue and keep the complete expression for 0.8 seconds', () => {
  const acting = new DialogueExpression();
  const friendly = { id: 1, duration: 2, emotion: 'friendly', seconds: 0.04, timing: [35, [8, 35], [22]] };
  const question = { ...friendly, id: 2, emotion: 'curious' };
  assert.deepEqual(acting.update(0, friendly), EXPRESSIONS.calm);
  const half = acting.update(EXPRESSION_BLEND / 2, friendly);
  assert.ok(half.corner > 0 && half.corner < EXPRESSIONS.friendly.corner);
  assert.deepEqual(acting.update(EXPRESSION_BLEND, friendly), EXPRESSIONS.friendly);
  const holdEnds = EXPRESSION_BLEND + EXPRESSION_HOLD;
  assert.deepEqual(acting.update(holdEnds - 0.001, question), EXPRESSIONS.friendly);
  acting.update(holdEnds + 0.01, { ...question, seconds: 0.58 });
  assert.equal(acting.emotion, 'friendly');
  acting.update(holdEnds + 0.31, { ...question, seconds: 0.86 });
  assert.equal(acting.emotion, 'curious');
});

test('mild surprise settles on a pause without re-triggering the same recording', () => {
  const acting = new DialogueExpression();
  const surprise = { id: 3, duration: 3, emotion: 'surprised', seconds: 0.04, timing: [25, [25, 48], [37]] };
  acting.update(0, surprise);
  acting.update(1.17, { ...surprise, seconds: 1.17 });
  assert.equal(acting.emotion, 'surprised');
  acting.update(1.43, { ...surprise, seconds: 1.43 });
  assert.equal(acting.emotion, 'calm');
  acting.update(2.85, { ...surprise, seconds: 2.93 });
  assert.equal(acting.emotion, 'calm');
});

test('neck turns ease toward limited angles and natural blinks are spaced three to four seconds apart', () => {
  const neck = new HeadMotion(), goal = { yaw: 80, pitch: -40, roll: 45 };
  assert.deepEqual(neck.update(0, goal), { yaw: 0, pitch: 0, roll: 0 });
  assert.ok(neck.update(0.05, goal).yaw < 1);
  assert.ok(neck.update(0.29, goal).yaw < 25);
  assert.deepEqual(neck.update(0.7, goal), { yaw: 25, pitch: -15, roll: 12 });
  const blinks = [];
  let closed = false;
  for (let i = 0; i < 2400; i++) {
    const at = i * 0.01, next = blinkAt(at, 1) > 0.85;
    if (next && !closed) blinks.push(at);
    closed = next;
  }
  assert.ok(blinks.length >= 6);
  assert.ok(blinks.slice(1).every((at, i) => at - blinks[i] >= 3 && at - blinks[i] <= 4));
  assert.equal(glanceAt(6.7, 0, { id: 1, duration: 3, emotion: 'calm', seconds: 1 }), 0);
  assert.ok(glanceAt(6.7, 0) > 0.9);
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

test('guidance looks into bends while following the same collision-safe segments', () => {
  const target = { x: 4, y: 3 };
  const start = { x: 2, y: 3 };
  const map = { cols: 7, rows: 7, spots: [target], blocks: [{ x: 3, y: 3, w: 1, h: 1 }] };
  for (const reduced of [false, true]) {
    const travel = new FirstPersonTravel(map, start, { x: 2, y: 4 });
    assert.ok(travel.guide(target));
    const passed = [];
    let arrival;
    let cornerLook = 0;
    let exitSpeed = 0;
    for (let frame = 0; frame < 300 && !arrival; frame++) {
      const approaching = travel.nextWaypoint?.x === 2 && travel.position.y > 3.75;
      const step = travel.step(1 / 60, idle, (tile) => passed.push(tile), (spot) => { arrival = spot; }, reduced);
      if (approaching && travel.position.y < 4) {
        assert.equal(travel.position.x, 2);
        cornerLook = Math.max(cornerLook, Math.abs(angleDelta(180, travel.yaw)));
      }
      if (travel.position.x > 2 && travel.position.x < 2.1) exitSpeed = Math.max(exitSpeed, step.moved * 60);
    }
    assert.deepEqual(passed, [{ x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 }]);
    assert.equal(arrival, target);
    if (reduced) assert.equal(cornerLook, 0);
    else {
      assert.ok(cornerLook > 19 && cornerLook <= 32, `Look-ahead: ${cornerLook}°`);
      assert.ok(exitSpeed > 1.1, `Corner exit speed: ${exitSpeed} tiles/s`);
    }
  }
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
