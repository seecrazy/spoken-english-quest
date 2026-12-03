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
      const [cc, content, layout, models, runtime, voice, { venues }] = await Promise.all([
        window.System.import('cc'),
        ...['content-assets', 'asset-layout', 'model', 'session', 'voice-lines', 'venue-design']
          .map((path) => window.System.import(prefix + path + '.ts')),
      ]);
      const { fetchCatalog, fetchScene, fetchVoice, fetchVoiceIndex, fetchVoiceMotion, loadBundle } = content;
      const { LEVELS, ROUND_LIMIT, STAGES_PER_LEVEL } = models;
      const [catalog, motion, voiceIndex] = await Promise.all([fetchCatalog(), fetchVoiceMotion(), fetchVoiceIndex()]);
      const jobs = LEVELS.flatMap((level) => catalog[level].map((entry, index) => ({ level, entry, id: index + 1 })));
      const bundles = new Map();
      const assetNames = new Set(['cast', 'voice_core']);
      for (const { level, id } of jobs) assetNames.add(layout.contentBundle(level, id));
      for (const path of Object.values(voiceIndex)) assetNames.add(path.split('/')[0]);
      await Promise.all([...assetNames].map(async (name) => bundles.set(name, await loadBundle(name))));
      function hasVoice(audio) {
        if (!audio) return false;
        if (voiceIndex[audio]) {
          const [bundle, clip] = voiceIndex[audio].split('/');
          return Boolean(bundles.get(bundle)?.getInfoWithPath(clip, cc.AudioClip));
        }
        if (audio.startsWith('cue:')) return Boolean(bundles.get('cast').getInfoWithPath('voice/' + audio.slice(4), cc.AudioClip));
        const [level, id] = audio.split('_');
        const name = layout.contentBundle(level, Number(id)) ?? 'voice_core';
        return Boolean(bundles.get(name)?.getInfoWithPath(audio, cc.AudioClip));
      }
      const totals = { stages: 0, variants: 0, rounds: 0, responseNodes: 0 };
      const sampleClips = new Set();
      const aliasSamples = new Map();
      const recordings = new Map();
      for (const [id, path] of Object.entries(voiceIndex)) {
        if (!hasVoice(id) || !motion?.[id]?.[1]?.length) throw new Error(`Missing shared voice or motion for ${id}`);
        const prior = recordings.get(path);
        if (prior) aliasSamples.set(path.split('/')[0], [id, prior]);
        else recordings.set(path, id);
        if (id.startsWith('cue:pilot-')) sampleClips.add(id);
      }
      for (const [alias, original] of Object.entries(window.eqgVoiceAliases ?? {})) {
        if (alias === original || window.eqgVoiceAliases[original] || !hasVoice(alias) || !hasVoice(original)) {
          throw new Error(`Invalid audio alias ${alias} → ${original}`);
        }
        const [level, id] = alias.split('_');
        const bundle = alias.startsWith('cue:') ? 'cast' : layout.contentBundle(level, Number(id)) ?? 'voice_core';
        aliasSamples.set(bundle, [alias, original]);
      }
      if (!aliasSamples.size) throw new Error('The package did not reuse any duplicate NPC recordings.');
      for (const [alias, original] of aliasSamples.values()) {
        if (await fetchVoice(alias) !== await fetchVoice(original)) throw new Error(`Audio alias did not reuse ${original}`);
      }
      for (let from = 0; from < jobs.length; from += 10) {
        await Promise.all(jobs.slice(from, from + 10).map(async ({ level, id, entry }) => {
          const scene = await fetchScene(level, id);
          function verify(condition, message) {
            if (!condition) throw new Error(`${level}-${id} ${message}`);
          }
          verify(entry.playable && scene.id === id && scene.level === level && scene.title === entry.title, 'invalid stage');
          verify(entry.themes.join() === scene.variants.map(({ theme }) => theme).join(), 'incorrect catalog venue');
          totals.stages++;
          for (const variant of scene.variants) {
            verify(Object.prototype.hasOwnProperty.call(venues, variant.theme), `missing art direction for ${variant.theme}`);
            const game = new runtime.Session(scene, variant);
            for (const node of Object.values(game.graph.nodes)) {
              if (node.speaker !== 'npc') {
                totals.responseNodes++;
                continue;
              }
              const recording = hasVoice(node.audio) ? node.audio : voice.dialogueVoiceFallback(node)?.audio;
              verify(hasVoice(recording), `missing playable voice for ${variant.id}/${node.audio}`);
              verify(motion?.[recording]?.[1]?.length && Array.isArray(motion[recording][2]), `missing expression timings for ${recording}`);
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
    assert.deepEqual(totals, { stages: 400, variants: 1160, rounds: 13840, responseNodes: 14801 });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('home controls retain full-size touch targets on a short phone screen', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  try {
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await target(page, 'A1 lessons', true);
    const heights = async (paths) => page.evaluate((paths) => {
      const cc = window.questTest;
      const canvas = cc.director.getScene().getChildByName('Canvas');
      const camera = canvas.getComponent(cc.Canvas).cameraComponent;
      const screen = canvas.getChildByName('Quest screen');
      return paths.map((path) => {
        const node = screen.getChildByName(path) ?? screen.getChildByPath(path);
        const control = node.getComponent(cc.UITransform);
        const top = camera.worldToScreen(control.convertToWorldSpaceAR(new cc.Vec3(0, control.height, 0)));
        const bottom = camera.worldToScreen(node.worldPosition);
        return (top.y - bottom.y) * innerHeight / cc.screen.windowSize.height;
      });
    }, paths);
    const home = await heights(['Navigate the isles/Island 1', 'Navigate the isles/A1 lessons', 'Navigate the isles/Settings']);
    await tap(page, 'A1 lessons', true);
    const lessons = await heights(['Challenges & ranks', 'Lesson 1', 'Next', '1–5 / 20']);
    assert.ok([...home, ...lessons].every((height) => height >= 44), `Touch target heights: ${[...home, ...lessons].join(', ')}`);
    await tap(page, 'Challenges & ranks', true);
    await target(page, 'Play weekly challenge', true);
  } finally { await page.close(); }
});

test('the 3D environment mesh fits a 16-bit vertex budget in every floor plan', { timeout: 25000 }, async () => {
  const page = await browser.newPage();
  try {
    await open(page);
    const result = await page.evaluate(async (prefix) => {
      const [{ buildHorizon, buildScenery, buildVenueLandmarks, venues }, { MAPS }, field, otherField] = await Promise.all(
        ['scenery', 'maps', 'field', 'field2'].map((module) => window.System.import(prefix + module + '.ts')));
      const fieldPlan = field.fieldPlan ?? otherField.fieldPlan;
      const plans = Object.keys(venues).flatMap((theme) => ['A', 'B', 'C'].map((variant) => [theme, fieldPlan(theme, 'scene_' + variant)]));
      for (const [id, plan] of Object.entries(MAPS)) plans.push([id === 'store' ? 'shop' : id, plan]);
      return plans.map(([theme, plan]) => {
        const mesh = buildScenery(plan, theme, venues[theme]).build();
        const count = mesh.struct.vertexBundles[0].view.count;
        mesh.destroy();
        const horizon = buildHorizon(plan, theme, venues[theme]).build();
        const horizonCount = horizon.struct.vertexBundles[0].view.count;
        horizon.destroy();
        const landmarks = buildVenueLandmarks(plan, venues[theme]).build();
        const landmarkCount = landmarks.struct.vertexBundles[0].view.count;
        landmarks.destroy();
        return { theme, count, horizonCount, landmarkCount };
      });
    }, modules);
    assert.ok(result.length >= 49);
    for (const { theme, count, horizonCount, landmarkCount } of result) {
      assert.ok(count > 1000 && count < 65536, `${theme}: ${count} vertices`);
      assert.ok(horizonCount > 0 && horizonCount < 8192, `${theme}: ${horizonCount} horizon vertices`);
      assert.ok(landmarkCount > 200 && landmarkCount < 8192, `${theme}: ${landmarkCount} landmark vertices`);
    }
  } finally { await page.close(); }
});

async function target(page, label, byName = false) {
  const handle = await page.waitForFunction(({ label, byName }) => {
    const cc = window.questTest;
    const canvas = cc?.director.getScene()?.getChildByName('Canvas');
    if (!canvas) return;
    function findNode(parent) {
      if (parent.activeInHierarchy) {
        const named = parent.name === label ? parent : label.includes('/') && !label.includes(' / ') ? parent.getChildByPath(label) : undefined;
        if (named?.activeInHierarchy) return named;
      }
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
  }, { label, byName }).catch(async (error) => {
    const visible = await page.evaluate(() => {
      const cc = window.questTest;
      return cc?.director.getScene()?.getChildByName('Canvas')?.getComponentsInChildren(cc.Label)
        .filter(({ node }) => node.activeInHierarchy).map(({ string }) => string);
    }).catch(() => []);
    throw new Error(`Could not find ${JSON.stringify(label)}. Visible labels: ${visible?.join(' | ')}`, { cause: error });
  });
  const coordinates = await handle.jsonValue();
  await handle.dispose();
  return coordinates;
}

async function mobilePage({ overview = false, sound = false, recognize = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.addInitScript(({ overview, sound, recognize }) => {
    Math.random = () => 0.1;
    if (!localStorage.getItem('eqg_progress_v1')) {
      localStorage.setItem('eqg_progress_v1', JSON.stringify({
        version: 2, histories: {}, settings: { sound, recordMode: 'toggle', ...(overview ? { presentation: 'overview' } : {}) },
      }));
    }
    window.micStarts = 0;
    window.SpeechRecognition = recognize ? class {
      start() { window.micStarts++; queueMicrotask(() => this.onstart()); }
      stop() {
        this.onresult({ results: [{ isFinal: true, 0: { transcript: window.spoken } }] });
        this.onend();
      }
      abort() { this.onend(); }
    } : undefined;
    window.webkitSpeechRecognition = undefined;
    window.hapticCount = 0;
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => (++window.hapticCount, true) });
  }, { overview, sound, recognize });
  return page;
}

async function tap(page, label, byName = false) {
  await page.touchscreen.tap(...await target(page, label, byName));
}

async function doIslandWork(page, station, action) {
  await tap(page, `Task · ${station}`, true);
  await tap(page, action, true);
}

async function speak(page, line, duration) {
  await page.evaluate((value) => { window.spoken = value; }, line);
  await tap(page, 'Tap to speak');
  await target(page, 'Listening ·');
  await page.waitForTimeout(duration);
  await tap(page, 'Listening ·');
}

async function islandAudio(page) {
  // Each real clip must start. Advance its end event to play through long dialogues in CI.
  const handle = await page.waitForFunction(() => {
    const cc = window.questTest;
    const root = cc.director.getScene()?.getChildByName('Canvas');
    const voice = root?.getComponents(cc.AudioSource).find((source) => source.playing && !source.loop);
    if (!voice) return;
    voice.node.emit(cc.AudioSource.EventType.ENDED);
    return true;
  });
  await handle.dispose();
}

async function islandReply(page) {
  return page.evaluate(() => {
    const cc = window.questTest;
    const quest = cc.director.getScene().getChildByName('Canvas').getComponent('Quest');
    const { session } = quest.voyage.talking;
    const reply = session.node;
    if (reply.speaker !== 'player') throw new Error('Expected a player turn');
    return { example: reply.example, rounds: session.variant.rounds, level: session.scene.level };
  });
}

test('the six-island journey requires all 44 spoken replies and restores conversation and ferry saves', { timeout: 155000 }, async () => {
  const page = await mobilePage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const openHome = async () => {
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
  };
  const painted = async (title) => {
    const result = await page.waitForFunction((title) => {
      const cc = window.questTest;
      const canvas = cc.director.getScene()?.getChildByName('Canvas');
      const backdrop = canvas?.getChildByName('Painted archipelago');
      const image = backdrop?.getComponent(cc.Sprite)?.spriteFrame?.texture;
      const heading = canvas?.getComponentsInChildren(cc.Label).find(({ string }) => string === title);
      if (!image || !heading?.font) return;
      const bounds = backdrop.getComponent(cc.UITransform);
      const size = cc.screen.windowSize;
      return {
        texture: image.uuid,
        fillsScreen: bounds.width * cc.view.getScaleX() >= size.width - 1 &&
          bounds.height * cc.view.getScaleY() >= size.height - 1,
        customFont: !heading.useSystemFont,
      };
    }, title);
    const { texture, fillsScreen, customFont } = await result.jsonValue();
    await result.dispose();
    assert.ok(texture && fillsScreen && customFont, 'The painted coast and display type should render on the game screen.');
    return texture;
  };
  const checkpoint = (island, at, stop, value) => page.waitForFunction(({ island, at, stop, value }) => {
    const saved = JSON.parse(localStorage.getItem('eqg_voyage_v1'))?.islands[island];
    return saved && (at === null || saved.at === at) && (!stop || saved.stops[stop] === value);
  }, { island, at, stop, value });
  const land = async (island, id) => {
    await tap(page, `Land · ${id}`, true);
    await checkpoint(island, id);
  };
  const shift = async (island, id, position, dragControl = false) => {
    if (dragControl) {
      const [x, y] = await target(page, `Control · ${id}`, true);
      await drag(page, x, y, 58, 0);
    } else await tap(page, `Control · ${id}`, true);
    await checkpoint(island, null, id, position);
  };
  const finishDialogue = async (id, rounds, first = 1) => {
    for (let turn = first; turn <= rounds; turn++) {
      await islandAudio(page);
      await target(page, `Turn ${turn} / ${rounds}`);
      const reply = await islandReply(page);
      assert.equal(reply.rounds, rounds);
      await speak(page, reply.example, reply.level === 'B1' ? 1650 : 380);
    }
    await islandAudio(page);
    await page.waitForFunction(({ id, rounds }) => {
      const saves = JSON.parse(localStorage.getItem('eqg_voyage_v1'));
      const island = saves.islands[saves.last];
      return island.seals.includes(id) && island.dialogue[id].responses.length === rounds;
    }, { id, rounds });
  };
  const talk = async (id, rounds) => {
    await tap(page, `Keeper · ${id}`, true);
    await tap(page, 'Start conversation', true);
    await finishDialogue(id, rounds);
  };
  const finish = async (island) => {
    await land(island, 'light');
    await tap(page, 'Next island', true);
    await checkpoint(island + 1, 'start');
  };
  try {
    await page.addInitScript(() => {
      const key = 'eqg_progress_v1';
      const saved = JSON.parse(localStorage.getItem(key) ?? '{"version":2,"histories":{}}');
      localStorage.setItem(key, JSON.stringify({ ...saved, settings: { ...saved.settings, reducedMotion: true, recordMode: 'toggle' } }));
    });
    await openHome();
    const dawn = await painted('Echo Isles');
    await tap(page, 'Island 2', true);
    await target(page, 'Restore the previous island');
    await tap(page, 'Island 1', true);
    await tap(page, 'Begin journey', true);
    await tap(page, 'Briefing · keeper', true);
    await target(page, 'Take your pass to the far quay.');
    await tap(page, 'Back to the island', true);
    await tap(page, 'Land · light', true);
    await target(page, 'Meet the keeper before heading for the light.');
    await tap(page, 'Keeper · keeper', true);
    await target(page, 'You are Jamie. You have just met Lily');
    await target(page, 'Introduce yourself and tell Lily a little about where you are from.');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_voyage_v1')).islands[0].dialogue), undefined);
    await tap(page, 'Start conversation', true);
    await target(page, 'What’s your name?');
    await islandAudio(page);
    await speak(page, 'Good morning.', 390);
    await target(page, 'Heard: “Good morning.”');
    await speak(page, 'My name is Jamie.', 390);
    await target(page, 'Turn 2 / 6');
    await tap(page, 'Task', true);
    await target(page, 'You are from Canada');
    await tap(page, 'Back to dialogue', true);
    await target(page, 'Turn 2 / 6');
    const part = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_voyage_v1')).islands[0]);
    assert.deepEqual(part.seals, []);
    assert.equal(part.dialogue.keeper.responses.length, 1);
    assert.equal(part.dialogue.keeper.retries, 1);
    await openHome();
    await tap(page, 'Continue journey', true);
    await tap(page, 'Keeper · keeper', true);
    await finishDialogue('keeper', 6, 2);
    await target(page, 'Collect visitor pass from Lily.');
    await doIslandWork(page, 'keeper', 'Take it');
    await land(0, 'ferry');
    await shift(0, 'ferry', 1);
    await openHome();
    await tap(page, 'Continue journey', true);
    await checkpoint(0, 'ferry', 'ferry', 1);
    await land(0, 'light');
    await target(page, 'Finish the keeper’s task before lighting the beacon.');
    await doIslandWork(page, 'keeper', 'Hand it over');
    await finish(0);

    await talk('bakery', 6);
    await land(1, 'compass');
    await shift(1, 'compass', 1, true);
    await doIslandWork(page, 'bakery', 'Turn right');
    await target(page, 'That turn misses the library.');
    await tap(page, 'Turn left', true);
    await finish(1);
    const tide = await painted('The Upper Café');

    await land(2, 'lift');
    await shift(2, 'lift', 1);
    await talk('cafe', 6);
    await doIslandWork(page, 'cafe', 'Take it');
    await land(2, 'balcony');
    await doIslandWork(page, 'cafe', 'Hand it over');
    await finish(2);

    await land(3, 'tide');
    await shift(3, 'tide', 1);
    await talk('market', 6);
    await doIslandWork(page, 'market', 'Take it');
    await land(3, 'tide');
    await shift(3, 'tide', 2);
    await doIslandWork(page, 'market', 'Hand it over');
    await finish(3);
    const night = await painted('The Rain Garden');
    assert.equal(new Set([dawn, tide, night]).size, 3);

    await land(4, 'garden-bridge');
    await shift(4, 'garden-bridge', 1);
    await talk('host', 6);
    await land(4, 'cistern-lift');
    await shift(4, 'cistern-lift', 1);
    await doIslandWork(page, 'host', 'Flag for review');
    await target(page, 'Notes pinned for a second look.');
    await finish(4);

    await talk('watch', 6);
    await doIslandWork(page, 'watch', 'Take it');
    await land(5, 'night-ferry');
    await shift(5, 'night-ferry', 1);
    await doIslandWork(page, 'watch', 'Hand it over');
    await land(5, 'roof-lift');
    await shift(5, 'roof-lift', 1);
    await talk('chart', 8);
    await shift(5, 'star-bridge', 1);
    await doIslandWork(page, 'chart', 'Post to next shift');
    await land(5, 'light');
    await target(page, 'The isles are lit');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_voyage_v1')).lit), [0, 1, 2, 3, 4, 5]);
    await tap(page, 'Back to the isles', true);
    await tap(page, 'Island 1', true);
    await tap(page, 'Replay island', true);
    await tap(page, 'Keeper · keeper', true);
    await tap(page, 'Start conversation', true);
    await islandAudio(page);
    await speak(page, 'My name is Jamie.', 390);
    await target(page, 'Turn 2 / 6');
    await openHome();
    await tap(page, 'Continue replay', true);
    await tap(page, 'Keeper · keeper', true);
    await islandAudio(page);
    await target(page, 'Turn 2 / 6');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_voyage_v1')).lit), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('every island offers its lessons and even a C2 practice resumes without recognition', { timeout: 55000 }, async () => {
  const page = await mobilePage({ recognize: false });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const variant = 'C2_160_C';
  const storage = () => page.evaluate((id) => JSON.parse(localStorage.getItem('eqg_voyage_v1')).practice[id], variant);
  async function move(label, check) {
    await tap(page, label, true);
    await page.waitForFunction(({ variant, check }) => {
      const state = JSON.parse(localStorage.getItem('eqg_voyage_v1'))?.practice[variant];
      return state && (check.at ? state.at === check.at : state.stops[check.stop] === 1);
    }, { variant, check });
  }
  try {
    await page.addInitScript(() => {
      const key = 'eqg_progress_v1';
      const data = JSON.parse(localStorage.getItem(key) ?? '{"version":2,"histories":{}}');
      localStorage.setItem(key, JSON.stringify({ ...data, settings: { ...data.settings, reducedMotion: true } }));
    });
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    for (const [index, level, total] of [['1', 'A1', 20], ['2', 'A2', 20], ['3', 'B1', 40], ['4', 'B2', 80], ['5', 'C1', 80], ['6', 'C2', 160]]) {
      await tap(page, `Island ${index}`, true);
      await tap(page, `${level} lessons`, true);
      await target(page, `1–5 / ${total}`, true);
      if (level !== 'C2') await tap(page, '‹ Isles', true);
    }
    await tap(page, '1–5 / 160', true);
    await tap(page, '156–160', true);
    await tap(page, 'Lesson 160', true);
    await tap(page, `${variant}/Speaking practice`, true);
    await move('Land · night-ferry', { at: 'night-ferry' });
    await move('Control · night-ferry', { stop: 'night-ferry' });
    await move('Land · roof-lift', { at: 'roof-lift' });
    await move('Control · roof-lift', { stop: 'roof-lift' });
    await tap(page, 'Keeper · chart', true);
    await target(page, 'Check to consider');
    await target(page, 'limit your conclusion to what it can support');
    await tap(page, 'Start conversation', true);
    await islandAudio(page);
    await target(page, 'Turn 1 / 15');
    await target(page, (await islandReply(page)).example);
    await tap(page, 'I said it aloud', true);
    await target(page, 'Turn 2 / 15');
    await tap(page, '‹ Lesson', true);
    await tap(page, `${variant}/Resume practice`, true);
    await tap(page, 'Keeper · chart', true);
    await islandAudio(page);
    await target(page, 'Turn 2 / 15');
    assert.equal((await storage()).dialogue.chart.responses.length, 1);
    for (let turn = 2; turn <= 15; turn++) {
      await target(page, `Turn ${turn} / 15`);
      await tap(page, 'I said it aloud', true);
      await islandAudio(page);
    }
    await target(page, 'Dialogue complete · 15 replies');
    assert.equal((await storage()).dialogue.chart.responses.length, 15);
    await move('Control · star-bridge', { stop: 'star-bridge' });
    await doIslandWork(page, 'chart', 'Post to next shift');
    await tap(page, 'Land · light', true);
    await target(page, 'Practice complete');
    assert.equal(await storage(), undefined);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

async function islandAction(page, label, at, stop) {
  await tap(page, label, true);
  const landed = await page.waitForFunction(({ at, stop }) => {
    const canvas = window.questTest.director.getScene()?.getChildByName('Canvas');
    const state = canvas?.getComponent('Quest')?.voyage?.state;
    return state && (at ? state.at === at : state.stops[stop] === 1);
  }, { at, stop });
  await landed.dispose();
}

async function reachIslandKeeper(page, level) {
  if (level === 'B1') {
    await islandAction(page, 'Land · lift', 'lift');
    await islandAction(page, 'Control · lift', undefined, 'lift');
  } else if (level === 'B2') {
    await islandAction(page, 'Land · tide', 'tide');
    await islandAction(page, 'Control · tide', undefined, 'tide');
  } else if (level === 'C1') {
    await islandAction(page, 'Land · garden-bridge', 'garden-bridge');
    await islandAction(page, 'Control · garden-bridge', undefined, 'garden-bridge');
  } else if (level === 'C2') {
    await islandAction(page, 'Land · night-ferry', 'night-ferry');
    await islandAction(page, 'Control · night-ferry', undefined, 'night-ferry');
    await islandAction(page, 'Land · roof-lift', 'roof-lift');
    await islandAction(page, 'Control · roof-lift', undefined, 'roof-lift');
  }
  const stop = { A1: 'keeper', A2: 'bakery', B1: 'cafe', B2: 'market', C1: 'host', C2: 'chart' }[level];
  await tap(page, `Keeper · ${stop}`, true);
}

async function enterIslandMission(page, variant, action = 'Speaking practice') {
  await tap(page, `${variant}/Mission ›`, true);
  await reachIslandKeeper(page, variant.slice(0, 2));
  await tap(page, action, true);
}

async function drag(page, x, y, dx, dy) {
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 5; step++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * step / 5, y: y + dy * step / 5 }],
      });
      await page.waitForTimeout(24);
    }
    await page.waitForTimeout(240);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}

test('all seven missions open with the new environment in both views', { timeout: 120000 }, async () => {
  for (const overview of [false, true]) {
    const page = await mobilePage({ overview });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await open(page);
      const plans = await page.evaluate(async (prefix) => {
        const { MAPS } = await window.System.import(prefix + 'maps.ts');
        return Object.values(MAPS).map(({ id, variant }) => {
          const [level, stage] = variant.split('_');
          return { theme: id === 'store' ? 'shop' : id, variant, query: `?level=${level}&scene=${Number(stage)}` };
        });
      }, modules);
      for (const { theme, variant, query } of plans) {
        await open(page, query);
        await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
        await tap(page, `${variant}/Mission ›`, true);
        await reachIslandKeeper(page, variant.slice(0, 2));
        await target(page, 'Situation');
        await target(page, 'Your task');
        if (theme === 'cafe') await target(page, 'Avery is waiting outside and asks you to collect a small iced latte');
        await tap(page, 'Speaking practice', true);
        if (overview) await target(page, 'Illustrated plan surfaces', true);
        else await page.waitForFunction((theme) => {
          const scene = window.questTest.director.getScene();
          const room = scene?.getChildByName('3D room · ' + theme);
          return room?.getChildByName('Venue architecture and lighting details')?.activeInHierarchy &&
            room?.getChildByName('Painted coast beyond the windows')?.activeInHierarchy;
        }, theme);
        if (theme === 'cafe') {
          await tap(page, 'Task', true);
          await target(page, 'Bring it to Avery.');
          await tap(page, 'Back to mission', true);
        }
        if (overview && theme === 'street') {
          await tap(page, 'Clues', true);
          await tap(page, 'Mission clues/Roadworks notice', true);
          await target(page, 'Lane closed · Bakery');
          const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_tasks_v1'))['street/practice'].state);
          assert.equal(saved.world.works.seen, true);
          assert.equal(await page.evaluate(() => window.micStarts), 0);
        }
      }
      assert.equal(plans.length, 7);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
});

test('ranked A1 scores six spoken replies only after the island beacon is reached', { timeout: 50000 }, async () => {
  const page = await mobilePage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('eqg_progress_v1')));
  try {
    await open(page, '?level=A1&scene=1');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'A1_01_A/Play ranked', true);
    await tap(page, 'Notebook', true);
    await tap(page, 'Menu board', true);
    await target(page, 'The menu lists the drinks');
    await target(page, 'What sizes do you have?');
    await tap(page, 'Close', true);
    await reachIslandKeeper(page, 'A1');
    await tap(page, 'Start conversation', true);
    for (let turn = 1; turn <= 6; turn++) {
      await islandAudio(page);
      await target(page, `Turn ${turn} / 6`);
      const { example } = await islandReply(page);
      if (turn === 4) {
        await target(page, 'Is there anything else you’d like to know?');
        await tap(page, 'Example', true);
        await target(page, example);
        assert.equal(await page.evaluate(() => window.micStarts), 3);
        await tap(page, 'Hide example', true);
        await tap(page, 'Hint', true);
        await target(page, 'Ask one more question about this conversation.');
      }
      await speak(page, example, turn === 1 ? 1650 : 400);
    }
    await islandAudio(page);
    await target(page, 'Dialogue complete · 6 replies');
    assert.equal((await data()).histories.A1_1, undefined);
    assert.equal(await page.evaluate(() => window.micStarts), 6);
    await doIslandWork(page, 'keeper', 'Take it');
    await islandAction(page, 'Land · ferry', 'ferry');
    await islandAction(page, 'Control · ferry', undefined, 'ferry');
    await doIslandWork(page, 'keeper', 'Hand it over');
    await tap(page, 'Land · light', true);
    await target(page, 'Lesson cleared');
    assert.equal((await data()).histories.A1_1.cleared.A1_01_A, 3);
    assert.equal((await data()).resume, undefined);
    const notes = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_scene_notes_v1:A1_01_A')));
    assert.deepEqual(notes, ['object:field-0']);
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
          localStorage.setItem(key, JSON.stringify({
            ...progress, settings: { ...progress.settings, reducedMotion: true }, legacyAccess: ['C2'], resume: saved,
          }));
          return node.example;
        }
        if (node.speaker === 'npc') game.advanceNpc();
        else game.respond({ text: node.example, duration: 4 });
      }
      throw new Error('Cannot prepare the last C2 turn.');
    }, modules);
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'Island 6', true);
    await tap(page, 'C2 lessons', true);
    await tap(page, 'Lesson 1', true);
    await tap(page, 'C2_01_A/Resume ranked', true);
    await reachIslandKeeper(page, 'C2');
    await islandAudio(page);
    await target(page, 'Turn 15 / 15');
    await speak(page, 'The plan is ready.', 3150);
    await target(page, 'Heard: “The plan is ready.”');
    await target(page, 'Could you say that another way?');
    await tap(page, 'Example', true);
    await target(page, example);
    assert.equal(await page.evaluate(() => window.micStarts), 1);
    await speak(page, example, 3150);
    await islandAudio(page);
    await target(page, 'Dialogue complete · 15 replies');
    await islandAction(page, 'Control · star-bridge', undefined, 'star-bridge');
    await doIslandWork(page, 'chart', 'Flag for review');
    await tap(page, 'Land · light', true);
    await target(page, 'Lesson cleared');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_progress_v1')));
    assert.equal(saved.histories.C2_1.cleared.C2_01_A, 2);
    assert.equal(saved.resume, undefined);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('Tom reacts to a different flight as a choice rather than a wrong answer', { timeout: 45000 }, async () => {
  const page = await mobilePage();
  try {
    await open(page);
    await page.evaluate(async (prefix) => {
      const { fetchScene } = await window.System.import(prefix + 'content-assets.ts');
      const { Session } = await window.System.import(prefix + 'session.ts');
      const scene = await fetchScene('A1', 1);
      const game = new Session(scene, scene.variants[1]);
      game.advanceNpc();
      game.respond({ text: "I'm Jamie.", duration: 2 });
      game.advanceNpc();
      const key = 'eqg_progress_v1';
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), resume: game.snapshot() }));
    }, modules);
    await open(page, '?level=A1&scene=1');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'A1_01_B/Resume ranked', true);
    await reachIslandKeeper(page, 'A1');
    await islandAudio(page);
    await tap(page, 'Example', true);
    await target(page, "No, I'm on a different flight.");
    await speak(page, "No, I'm on a different flight.", 600);
    await target(page, 'Ah, a different flight!');
    await target(page, 'Turn 3 / 6');
    const { resume } = await page.evaluate(() => JSON.parse(localStorage.getItem('eqg_progress_v1')));
    assert.equal(resume.responses.at(-1).alternate, true);
    assert.equal(resume.retries, 0);
  } finally { await page.close(); }
});

