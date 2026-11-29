import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function read(path) {
  return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
}

test('Boot points to the Quest script and keeps WechatSI opt-in', () => {
  const scene = read('assets/scenes/Boot.scene');
  const uuid = read('assets/scripts/ui/Quest.ts.meta').uuid.replaceAll('-', '');
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const canvas = scene.find(({ _name }) => _name === 'Canvas');
  const component = canvas._components.map(({ __id__ }) => scene[__id__])
    .find(({ enableWechatRecognition }) => enableWechatRecognition === false);
  assert(component);
  const compressed = component.__type__;
  let expanded = compressed.slice(0, 5);
  for (let index = 5; index < compressed.length; index += 2) {
    expanded += (letters.indexOf(compressed[index]) * 64 + letters.indexOf(compressed[index + 1]))
      .toString(16).padStart(3, '0');
  }
  assert.equal(expanded, uuid);
  assert.equal(scene[component.node.__id__], canvas);
  assert.equal(read('package.json').creator.version, '3.8.8');
});
