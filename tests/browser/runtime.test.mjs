import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const base = process.env.EQG_PREVIEW_URL ?? 'http://127.0.0.1:8179/';
const modules = 'chunks:///_virtual/';
let browser;

before(async () => {
  browser = await chromium.launch(process.env.EQG_CHROME ? { executablePath: process.env.EQG_CHROME } : {});
});
after(async () => { await browser?.close(); });

async function open(page, query = '') {
  const response = await page.goto(new URL(query, base).href, { waitUntil: 'domcontentloaded' });
  assert.ok(response?.ok(), 'Serve a fresh build with npm run preview.');
  await page.waitForFunction((name) => window.System?.has(name), modules + 'Quest.ts');
}

test('the built Cocos game loads and plays all 400 stages with every NPC voice resolvable', { timeout: 120000 }, async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await open(page);
    const totals = await page.evaluate(async (prefix) => {
      const [cc, content, layout, models, runtime, voice] = await Promise.all([
        window.System.import('cc'),
        ...['content-assets', 'asset-layout', 'model', 'session', 'voice-lines']
          .map((path) => window.System.import(prefix + path + '.ts')),
      ]);
      const { fetchCatalog, fetchScene, fetchVoice, loadBundle } = content;
      const { LEVELS, ROUND_LIMIT, STAGES_PER_LEVEL } = models;
      const catalog = await fetchCatalog();
      const jobs = LEVELS.flatMap((level) => catalog[level].map((entry, index) => ({ level, entry, id: index + 1 })));
      const bundles = new Map();
      const assetNames = new Set(['cast']);
      for (const { level, id } of jobs) assetNames.add(layout.contentBundle(level, id));
      await Promise.all([...assetNames].map(async (name) => bundles.set(name, await loadBundle(name))));
      function hasVoice(audio) {
        if (!audio) return false;
        if (audio.startsWith('cue:')) return Boolean(bundles.get('cast').getInfoWithPath('voice/' + audio.slice(4), cc.AudioClip));
        const [level, id] = audio.split('_');
        const name = layout.contentBundle(level, Number(id));
        return Boolean(bundles.get(name)?.getInfoWithPath((name ? '' : 'audio/npc/') + audio, cc.AudioClip));
      }
      const totals = { stages: 0, variants: 0, rounds: 0, responseNodes: 0, bundles: bundles.size };
      const sampleClips = new Set();
      for (let from = 0; from < jobs.length; from += 10) {
        await Promise.all(jobs.slice(from, from + 10).map(async ({ level, id, entry }) => {
          const scene = await fetchScene(level, id);
          function verify(condition, message) {
            if (!condition) throw new Error(`${level}-${id} ${message}`);
          }
          verify(entry.playable && scene.id === id && scene.level === level && scene.title === entry.title, 'invalid stage');
          totals.stages++;
          for (const variant of scene.variants) {
            const game = new runtime.Session(scene, variant);
            for (const node of Object.values(game.graph.nodes)) {
              if (node.speaker !== 'npc') {
                totals.responseNodes++;
                continue;
              }
              const recording = hasVoice(node.audio) ? node.audio : voice.dialogueVoiceFallback(node)?.audio;
              verify(hasVoice(recording), `missing playable voice for ${variant.id}/${node.audio}`);
              if (id === 1 || id === STAGES_PER_LEVEL[level]) sampleClips.add(recording);
            }
            let steps = 0;
            while (game.node) {
              verify(++steps <= variant.rounds * 2 + 1, `${variant.id} did not finish`);
              if (game.node.speaker === 'npc') game.advanceNpc();
              else verify(game.respond({ text: game.node.example, duration: ROUND_LIMIT[level] }).pass,
                `${variant.id} rejected its sample answer`);
            }
            verify(game.result?.responses.length === variant.rounds, `${variant.id} did not score all replies`);
            totals.variants++;
            totals.rounds += game.result.responses.length;
          }
        }));
      }
      await Promise.all([...sampleClips].map(async (audio) => {
        if (!(await fetchVoice(audio)).getDuration()) throw new Error(`Could not load audio ${audio}`);
      }));
      return totals;
    }, modules);
    assert.deepEqual(totals, { stages: 400, variants: 1160, rounds: 13840, responseNodes: 14801, bundles: 17 });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

async function target(page, label, byName = false) {
  const handle = await page.waitForFunction(({ label, byName }) => {
    const cc = window.questTest;
    const canvas = cc?.director.getScene()?.getChildByName('Canvas');
    if (!canvas) return;
    function findNode(parent) {
      if (parent.name === label && parent.activeInHierarchy) return parent;
      for (const child of parent.children) {
        const match = findNode(child);
        if (match) return match;
      }
    }
    const node = byName ? findNode(canvas) : canvas.getComponentsInChildren(cc.Label)
      .find((item) => item.node.activeInHierarchy && item.string.includes(label))?.node;
    if (!node?.activeInHierarchy) return;
    const point = canvas.getComponent(cc.Canvas).cameraComponent.worldToScreen(node.getWorldPosition());
    return [innerWidth * point.x / cc.screen.windowSize.width, innerHeight * (1 - point.y / cc.screen.windowSize.height)];
  }, { label, byName });
  const coordinates = await handle.jsonValue();
  await handle.dispose();
  return coordinates;
}

async function mobilePage() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.addInitScript(() => {
    Math.random = () => 0.1;
    if (!localStorage.getItem('eqg_progress_v1')) {
      localStorage.setItem('eqg_progress_v1', JSON.stringify({ version: 2, histories: {}, settings: { sound: false, recordMode: 'toggle' } }));
    }
    window.micStarts = 0;
    window.SpeechRecognition = class {
      start() { window.micStarts++; queueMicrotask(() => this.onstart()); }
      stop() {
        this.onresult({ results: [{ isFinal: true, 0: { transcript: window.spoken } }] });
        this.onend();
      }
      abort() { this.onend(); }
    };
    window.webkitSpeechRecognition = undefined;
  });
  return page;
}