test('A2, B1, B2 and C1 show the saved turn’s own Example on a phone-sized screen', { timeout: 150000 }, async () => {
  const setup = await mobilePage();
  let cases;
  try {
    await open(setup);
    cases = await setup.evaluate(async (prefix) => {
      const { fetchScene } = await window.System.import(prefix + 'content-assets.ts');
      const { Session } = await window.System.import(prefix + 'session.ts');
      const result = [];
      for (const [level, id, variant, quality] of [
        ['A2', 17, 1, undefined], ['B1', 21, 1, 'ok'], ['B2', 22, 1, 'good'], ['C1', 2, 0, 'good'],
      ]) {
        const scene = await fetchScene(level, id);
        const game = new Session(scene, scene.variants[variant]);
        game.advanceNpc();
        if (quality) {
          const verdict = game.respond({ text: game.node.example, duration: 4, silenceRatio: quality === 'ok' ? 0.31 : 0.1 });
          if (verdict.quality !== quality) throw new Error(`Wrong branch at ${level}-${id}`);
          game.advanceNpc();
        }
        result.push({ level, id, example: game.node.example, saved: game.snapshot() });
      }
      return result;
    }, modules);
  } finally { await setup.close(); }

  for (const { level, id, example, saved } of cases) {
    const page = await mobilePage();
    try {
      await page.addInitScript(({ level, id, saved }) => {
        const key = 'eqg_progress_v1';
        const cleared = Object.fromEntries(Array.from({ length: id - 1 }, (_, index) => [`${level}_${index + 1}`, true]));
        localStorage.setItem(key, JSON.stringify({ version: 2, histories: {}, taskClears: cleared,
          settings: { sound: false, reducedMotion: true, recordMode: 'toggle' }, legacyAccess: [level], resume: saved }));
      }, { level, id, saved });
      await open(page, `?level=${level}&scene=${id}`);
      await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
      await tap(page, 'Resume ranked', true);
      await reachIslandKeeper(page, level);
      await islandAudio(page);
      await target(page, 'Tap to speak');
      await tap(page, 'Example');
      await target(page, example);
      await tap(page, 'Hide example');
      assert.equal(await page.evaluate(() => window.micStarts), 0);
    } finally { await page.close(); }
  }
});

