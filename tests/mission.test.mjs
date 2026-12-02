import assert from 'node:assert/strict';
import test from 'node:test';
import { MAPS, distance, walkable } from '../assets/scripts/domain/mission/maps.ts';
import { MissionSession, MissionStore, missionIds } from '../assets/scripts/domain/mission/session.ts';
import { Progress } from '../assets/scripts/domain/progress.ts';
import { missionReading, takeMissionObject } from '../assets/scripts/domain/mission/object-readings.ts';
import { missionObjects } from '../assets/scripts/domain/mission/world-props.ts';
import { meetingDecision } from '../assets/scripts/domain/mission/meeting.ts';

function standAt(session, target) {
  session.clearInteraction();
  const hotspot = session.map.spots.find((spot) => spot.id === target);
  const path = session.path(hotspot, true);
  assert.ok(path, `can reach ${target}`);
  path.forEach((tile) => {
    assert.ok(walkable(session.map, tile));
    assert.equal(distance(tile, session.position), 1);
    session.move(tile);
  });
  assert.equal(distance(session.position, hotspot), 1);
  assert.equal(session.interact(target), true);
}

function say(session, speech) {
  const token = session.ticket();
  assert.notEqual(token, undefined);
  assert.ok(session.respond(token, speech), speech);
  return token;
}

function disk() {
  const cache = new Map();
  return { getItem: (key) => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) };
}

test('all map interactions can be reached by walking around walls and furniture', () => {
  for (const id of Object.keys(MAPS)) {
    const session = new MissionSession(id, 'practice');
    assert.ok(walkable(session.map, session.position));
    assert.equal(session.path({ x: 0, y: 0 }), null);
    session.map.spots.forEach(({ id: target }) => standAt(session, target));
  }
});

test('the visible Example can drive each of the seven speaking missions to completion', () => {
  function example(session) {
    assert.ok(session.acceptsSpeech(), `${session.id}/${session.target}`);
    const cue = session.guidance()[0];
    assert.ok(cue?.label.trim() && cue?.speech.trim(), `${session.id}/${session.target}`);
    say(session, cue.speech);
  }

  for (const id of ['cafe', 'airport']) {
    const session = new MissionSession(id, 'practice');
    standAt(session, 'counter');
    example(session);
    example(session);
    assert.equal(session.tick(1450), true);
    standAt(session, 'pickup');
    example(session);
    assert.equal(session.interact('pickup', true), true);
    standAt(session, 'friend');
    assert.equal(session.interact('friend', true), true);
    assert.ok(session.stars, id);
  }

  for (const id of ['street', 'mall']) {
    const session = new MissionSession(id, 'practice');
    if (id === 'street') standAt(session, 'roadworks');
    standAt(session, 'guide');
    for (let step = 0; step < 3; step++) example(session);
    const landmark = id === 'street' ? 'detour' : 'landmark';
    standAt(session, landmark);
    assert.equal(session.interact(landmark, true), true);
    standAt(session, 'destination');
    assert.equal(session.interact('destination', true), true);
    assert.ok(session.stars, id);
  }

  for (const id of ['store', 'market']) {
    const session = new MissionSession(id, 'practice');
    standAt(session, 'shelf');
    standAt(session, 'vendor');
    for (let step = 0; step < 3; step++) example(session);
    assert.equal(session.world.stage, 'pay', id);
    assert.equal(session.interact('vendor', true), true);
    standAt(session, 'bag');
    assert.equal(session.interact('bag', true), true);
    assert.ok(session.stars, id);
  }

  const session = new MissionSession('meeting', 'practice');
  standAt(session, 'board');
  example(session);
  standAt(session, 'support');
  example(session);
  standAt(session, 'comms');
  example(session);
  standAt(session, 'lead');
  example(session);
  assert.equal(session.world.review, 'Wednesday');
  example(session);
  assert.ok(session.stars);
});

