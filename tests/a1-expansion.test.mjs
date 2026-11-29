import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Session } from '../assets/scripts/domain/session.ts';

const cases = {
  '04': [
    ["I'd like a latte, please.", 'Medium, please.', 'No, thanks.'],
    ['Could I have an americano, please?', 'Iced, please.', 'To go, please.'],
  ],
  '05': [
    ['How much is this bottle?', 'It is $2.', "I'll take it."],
    ['What is the price of the apples?', 'Two bags, please.', "That's all, thanks."],
  ],
  '06': [
    ['At 7:30.', 'In the evening.', "Yes, that's fine."],
    ['What time does the shuttle leave?', 'A quarter past nine.', 'Gate 2.'],
  ],
  '07': [
    ['Five five five oh one two three.', 'Yes, you can.', 'See you soon.'],
    ['My number is 555-0123.', 'Extension 9 8 7 6.', 'No, thanks.'],
  ],
  '08': [
    ['I like rock music.', 'No, I don’t.', 'I prefer slow music.'],
    ['I love pasta.', 'Yes, I do.', 'Noodles, please.'],
  ],
  '09': [
    ['I can play basketball.', 'No, I can’t.', "I'd like to learn tennis."],
    ['I can speak English.', 'Yes, I can.', 'I want to learn Spanish.'],
  ],
  '10': [
    ['I live in building 3.', 'Yes, on Green Street.', 'Nice to meet you too.'],
    ['My address is 24 River Road.', 'Apartment six.', "Yes, that's correct."],
  ],
};

const read = (id) => JSON.parse(readFileSync(new URL(`../assets/resources/levels/A1_${id}.json`, import.meta.url), 'utf8'));
const speech = (text) => ({ text, duration: 2.5 });

for (const [id, samples] of Object.entries(cases)) {
  const scene = read(id);
  scene.variants.forEach((variant, index) => {
    test(`${variant.id} accepts conversational answers and retries an unrelated answer on the same turn`, () => {
      const session = new Session(scene, variant);
      session.advanceNpc();
      samples[index].forEach((sample) => {
        const node = session.snapshot().node;
        assert.equal(session.respond(speech('Good morning, nice weather today.')).pass, false);
        assert.equal(session.snapshot().node, node);
        assert.equal(session.respond(speech(sample)).pass, true, sample);
        session.advanceNpc();
      });
      assert.equal(session.result, undefined);
      assert.equal(session.snapshot().responses.length, 3);
      assert.equal(session.snapshot().retries, 3);
      assert.equal(session.snapshot().node, 'followup-p1');
    });
  });
}

test('phone training counts spoken digits and transcript digits without saving the sequence', () => {
  const scene = read('07');
  const session = new Session(scene, scene.variants[1]);
  session.advanceNpc();
  for (const invalid of ['555-012', '555-01234', '55 maybe 50123']) {
    assert.equal(session.respond(speech(invalid)).pass, false, invalid);
  }
  assert.equal(session.respond(speech('My number is 555-0123.')).pass, true);
  assert.doesNotMatch(JSON.stringify(session.snapshot()), /555|0123/);
  session.advanceNpc();
  assert.equal(session.respond(speech('Extension oh 1 two 3.')).pass, true);
  assert.deepEqual(session.snapshot().responses.map(({ matches }) => matches),
    [['Said 7 digits'], ['Said 4 digits']]);
});

test('price confirmation distinguishes two dollars from another amount or currency unit', () => {
  const scene = read('05');
  const session = new Session(scene, scene.variants[0]);
  session.advanceNpc();
  assert.equal(session.respond(speech('How much is it?')).pass, true);
  session.advanceNpc();
  for (const incorrect of ['2 cents', '$2.50', '$20']) {
    assert.equal(session.respond(speech(incorrect)).pass, false, incorrect);
  }
  assert.equal(session.respond(speech('$2.00')).pass, true);
});