test('first-person café produces an iced cup and hands it to Avery', { timeout: 150000 }, async () => {
  const page = await mobilePage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await open(page, '?level=A1&scene=4');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await enterIslandMission(page, 'A1_04_A', 'Speaking practice');
    await target(page, 'Exploration objective', true);
    await target(page, 'Guide · Counter');
    await tap(page, 'Guide', true);
    await page.waitForFunction(() => {
      const { director, MeshRenderer, AudioSource } = window.questTest;
      const scene = director.getScene();
      const lily = scene.getChildByName('3D room · cafe').children.flatMap(({ children }) => children)
        .find((node) => node.name === 'Lily');
      const features = lily.getComponentsInChildren(MeshRenderer).map(({ node }) => node);
      const mouth = features.find((node) => node.name === 'Speech mouth');
      const smile = features.find((node) => node.name === 'Right mouth corner');
      const eyebrow = features.find((node) => node.name === 'Right eyebrow');
      const viewport = scene.getChildByName('Canvas').getComponentsInChildren(window.questTest.UITransform)
        .find(({ node }) => node.name === 'First-person viewport').node;
      const unobstructed = !viewport.getChildByName('Focus reticle').activeInHierarchy;
      return mouth.scale.y > 0.58 && smile.eulerAngles.z > 5 && eyebrow.position.y > 0.254 &&
        unobstructed && scene.getComponentsInChildren(AudioSource).some((source) => source.playing && source.currentTime > 0);
    });
    await target(page, 'Tap to speak');
    const [focusX, focusY] = await target(page, 'Focus reticle', true);
    const art = await page.evaluate(() => {
      const { director, MeshRenderer } = window.questTest;
      const scene = director.getScene();
      const cafe = scene.getChildByName('3D room · cafe');
      const dimensions = ['Lily', 'Avery'].map((name) => {
        const actor = cafe.children.flatMap(({ children }) => children).find((node) => node.name === name);
        const body = actor.getChildByName('Left leg').getComponent(MeshRenderer).mesh;
        const torso = actor.getChildByName('Breathing torso');
        const head = torso.getChildByName('Face and hair');
        const hair = head.getChildByName('Hair follow-through').getChildByName('Hair volume');
        return { grounded: actor.position.y + body.minPosition.y,
          top: torso.position.y + head.position.y + hair.getComponent(MeshRenderer).mesh.maxPosition.y * head.scale.y };
      });
      const ambient = director.root.pipeline.pipelineSceneData.ambient;
      return { dimensions, fill: ambient.skyColor.x, reflected: ambient.groundAlbedo.x };
    });
    assert.ok(art.fill > 0.6 && art.reflected > 0.3);
    assert.ok(art.dimensions.every(({ grounded, top }) => Math.abs(grounded) < 0.001 && Math.abs(top - 1.65) < 0.007));
    await page.waitForFunction(() => {
      const cc = window.questTest;
      const lily = cc.director.getScene().getChildByName('3D room · cafe').children.flatMap(({ children }) => children)
        .find((node) => node.name === 'Lily');
      const head = lily.getChildByName('Breathing torso').getChildByName('Face and hair');
      const left = head.getChildByName('Left eyelids'), right = head.getChildByName('Right eyelids');
      return left.scale.y < 0.26 && left.scale.y === right.scale.y;
    });
    assert.equal(await page.evaluate(() => {
      const { director, Label } = window.questTest;
      return director.getScene().getComponentsInChildren(Label)
        .some(({ node, string }) => node.activeInHierarchy && string === 'Interact · Counter');
    }), false);
    const vibrations = await page.evaluate(() => window.hapticCount);
    await page.touchscreen.tap(focusX + 90, focusY);
    await page.touchscreen.tap(focusX, focusY);
    assert.equal(await page.evaluate(() => window.hapticCount), vibrations);
    await target(page, 'Tap to speak');
    await tap(page, 'Toggle example', true);
    await target(page, '“Could I get a small iced latte?”');
    await tap(page, 'Toggle example', true);
    await speak(page, 'Could I get a latte over ice?', 425);
    await target(page, 'Noted iced · latte. Tell me the cup size.');
    await speak(page, 'The smallest cup, please.', 425);
    await speak(page, 'Yes, a small iced latte.', 425);
    await target(page, 'The pickup light is on');
    await tap(page, 'Guide', true);
    await target(page, 'Say “Order 12, please,”');
    await speak(page, 'Order twelve, the iced latte, please.', 650);
    const beforePickup = await page.evaluate(() => window.hapticCount);
    await tap(page, 'Take cup');
    const pickup = await page.evaluate(() => {
      const cc = window.questTest;
      const scene = cc.director.getScene();
      const nodes = scene.getComponentsInChildren(cc.MeshRenderer);
      return { held: nodes.some(({ node }) => node.name === 'Iced coffee in hand' && node.activeInHierarchy),
        onTray: nodes.some(({ node }) => node.name === 'Iced drink' && node.activeInHierarchy), vibrations: window.hapticCount };
    });
    assert.deepEqual(pickup, { held: false, onTray: true, vibrations: beforePickup });
    await page.waitForFunction(() => {
      const { director, MeshRenderer } = window.questTest;
      const visible = director.getScene().getComponentsInChildren(MeshRenderer)
        .filter(({ node }) => node.activeInHierarchy).map(({ node }) => node.name);
      return visible.includes('Iced coffee in hand') && visible.includes('Pickup tray') && !visible.includes('Iced drink');
    });
    await tap(page, 'Guide', true);
    await target(page, 'Hand over cup');
    const beforeDelivery = await page.evaluate(() => window.hapticCount);
    const [recipientX, recipientY] = await target(page, 'Focus reticle', true);
    await page.touchscreen.tap(recipientX, recipientY);
    await target(page, 'Mission complete');
    assert.equal(await page.evaluate(() => window.hapticCount), beforeDelivery + 1);
    assert.equal(await page.evaluate(() => {
      const { director, MeshRenderer } = window.questTest;
      return director.getScene().getComponentsInChildren(MeshRenderer)
        .some(({ node }) => {
          if (node.name !== 'Delivered iced drink' || !node.activeInHierarchy || node.parent.name !== 'Carried item') return false;
          for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === 'Avery') return true;
          return false;
        });
    }), true);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('story travel opens its own island lessons and returns to the saved landing', async () => {
  const page = await mobilePage();
  try {
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'Begin journey', true);
    await reachIslandKeeper(page, 'A1');
    await tap(page, 'Start conversation', true);
    await islandAudio(page);
    await tap(page, 'Close', true);
    await tap(page, 'Lessons', true);
    await target(page, 'A1 · Survival English');
    await tap(page, '‹ Isles', true);
    await tap(page, 'Continue journey', true);
    await page.waitForFunction(() => window.questTest.director.getScene().getChildByName('Canvas')
      .getComponent('Quest').voyage.state.at === 'keeper');
    await target(page, 'Keeper · keeper', true);
  } finally { await page.close(); }
});