test('a wrong coffee remains in hand, then a correction replaces its ticket and only correct handoff clears', () => {
  const s = new MissionSession('cafe', 'official');
  standAt(s, 'counter');
  say(s, 'Could I get a small hot latte?');
  assert.equal(s.world.ticket, undefined);
  assert.equal(s.world.draft.temp, 'hot');
  const first = say(s, 'Yes, please.');
  assert.equal(s.respond(first, 'Yes, please.'), false);
  assert.equal(s.world.ticket.number, 12);
  assert.equal(s.tick(1300), false);
  standAt(s, 'pickup');
  assert.equal(s.ticket(), undefined, 'unbrewed drink cannot be claimed');
  assert.equal(s.tick(150), true);
  say(s, 'My order number is 99.');
  assert.equal(s.world.ticket.phase, 'ready');
  say(s, 'I am here for order twelve, the hot latte.');
  assert.equal(s.world.ticket.phase, 'claimed');
  assert.equal(s.stars, undefined);
  assert.equal(s.interact('pickup', true), true);
  assert.equal(s.world.ticket.phase, 'carried');
  standAt(s, 'friend');
  assert.equal(s.world.ticket.phase, 'carried');
  assert.equal(s.interact('friend', true), true);
  assert.equal(s.stars, undefined);
  assert.equal(s.world.ticket.phase, 'carried');
  standAt(s, 'counter');
  say(s, 'Sorry, I meant iced.');
  assert.equal(s.world.ticket.number, 12);
  say(s, 'Yes, please.');
  assert.equal(s.world.ticket.number, 13);
  assert.equal(s.world.ticket.phase, 'brewing');
  s.tick(2000);
  standAt(s, 'pickup');
  say(s, 'Order thirteen, the iced latte.');
  s.interact('pickup', true);
  standAt(s, 'friend');
  s.interact('friend', true);
  assert.equal(s.stars, 3);
});