async function tap(page, label, byName = false) {
  await page.touchscreen.tap(...await target(page, label, byName));
}

async function speak(page, line, duration) {
  await page.evaluate((value) => { window.spoken = value; }, line);
  await tap(page, 'Tap to speak');
  await target(page, 'Listening ·');
  await page.waitForTimeout(duration);
  await tap(page, 'Listening ·');
}

test('A1 mobile UI requires six microphone replies and an in-world delivery', { timeout: 90000 }, async () => {
  const page = await mobilePage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await open(page, '?level=A1&scene=1');
    const answers = await page.evaluate(async (prefix) => {
      window.questTest = await window.System.import('cc');
      const { fetchScene } = await window.System.import(prefix + 'content-assets.ts');
      const { loadDialog } = await window.System.import(prefix + 'dialog.ts');
      const scene = await fetchScene('A1', 1);
      const graph = loadDialog(scene.variants[0]);
      let id = graph.entry;
      const visible = [];
      while (id) {
        const node = graph.nodes[id];
        if (node.speaker === 'player') visible.push(node.example);
        id = node.speaker === 'npc' ? node.next : node.onPass;
      }
      return visible;
    }, modules);
    await tap(page, 'Play stage');
    await tap(page, 'Field brief', true);
    await target(page, 'Find Lily');
    await tap(page, 'Field speak', true);
    for (const [index, example] of answers.entries()) {
      await target(page, `Turn ${index + 1} / 6`);
      await target(page, 'Tap to speak');
      if (index === 3) {
        await target(page, 'What else would you like to know?');
        await tap(page, 'Example');
        await tap(page, example);
        assert.equal(await page.evaluate(() => window.micStarts), 3);
      }
      await speak(page, example, 400);
    }
    assert.equal(await page.evaluate(() => window.micStarts), 6);
    await target(page, 'Go to the station with the green light.');
    await tap(page, 'Field deliver', true);
    await target(page, 'Stage cleared');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('C2 resumes on turn 15, retries a weak answer, then records the qualified conclusion', { timeout: 60000 }, async () => {
  const page = await mobilePage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await open(page);
    const example = await page.evaluate(async (prefix) => {
      const { fetchScene } = await window.System.import(prefix + 'content-assets.ts');
      const { Session } = await window.System.import(prefix + 'session.ts');
      const scene = await fetchScene('C2', 1);
      const game = new Session(scene, scene.variants[0]);
      for (let step = 0; step < 31; step++) {
        const saved = game.snapshot();
        const node = game.node;
        if (saved.node === 'followup-p10') {
          const key = 'eqg_progress_v1';
          const progress = JSON.parse(localStorage.getItem(key));
          localStorage.setItem(key, JSON.stringify({ ...progress, legacyAccess: ['C2'], resume: saved }));
          return node.example;
        }
        if (node.speaker === 'npc') game.advanceNpc();
        else game.respond({ text: node.example, duration: 4 });
      }
      throw new Error('Cannot prepare the last C2 turn.');
    }, modules);
    await open(page, '?level=C2&scene=1');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'Resume stage');
    await target(page, 'Turn 15 / 15');
    await tap(page, 'Field speak', true);
    await speak(page, 'The plan is ready.', 3150);
    await target(page, 'Heard: “The plan is ready.”');
    await target(page, 'Turn 15 / 15');
    await speak(page, example, 3150);
    await target(page, 'Go to the station with the green light.');
    await tap(page, 'Field deliver', true);
    await target(page, 'Stage cleared');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_progress_v1')));
    assert.equal(saved.histories.C2_1.cleared.C2_01_A, 2);
    assert.equal(saved.resume, undefined);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