test('café object labels show the wrong cup and a spoken correction restores its original ticket', { timeout: 95000 }, async () => {
  const page = await mobilePage();
  try {
    await page.addInitScript(() => localStorage.setItem('eqg_tasks_v1', JSON.stringify({
      'cafe/practice': { speaking: true, state: {
        version: 1, id: 'cafe', mode: 'practice', position: { x: 10, y: 5 }, brewMs: 0,
        world: { kind: 'coffee', draft: {}, nextNumber: 13, edits: false, completeUtterance: true, verifiedPickup: true, usedHint: false,
          ticket: { number: 12, order: { drink: 'latte', size: 'small', temp: 'iced' }, phase: 'claimed' } },
      } },
    })));
    await open(page, '?level=A1&scene=4');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await enterIslandMission(page, 'A1_04_A', 'Resume practice');
    await tap(page, 'Places', true);
    await tap(page, 'More places', true);
    await tap(page, 'More places', true);
    await tap(page, 'Other drink on the tray', true);
    await target(page, 'Your receipt · #12 · small iced latte');
    await target(page, 'Cup label · small hot latte');
    await tap(page, 'Take this cup', true);
    await target(page, 'Cup in hand · small hot latte');
    await target(page, 'Guide · Counter');
    await tap(page, 'Guide', true);
    await speak(page, 'Sorry, I ordered it iced.', 470);
    await target(page, 'The barista has replaced the cup.');
    await tap(page, 'Guide', true);
    await speak(page, 'Order twelve, the iced latte.', 480);
    await tap(page, 'Take cup');
    await target(page, 'Guide · Avery');
    await tap(page, 'Guide', true);
    await tap(page, 'Hand over cup');
    await target(page, 'Delivered small iced latte');
  } finally { await page.close(); }
});