test('receipt, queue and spare coffee reflect the same order, and a spoken correction recovers a wrong pickup', () => {
  const s = new MissionSession('cafe', 'official');
  const objects = missionObjects('cafe');
  const read = (id) => missionReading(s, objects.find((prop) => prop.id === `object:${id}`), true);
  assert.match(read('receipt').lines.join(' '), /after you confirm/);
  standAt(s, 'counter');
  say(s, 'Do you have oat milk?');
  assert.equal(s.reply.line, read('specials').lines[0]);
  assert.deepEqual(s.world.draft, {});
  say(s, 'A small iced latte, please.');
  say(s, 'Yes, please.');
  assert.match(read('receipt').lines[0], /#12/);
  assert.match(read('queue').lines[0], /Preparing/);
  s.tick(2000);
  assert.match(read('queue').lines[0], /Ready/);
  standAt(s, 'pickup');
  say(s, 'Order twelve, the iced latte.');
  const other = objects.find((prop) => prop.id === 'object:other-cup');
  s.path(other, true).forEach((tile) => s.move(tile));
  assert.match(read('other-cup').lines[0], /hot latte/);
  assert.ok(takeMissionObject(s, other.id));
  assert.equal(s.world.otherCup, true);
  const restored = new MissionSession('cafe', 'official', s.snapshot());
  standAt(restored, 'friend');
  restored.interact('friend', true);
  assert.equal(restored.stars, undefined);
  standAt(restored, 'counter');
  say(restored, 'Sorry, I ordered it hot.');
  assert.equal(restored.world.otherCup, true);
  say(restored, 'Sorry, I ordered it iced.');
  assert.equal(restored.world.otherCup, undefined);
  assert.equal(restored.world.ticket.number, 12);
  standAt(restored, 'pickup');
  say(restored, 'Order twelve, the iced latte.');
  restored.interact('pickup', true);
  standAt(restored, 'friend');
  restored.interact('friend', true);
  assert.equal(restored.stars, 3);
});

test('meeting evidence feeds spoken approvals, while the directory keeps navigation dialogue gated', () => {
  const m = new MissionSession('meeting', 'practice');
  const read = (s, id) => missionReading(s, missionObjects(s.id).find((prop) => prop.id === `object:${id}`), true);
  assert.match(read(m, 'staffing').lines.join(' '), /12 tickets/);
  assert.match(read(m, 'calendar').lines[0], /36 tickets/);
  read(m, 'client');
  assert.equal(m.world.supports, false);
  assert.equal(m.world.announces, false);
  standAt(m, 'board');
  say(m, 'A full launch needs thirty tickets; however, a small pilot on Friday only needs eight tickets.');
  assert.match(read(m, 'projector').lines.join(' '), /Pilot · Fri/);
  assert.equal(m.world.supports, true);
  say(m, 'We will send customers a progress update on Friday.');
  standAt(m, 'lead');
  say(m, 'Please confirm the plan.');
  assert.ok(m.stars);
  const s = new MissionSession('street', 'practice');
  assert.match(read(s, 'directory').lines.join(' '), /Library.*Flower Shop/);
  assert.equal(s.world.stage, 'ask');
  standAt(s, 'destination');
  s.interact('destination', true);
  assert.equal(s.stars, undefined);
});

test('an ambiguous order is clarified and a late recognition cannot change another station', () => {
  const s = new MissionSession('cafe', 'official');
  standAt(s, 'counter');
  say(s, 'Latte, please.');
  say(s, 'Small, please.');
  say(s, 'Hot or iced.');
  assert.equal(s.world.draft.temp, undefined);
  say(s, 'Hot. Actually, iced.');
  assert.equal(s.world.draft.temp, 'iced');
  const stale = s.ticket();
  standAt(s, 'menu');
  assert.equal(s.respond(stale, 'Yes, please.'), false);
  standAt(s, 'counter');
  say(s, 'Not iced.');
  assert.equal(s.world.draft.temp, undefined);
  assert.equal(s.world.ticket, undefined);
});

for (const reply of ['Yes, a small iced latte.', 'A small iced latte, please.', 'That’s correct.']) {
  test(`coffee confirmation accepts ${reply}`, () => {
    const s = new MissionSession('cafe', 'official');
    standAt(s, 'counter');
    say(s, 'A small iced latte, please.');
    assert.equal(s.world.ticket, undefined);
    say(s, reply);
    assert.equal(s.world.ticket?.phase, 'brewing');
  });
}

test('confirmation preserves a changed draft and pickup accepts a short order number', () => {
  const s = new MissionSession('cafe', 'official');
  standAt(s, 'counter');
  say(s, 'A small hot latte, please.');
  say(s, 'Yes, a small iced latte.');
  assert.equal(s.world.draft.temp, 'iced');
  assert.equal(s.world.ticket, undefined);
  say(s, 'Yes, please.');
  s.tick(1450);
  standAt(s, 'pickup');
  say(s, 'Yes.');
  assert.equal(s.world.ticket.phase, 'ready');
  assert.match(s.reply.note, /Order 12, please/);
  say(s, 'Is it order twelve or thirteen?');
  assert.equal(s.world.ticket.phase, 'ready');
  say(s, 'Not twelve.');
  assert.equal(s.world.ticket.phase, 'ready');
  say(s, 'Twelve, please.');
  assert.equal(s.world.ticket.phase, 'claimed');
});

test('airport saves and restores a half-finished order and preserves practice versus formal scores', () => {
  const storage = disk();
  let store = new MissionStore(storage);
  let s = new MissionSession('airport', 'practice');
  standAt(s, 'counter');
  say(s, 'I would like a medium hot americano.');
  s.useHint();
  say(s, 'Yes.');
  s.tick(525);
  store.write(s);
  store = new MissionStore(storage);
  s = new MissionSession('airport', 'practice', store.resume('airport', 'practice'));
  assert.equal(s.brewMs, 925);
  assert.deepEqual(s.world.ticket.order, { drink:'americano',size:'medium',temp:'hot' });
  assert.equal(s.tick(925), true);
  standAt(s, 'pickup');
  say(s, 'Order 12, the hot americano.');
  s.interact('pickup', true);
  store.write(s);
  s = new MissionSession('airport', 'practice', store.resume('airport', 'practice'));
  standAt(s, 'friend');
  s.interact('friend', true);
  store.write(s);
  assert.equal(store.best('airport', 'practice'), 2);
  assert.equal(store.best('airport', 'official'), undefined);
  assert.equal(store.resume('airport', 'practice'), undefined);
});

test('a malformed mission snapshot starts a new game', () => {
  const storage = disk();
  const s = new MissionSession('cafe', 'practice');
  const invalid = { ...s.snapshot(), world: { kind: 'coffee' } };
  storage.setItem('eqg_tasks_v1', JSON.stringify({ 'cafe/practice': { state: invalid } }));
  assert.equal(new MissionStore(storage).resume('cafe', 'practice'), undefined);
  assert.deepEqual(new MissionSession('cafe', 'practice', invalid).world, s.world);
});

test('pre-microphone practice saves cannot skip spoken mission steps', () => {
  const storage = disk();
  const practice = new MissionSession('cafe', 'practice');
  const official = new MissionSession('airport', 'official');
  storage.setItem('eqg_tasks_v1', JSON.stringify({
    'cafe/practice': { best: 2, state: practice.snapshot() },
    'airport/official': { state: official.snapshot() },
  }));
  const store = new MissionStore(storage);
  assert.equal(store.resume('cafe', 'practice'), undefined);
  assert.equal(store.best('cafe', 'practice'), undefined);
  assert.deepEqual(store.resume('airport', 'official'), official.snapshot());
  store.write(practice);
  assert.deepEqual(new MissionStore(storage).resume('cafe', 'practice'), practice.snapshot());
});

for (const plan of ['pilot-friday','full-tuesday']) {
  test(`meeting can sign ${plan} after evidence, approval, and Friday update`, () => {
    const s = new MissionSession('meeting', 'official');
    standAt(s, 'board');
    say(s, 'We could run a full launch on Friday.');
    assert.equal(s.world.supports, false);
    if (plan === 'pilot-friday') {
      say(s, 'We could pilot on Friday using eight tickets.');
      assert.equal(s.world.supports, false, 'evidence is needed');
      standAt(s, 'support');
      say(s, 'The pilot would bring thirty tickets.');
      assert.equal(s.world.supports, false);
      say(s, 'A full launch brings thirty; however, a Friday pilot is only eight tickets.');
    } else {
      standAt(s, 'lead');
      say(s, 'Instead, we should launch on Tuesday when extra staff can handle thirty-six tickets.');
    }
    assert.equal(s.world.plan, plan);
    assert.equal(s.world.supports, true);
    standAt(s, 'lead');
    say(s, 'Please confirm the plan.');
    assert.equal(s.stars, undefined);
    standAt(s, 'comms');
    say(s, "We won't send a progress update to customers on Friday.");
    assert.equal(s.world.announces, false);
    say(s, 'We will send customers a progress update on Friday.');
    standAt(s, 'lead');
    say(s, 'We should review on Wednesday.');
    assert.equal(s.world.review, 'Wednesday');
    say(s, 'Please confirm the plan.');
    assert.equal(s.world.signed, true);
    assert.equal(s.stars, plan === 'pilot-friday' ? 3 : 2);
  });
}

test('formal task clears unlock the next scene without changing historical dialogue stars', () => {
  const storage = disk();
  const progress = new Progress(storage);
  progress.completeMission('A1',4);
  assert.equal(progress.unlocked('A1',5), false);
  for (let id = 1; id <= 3; id++) progress.complete('A1',id,`A1_0${id}_A`,2);
  progress.completeMission('A1',4);
  const saved = new Progress(storage);
  assert.equal(saved.unlocked('A1',5), true);
  assert.equal(saved.stars('A1',4), 0);
  assert.equal(saved.stars('A1',3), 2);
});

test('A1 map tasks appear under the intended dialogue scenes', () => {
  assert.deepEqual(missionIds('A1', 3), ['street', 'mall']);
  assert.deepEqual(missionIds('A1', 4), ['cafe', 'airport']);
  assert.deepEqual(missionIds('A1', 5), ['store', 'market']);
  assert.deepEqual(missionIds('B2', 1), ['meeting']);
  assert.deepEqual(missionIds('A2', 3), []);
});

for (const [id, place, correct, wrong] of [['street', 'library', 'left', 'right'], ['mall', 'exit', 'right', 'left']]) {
  test(`${id} requires spoken directions, a landmark, and arrival on foot`, () => {
    let s = new MissionSession(id, 'official');
    if (id === 'street') {
      const saved = s.snapshot();
      delete saved.world.works;
      s = new MissionSession(id, 'official', saved);
    }
    standAt(s, 'destination');
    s.interact('destination', true);
    assert.equal(s.stars, undefined);
    standAt(s, 'guide');
    say(s, 'Where is the museum?');
    assert.equal(s.world.stage, 'ask');
    say(s, `Excuse me, where is the ${place}?`);
    say(s, `Turn ${wrong}.`);
    assert.equal(s.world.stage, 'turn');
    say(s, `Turn ${correct} or ${wrong}.`);
    assert.equal(s.world.stage, 'turn');
    say(s, `I turn ${wrong}. Actually, I turn ${correct}.`);
    say(s, 'Could you repeat that, please?');
    assert.equal(s.world.stage, 'close');
    say(s, 'Thank you.');
    if (id === 'street') {
      standAt(s, 'detour');
      assert.equal(s.world.stage, 'landmark');
    }
    assert.equal(s.interact('landmark', true), false);
    standAt(s, 'landmark');
    s.interact('landmark', true);
    assert.equal(s.world.stage, 'destination');
    assert.equal(s.stars, undefined);
    s = new MissionSession(id, 'official', s.snapshot());
    standAt(s, 'destination');
    s.interact('destination', true);
    assert.equal(s.stars, id === 'street' ? 1 : 3);
  });
}

test('street works require the notice, retain a partial spoken route on resume, and unlock the flower shop route', () => {
  let session = new MissionSession('street', 'official');
  const notice = session.map.spots.find((spot) => spot.id === 'roadworks');
  assert.equal(walkable(session.map, notice), false);
  standAt(session, 'guide');
  assert.equal(session.acceptsSpeech(), false);
  standAt(session, 'roadworks');
  standAt(session, 'guide');
  say(session, 'Do you know the way to the library?');
  assert.match(session.reply.line, /lane by the bakery is closed/);
  say(session, 'That is right. I pass the florist.');
  assert.equal(session.world.stage, 'turn');
  assert.equal(session.world.works.turned, undefined);
  assert.equal(session.world.works.namedShop, true);
  session = new MissionSession('street', 'official', session.snapshot());
  standAt(session, 'guide');
  say(session, 'I take a right.');
  assert.equal(session.world.stage, 'close');
  say(session, 'Got it, thanks!');
  standAt(session, 'landmark');
  session.interact('landmark', true);
  assert.equal(session.world.stage, 'landmark');
  standAt(session, 'detour');
  session.interact('detour', true);
  standAt(session, 'destination');
  session.interact('destination', true);
  assert.ok(session.stars);
});

test('the cafe holds a partial order and asks only for its missing size', () => {
  const session = new MissionSession('cafe', 'practice');
  standAt(session, 'counter');
  say(session, 'Can I get a latte over ice?');
  assert.deepEqual(session.world.draft, { drink: 'latte', temp: 'iced' });
  assert.match(session.reply.line, /What size/);
  assert.match(session.reply.note, /iced · latte/);
  say(session, 'Regular milk is fine.');
  assert.equal(session.world.draft.size, undefined);
  say(session, 'The smallest cup, please.');
  assert.match(session.reply.line, /small iced latte/);
  say(session, 'Sounds good.');
  assert.deepEqual(session.world.ticket.order, { drink: 'latte', size: 'small', temp: 'iced' });
});

test('meeting decision reflects evidence, a limited rollout, the Friday update and spoken sign-off', () => {
  const session = new MissionSession('meeting', 'official');
  standAt(session, 'support');
  standAt(session, 'comms');
  standAt(session, 'board');
  say(session, 'A full launch needs thirty tickets. Instead, let’s do a limited rollout on Friday with eight.');
  assert.deepEqual(meetingDecision(session.world), { plan: 'pilot-friday', title: 'Pilot · Fri', demand: 8,
    capacity: 12, supports: true, announces: false, review: undefined, signed: false });
  say(session, 'We can email a progress report to clients on Friday.');
  standAt(session, 'lead');
  say(session, 'Let’s check back on Wednesday.');
  say(session, 'Could you sign off on the plan?');
  assert.equal(meetingDecision(session.world).review, 'Wednesday');
  assert.equal(meetingDecision(session.world).signed, true);
});

test('convenience store quotes the chosen product and requires payment before collection', () => {
  let s = new MissionSession('store', 'official');
  standAt(s, 'shelf');
  standAt(s, 'vendor');
  say(s, 'How much is the milk?');
  assert.equal(s.world.stage, 'ask');
  say(s, 'How much is the juice?');
  say(s, 'Two dollars.');
  assert.equal(s.world.stage, 'quote');
  say(s, 'Four dollars.');
  say(s, 'Yes, please.');
  assert.match(s.reply.note, /Over budget/);
  s.interact('vendor', true);
  assert.equal(s.world.stage, 'confirm');
  say(s, 'How much is the water?');
  say(s, 'Not $2.00.');
  assert.equal(s.world.stage, 'quote');
  say(s, '$2.50');
  assert.equal(s.world.stage, 'quote');
  say(s, 'It’s $2.00.');
  say(s, 'No, thanks.');
  assert.equal(s.world.stage, 'confirm');
  say(s, 'Yes, please. I will take it.');
  assert.equal(s.world.stage, 'pay');
  standAt(s, 'bag');
  s.interact('bag', true);
  assert.equal(s.stars, undefined);
  standAt(s, 'vendor');
  s.interact('vendor', true);
  s.interact('vendor', true);
  s = new MissionSession('store', 'official', s.snapshot());
  assert.equal(s.world.stage, 'bag');
  standAt(s, 'bag');
  s.interact('bag', true);
  assert.equal(s.stars, 3);
});

test('market offers a recoverable budget and quantity mismatch', () => {
  const s = new MissionSession('market', 'practice');
  standAt(s, 'vendor');
  say(s, 'How much are the large bags of apples?');
  say(s, 'Two bags, please.');
  say(s, 'That’s all, thanks.');
  assert.match(s.reply.note, /Over budget/);
  say(s, 'How much are the apples?');
  say(s, 'One bag, please.');
  say(s, 'That’s all, thanks.');
  assert.match(s.reply.note, /list/);
  say(s, 'One bag. Actually, two bags, please.');
  say(s, 'That’s all, thanks.');
  assert.equal(s.world.stage, 'pay');
  s.interact('vendor', true);
  standAt(s, 'bag');
  s.interact('bag', true);
  assert.equal(s.stars, 1);
});

test('saved shopping worlds cannot restore payment for the wrong item or map', () => {
  const s = new MissionSession('market', 'official');
  const snapshot = s.snapshot();
  snapshot.world.stage = 'bag';
  snapshot.world.product = 'alternative';
  snapshot.world.quantity = 2;
  assert.equal(new MissionSession('market', 'official', snapshot).world.stage, 'ask');
  snapshot.world.product = 'regular';
  assert.equal(new MissionSession('market', 'official', snapshot).world.stage, 'bag');
  snapshot.world.id = 'store';
  assert.equal(new MissionSession('market', 'official', snapshot).world.stage, 'ask');
});

test('mission examples follow the directions, quoted price, and corrected shopping list', () => {
  const airport = new MissionSession('airport', 'practice');
  standAt(airport, 'counter');
  say(airport, 'A medium americano, please.');
  assert.equal(airport.guidance()[0].speech, 'Hot, please.');
  say(airport, 'Iced, please.');
  assert.equal(airport.guidance()[0].speech, 'Actually, a medium hot americano, please.');
  say(airport, airport.guidance()[0].speech);
  assert.equal(airport.guidance()[0].speech, 'Yes, please.');

  const mall = new MissionSession('mall', 'practice');
  standAt(mall, 'guide');
  say(mall, mall.guidance()[0].speech);
  assert.equal(mall.guidance()[0].speech, 'I turn right.');
  say(mall, mall.guidance()[0].speech);
  assert.equal(mall.world.stage, 'close');

  const store = new MissionSession('store', 'practice');
  standAt(store, 'vendor');
  say(store, store.guidance()[1].speech);
  assert.equal(store.guidance()[0].speech, 'Four dollars.');
  say(store, store.guidance()[0].speech);
  assert.equal(store.guidance()[0].speech, 'How much is the water?');
  say(store, store.guidance()[0].speech);
  assert.equal(store.guidance()[0].speech, 'Two dollars.');

  const market = new MissionSession('market', 'practice');
  standAt(market, 'vendor');
  say(market, market.guidance()[0].speech);
  say(market, 'One bag, please.');
  assert.equal(market.guidance()[0].speech, 'Two bags, please.');
  say(market, market.guidance()[0].speech);
  say(market, market.guidance()[0].speech);
  assert.equal(market.world.stage, 'pay');
});
