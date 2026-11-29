import assert from 'node:assert/strict';
import test from 'node:test';
import { Voice } from '../assets/scripts/voice/voice.ts';

test('early release waits for native start and cleans the captured temp file', async () => {
  const log = [];
  let start, stop;
  globalThis.wx = {
    getRecorderManager: () => ({
      onStart: (listener) => { start = listener; },
      onStop: (listener) => { stop = listener; },
      onError: () => {},
      start: (options) => log.push(options.duration),
      stop: () => log.push('stop'),
    }),
    getFileSystemManager: () => ({ unlink: ({ filePath }) => log.push(filePath) }),
  };
  try {
    const voice = new Voice();
    const pending = voice.capture(5, () => log.push('UI started'));
    voice.stop();
    assert.deepEqual(log, [5000]);
    start();
    assert.deepEqual(log, [5000, 'stop']);
    stop({ duration: 12, tempFilePath: 'wxfile://record.mp3' });
    assert.deepEqual(await pending, { text: '', duration: 0.012 });
    assert.deepEqual(log, [5000, 'stop', 'wxfile://record.mp3']);
  } finally {
    delete globalThis.wx;
  }
});

test('cancelled browser capture rejects and a stale callback cannot settle the next capture', async () => {
  const instances = [];
  globalThis.SpeechRecognition = class {
    constructor() { instances.push(this); }
    start() { this.onstart(); }
    abort() { this.onend(); }
    stop() { this.onend(); }
  };
  try {
    const voice = new Voice();
    const first = voice.capture(5, () => {});
    const cancelled = assert.rejects(first, /Recording canceled/);
    voice.cancel();
    await cancelled;
    const second = voice.capture(5, () => {});
    instances[0].onend();
    instances[1].onresult({ results: [{ isFinal: true, 0: { transcript: 'My name is Alex.' } }] });
    voice.stop();
    assert.equal((await second).text, 'My name is Alex.');
  } finally {
    delete globalThis.SpeechRecognition;
  }
});

test('a denied native permission is surfaced to the caller', async () => {
  globalThis.wx = { authorize: ({ fail }) => fail() };
  try {
    await assert.rejects(new Voice().requestAccess(), /microphone access/);
  } finally {
    delete globalThis.wx;
  }
});

test('browser recognition reports a service outage distinctly from silence', async () => {
  let instance;
  globalThis.SpeechRecognition = class {
    constructor() { instance = this; }
    start() { this.onstart(); }
  };
  try {
    const voice = new Voice();
    const failed = voice.capture(5, () => {});
    instance.onerror({ error: 'network' });
    await assert.rejects(failed, /speech recognition service could not be reached/);

    const recorded = voice.capture(5, () => {});
    instance.onresult({ results: [{ isFinal: true, 0: { transcript: 'Yes.' } }] });
    instance.onerror({ error: 'no-speech' });
    assert.equal((await recorded).text, 'Yes.');
  } finally {
    delete globalThis.SpeechRecognition;
  }
});

test('a browser transcription timeout aborts the old capture before a retry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborts = 0;
  let instance;
  globalThis.SpeechRecognition = class {
    constructor() { instance = this; }
    start() { this.onstart(); }
    stop() {}
    abort() { aborts++; this.onend(); }
  };
  try {
    const voice = new Voice();
    const pending = voice.capture(5, () => {});
    const failure = assert.rejects(pending, /recognition timed out after recording/);
    voice.stop();
    t.mock.timers.tick(10000);
    await failure;
    assert.equal(aborts, 1);
    const retry = voice.capture(5, () => {});
    instance.onresult({ results: [{ isFinal: true, 0: { transcript: 'Yes.' } }] });
    instance.onend();
    assert.equal((await retry).text, 'Yes.');
  } finally {
    delete globalThis.SpeechRecognition;
  }
});