test('a weekly challenge opens a ranked island lesson', async () => {
  const page = await mobilePage();
  try {
    await open(page);
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await tap(page, 'A1 lessons', true);
    await tap(page, 'Challenges & ranks', true);
    await tap(page, 'Play weekly challenge', true);
    await tap(page, 'Play weekly', true);
    await reachIslandKeeper(page, 'A1');
    await tap(page, 'Start conversation', true);
    await islandAudio(page);
    await target(page, 'Tap to speak');
  } finally { await page.close(); }
});

test('street players read a physical roadworks notice and talk their way onto the open route', { timeout: 115000 }, async () => {
  const page = await mobilePage();
  try {
    await open(page, '?level=A1&scene=3');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await enterIslandMission(page, 'A1_03_A', 'Speaking practice');
    await target(page, 'Exploration objective', true);
    await target(page, 'Roadworks notice');
    await tap(page, 'Guide', true);
    await target(page, 'Lane closed · Bakery');
    assert.equal(await page.evaluate(() => window.micStarts), 0);
    await tap(page, 'Close', true);
    await target(page, 'Guide · Ask Maya');
    await tap(page, 'Guide', true);
    await speak(page, 'Can you give me directions to the library?', 460);
    await target(page, 'Turn right and go past the flower shop.');
    await speak(page, 'I take a right.', 460);
    await target(page, 'Which shop will you pass?');
    await speak(page, 'I go past the florist.', 460);
    await speak(page, 'Got it, thanks.', 460);
    await target(page, 'Guide · Flower Shop');
    await tap(page, 'Guide', true);
    await tap(page, 'Check landmark');
    await target(page, 'Guide · Library');
    await tap(page, 'Guide', true);
    await tap(page, 'Go through door');
    await target(page, 'Reached Library');
  } finally { await page.close(); }
});

test('spoken proposals move the in-world meeting decision and approval markers', { timeout: 115000 }, async () => {
  const page = await mobilePage();
  try {
    await page.addInitScript(() => localStorage.setItem('eqg_tasks_v1', JSON.stringify({
      'meeting/practice': { speaking: true, state: {
        version: 1, id: 'meeting', mode: 'practice', position: { x: 6, y: 2 }, brewMs: 0,
        world: { kind: 'meeting', plan: 'full-friday', staffing: true, calendar: true, customer: true,
          supports: false, announces: false, compared: false, usedHint: false, signed: false },
      } },
    })));
    await open(page, '?level=B2&scene=1');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await enterIslandMission(page, 'B2_01_A', 'Resume practice');
    await page.waitForFunction(() => window.questTest.director.getScene()?.getChildByName('3D room · meeting')
      ?.getChildByName('Interact · Whiteboard'));
    const snapshot = () => page.evaluate(() => {
      const { director } = window.questTest;
      const board = director.getScene().getChildByName('3D room · meeting').getChildByName('Interact · Whiteboard');
      return { slot: board.getChildByName('Current proposal marker').position.x,
        staffing: board.getChildByName('Staffing agreed').active,
        update: board.getChildByName('Client update agreed').active,
        review: board.getChildByName('Review scheduled').active,
        signed: board.getChildByName('Approved').active };
    });
    assert.ok((await snapshot()).slot < -0.5);
    await tap(page, 'Guide', true);
    await speak(page, 'A full launch needs thirty tickets. Instead, let’s do a limited rollout on Friday with eight.', 500);
    await target(page, 'How will we keep clients informed on Friday?');
    assert.deepEqual(await snapshot(), { slot: 0, staffing: true, update: false, review: false, signed: false });
    await speak(page, 'We can email a progress report to clients on Friday.', 500);
    assert.equal((await snapshot()).update, true);
    await target(page, 'Guide · Project Lead');
    await tap(page, 'Guide', true);
    await target(page, 'Stop guide');
    assert.equal(await page.evaluate(() => {
      const { director, Label } = window.questTest;
      return director.getScene().getComponentsInChildren(Label)
        .some(({ node, string }) => node.activeInHierarchy && string === 'Tap to speak');
    }), false);
    await target(page, 'Say when you will review the decision.');
    await speak(page, 'Let’s check back on Wednesday.', 500);
    assert.equal((await snapshot()).review, true);
    await speak(page, 'Could you sign off on the plan?', 500);
    await target(page, 'Pilot · Fri · Approved');
    assert.equal((await snapshot()).signed, true);
  } finally { await page.close(); }
});

test('the library door waits for hand contact, then swings from its hinge', { timeout: 30000 }, async () => {
  const page = await mobilePage();
  try {
    await page.addInitScript(() => localStorage.setItem('eqg_tasks_v1', JSON.stringify({
      'street/practice': { speaking: true, state: {
        version: 1, id: 'street', mode: 'practice', position: { x: 3, y: 1 }, brewMs: 0,
        world: { kind: 'navigation', id: 'street', stage: 'destination', detour: false, usedHint: false },
      } },
    })));
    await open(page, '?level=A1&scene=3');
    await page.evaluate(async () => { window.questTest = await window.System.import('cc'); });
    await enterIslandMission(page, 'A1_03_A', 'Resume practice');
    await tap(page, 'Guide', true);
    await target(page, 'Go through door');
    const closed = await page.evaluate(() => {
      const { director, MeshRenderer } = window.questTest;
      const leaf = director.getScene().getComponentsInChildren(MeshRenderer).find(({ node }) => node.name === 'Door leaf').node;
      return { angle: leaf.eulerAngles.y, vibrations: window.hapticCount };
    });
    assert.equal(closed.angle, 0);
    await tap(page, 'Go through door');
    assert.equal(await page.evaluate(() => window.hapticCount), closed.vibrations);
    await target(page, 'Mission complete');
    await page.waitForFunction(() => {
      const { director, MeshRenderer } = window.questTest;
      return director.getScene().getComponentsInChildren(MeshRenderer)
        .some(({ node }) => node.name === 'Door leaf' && node.eulerAngles.y > 65);
    });
    assert.equal(await page.evaluate(() => window.hapticCount), closed.vibrations + 1);
  } finally { await page.close(); }
});
