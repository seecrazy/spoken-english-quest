import { _decorator, assetManager, AudioSource, Canvas, Component, game, Graphics, Label, Node, screen, SubContextView, sys, UITransform, view } from 'cc';
import type { AudioClip } from 'cc';
import { MissionSession, MissionStore, missionIds } from '../domain/mission/session';
import type { MissionMode } from '../domain/mission/session';
import { isImmersiveMission, MAPS } from '../domain/mission/maps';
import type { MissionId } from '../domain/mission/maps';
import { fieldPlan } from '../domain/mission/field';
import { fieldObjects } from '../domain/mission/world-props';
import { MissionGame } from './mission/mission-game';
import { loadDialog } from '../domain/dialog';
import { LEVELS, STAGE_COUNT, STAGES_PER_LEVEL, validStage, VARIANT_COUNT } from '../domain/model';
import type { Catalog, DialogueEmotion, Level, Scene, Variant } from '../domain/model';
import { Progress } from '../domain/progress';
import { MISSION_BRIEFS, scenarioBrief } from '../domain/scenario';
import { sceneKey, Session } from '../domain/session';
import { ISLANDS, newIsland, practiceIsland, readIsland, readVoyage, VOYAGE_KEY } from '../domain/voyage';
import type { Island, IslandState, Station } from '../domain/voyage';
import { onSuspended, openVoiceSettings, Voice } from '../voice/voice';
import { launchQuery, publishRank, rankingContext, reward, share, supportsReward, wechatOptions } from '../voice/wechat-platform';
import { expressionFor } from '../domain/mission/expression';
import type { SpeechFrame } from '../domain/mission/performance';
import { prepareFirstPersonMaterial } from './first-person/meshes';
import { Soundtrack } from './sound';
import { fetchCatalog, fetchScene, fetchVoice, fetchVoiceIndex, fetchVoiceMotion, loadBundle } from './content-assets';
import { button, card, color, frame, palette, text } from './draw';
import { dialogueVoiceFallback, missionVoice, pilotVoice } from './voice-lines';
import { IslandArt } from './voyage-art';
import { VoyageGame, voyageButton, voyagePaper } from './voyage-game';
import type { VoyageOptions } from './voyage-game';
import { VoyageBackdrop, voyageRule, voyageTitle } from './voyage-presentation';
import { mixColor, venueDesign } from './venue-design';
import type { Coast } from './venue-design';
import { stageButton, stageColors, stagePostcard } from './venue-ui';
import { scenarioCopy } from './scenario-panel';

const { ccclass, property } = _decorator;
type Challenge = { week: number; preference?: 'last' };
const LEVEL_NAMES = ['Survival English', 'Everyday life', 'Keep it going', 'Make your case', 'Think on your feet', 'Speak with precision'];
function islandLessonColors(index: number) {
  const [sky, , , , , accent] = ISLANDS[index].palette;
  const panel = mixColor(sky, '#221D32', 0.64);
  return { ...stageColors(venueDesign('office')), panel, glass: panel + 'F0', edge: accent + '70', accent };
}
@ccclass('Quest')
export class Quest extends Component {
  @property
  enableWechatRecognition = false;

  private page!: Node;
  private audio!: AudioSource;
  private soundtrack!: Soundtrack;
  private progress = new Progress(sys.localStorage);
  private missionStore = new MissionStore(sys.localStorage);
  private mission?: MissionGame;
  private voyage?: VoyageGame;
  private voyageBackdrop?: VoyageBackdrop;
  private gameMatte?: { pen: Graphics; viewport: [number, number]; fill: string };
  private voyageSave = readVoyage(this.readVoyage());
  private voyageCover?: { art: IslandArt; state: IslandState; lit: boolean; seconds: number; drawn: number };
  private voice!: Voice;
  private removeSuspend?: () => void;
  private catalog?: Catalog;
  private readonly scenes = new Map<string, Scene>();
  private voicePending = false;
  private voicePerformance?: Omit<SpeechFrame, 'seconds'>;
  private timer?: ReturnType<typeof setTimeout>;
  private audioGeneration = 0;
  private screenGeneration = 0;
  private status?: Label;
  private message = '';
  private authorizeBusy = false;

  onLoad(): void {
    game.frameRate = 60;
    this.audio = this.node.addComponent(AudioSource);
    this.soundtrack = new Soundtrack(this.node);
    this.voice = new Voice(this.enableWechatRecognition || wechatOptions().recognition);
    this.removeSuspend = onSuspended(() => this.suspend(), () => this.resumeAudio());
    view.on('canvas-resize', this.resize, this);
    this.loadCatalog();
  }

  onDestroy(): void {
    this.removeSuspend?.();
    this.mission?.dispose();
    this.voyage?.dispose();
    view.off('canvas-resize', this.resize, this);
    this.stopAudio();
    this.soundtrack?.music();
    this.voice?.cancel();
  }

  private resize(): void {
    if (!this.page?.isValid) return;
    const canvas = this.node.getComponent(UITransform)!;
    const safe = sys.getSafeAreaRect(false);
    const width = safe.width > 0 ? Math.min(safe.width, canvas.width) : canvas.width;
    const height = safe.height > 0 ? Math.min(safe.height, canvas.height) : canvas.height;
    const scale = Math.min(width / 750, height / 1334);
    this.page.setScale(scale, scale, 1);
    this.page.setPosition(safe.width > 0 ? safe.center.x - canvas.width / 2 : 0,
      safe.height > 0 ? safe.center.y - canvas.height / 2 : 0);
    this.voyageBackdrop?.resize();
    this.paintGameMatte();
  }

  private paintGameMatte(): void {
    const matte = this.gameMatte;
    if (!matte) return;
    const [start, end] = matte.viewport;
    const scale = this.page.scale.x;
    const size = screen.windowSize;
    const sx = view.getScaleX() * scale, sy = view.getScaleY() * scale;
    if (!size.width || !size.height || !sx || !sy) return;
    const w = size.width / sx, h = size.height / sy;
    const left = Math.min(-375, -w / 2 - this.page.position.x / scale);
    const right = Math.max(375, w / 2 - this.page.position.x / scale);
    const bottom = Math.min(-667, -h / 2 - this.page.position.y / scale);
    const top = Math.max(667, h / 2 - this.page.position.y / scale);
    const pen = matte.pen;
    pen.clear();
    pen.fillColor = color(matte.fill);
    pen.rect(left, 667 - start, right - left, top - 667 + start + 1);
    if (left < -375) pen.rect(left, 667 - end, -375 - left, end - start);
    if (right > 375) pen.rect(375, 667 - end, right - 375, end - start);
    pen.fill();
    const margin = 667 - end - bottom;
    for (let band = 0; band < 19; band++) {
      pen.fillColor = color(mixColor(matte.fill, '#15172A', (18 - band) / 48));
      pen.rect(left, bottom + band * margin / 19, right - left, margin / 19 + 0.3);
      pen.fill();
    }
  }

  update(dt: number): void {
    this.soundtrack.duck(dt, this.voicePending || this.audio.playing);
    if (this.voyage) { this.voyage.update(dt); return; }
    if (this.voyageCover && !this.reducedMotion()) {
      const cover = this.voyageCover;
      cover.seconds += Math.min(0.06, dt);
      if (cover.seconds - cover.drawn > 0.1) {
        cover.art.draw(cover.state, cover.art.point(cover.state.at, cover.state), cover.seconds, undefined, cover.lit);
        cover.drawn = cover.seconds;
      }
    }
    this.mission?.update(dt);
  }

  private voiceFrame(): SpeechFrame | undefined {
    if (!this.audio.playing || !this.voicePerformance) return;
    return { ...this.voicePerformance, seconds: this.audio.currentTime };
  }

  private reducedMotion(): boolean {
    return this.progress.settings.reducedMotion ??
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  private surface(fill = palette.paper, viewport?: [number, number], paintedIsland?: number | Coast): Node {
    this.gameMatte = undefined;
    this.voyage?.dispose();
    this.voyage = undefined;
    this.voyageCover = undefined;
    if (this.voyageBackdrop) {
      this.voyageBackdrop.node.removeFromParent();
      this.voyageBackdrop.node.destroy();
      this.voyageBackdrop = undefined;
    }
    this.mission?.dispose();
    this.mission = undefined;
    if (this.page?.isValid) {
      this.page.removeFromParent();
      this.page.destroy();
    }
    this.page = new Node('Quest screen');
    this.page.layer = this.node.layer;
    this.node.addChild(this.page);
    this.page.addComponent(UITransform).setContentSize(750, 1334);
    this.resize();
    const camera = this.node.getComponent(Canvas)?.cameraComponent;
    if (camera) camera.clearColor = color(fill);
    if (viewport) {
      const pen = frame(this.page, 'Full-screen stage surround', 0, 0, 750, 1334).addComponent(Graphics);
      this.gameMatte = { pen, viewport, fill };
      this.paintGameMatte();
    } else if (paintedIsland === undefined) card(this.page, 0, 0, 750, 1334, fill, 0);
    else this.voyageBackdrop = new VoyageBackdrop(this.node, paintedIsland);
    this.status = undefined;
    return this.page;
  }

  private loadCatalog(): void {
    const root = this.surface();
    text(root, 'Speaking Quest', 45, 450, 660, 110, 54, palette.ink, true, true);
    text(root, 'Loading stages…', 45, 580, 660, 55, 27, palette.muted, false, true);
    void fetchCatalog().then((asset) => {
      if (!this.isValid) return;
      this.catalog = asset;
      this.progress.visit();
      const query = launchQuery();
      const level = query.level as Level, id = Number(query.scene);
      if (validStage(level, id)) {
        const back = () => this.islandLessons(LEVELS.indexOf(level), Math.floor((id - 1) / 5));
        back();
        void this.loadScene(level, id, back);
      } else this.voyageHome();
    }).catch(() => {
      if (!root.isValid) return;
      text(root, 'Could not load the stage list.', 45, 645, 660, 60, 27, palette.error, false, true);
      button(root, 'Retry', 250, 735, 250, 70, () => this.loadCatalog(), true);
    });
  }

  private readVoyage(): string | null {
    try { return sys.localStorage.getItem(VOYAGE_KEY); }
    catch { return null; }
  }

  private saveVoyage(): void {
    try { sys.localStorage.setItem(VOYAGE_KEY, JSON.stringify(this.voyageSave)); }
    catch { /* The current voyage remains playable while storage is unavailable. */ }
  }

  private voyageHome(index = this.voyageSave.last): void {
    this.screenGeneration++;
    this.soundtrack.music(this.progress.settings.sound ? 'map' : undefined);
    const island = ISLANDS[index];
    const root = this.surface(island.palette[0], undefined, index);
    const unlocked = index === 0 || this.voyageSave.lit.includes(index - 1);
    const lit = this.voyageSave.lit.includes(index);
    const art = new IslandArt(root, island, 0, 1054);
    const replay = this.voyageSave.replays[index];
    const state = replay ?? this.voyageSave.islands[index] ?? newIsland();
    art.draw(state, art.point(state.at, state), 0, undefined, lit && !replay);
    this.voyageCover = { state, art, lit: lit && !replay, seconds: 0, drawn: 0 };
    text(root, 'S P E A K I N G   Q U E S T', 49, 48, 652, 34, 19, '#FFF0D9', true, true);
    voyageTitle(root, 'Echo Isles', 45, 87, 660, 146, 119, voyagePaper, true);
    voyageRule(root, 375, 256, 137);
    const panel = frame(root, 'Navigate the isles', 32, 856, 686, 456);
    voyageTitle(panel, island.title, 22, 6, 642, 66, 54, voyagePaper, true);
    if (!unlocked) text(panel, 'Restore the previous island’s light to continue.', 24, 80, 638, 42, 23, '#F4E6DC', false, true);
    else if (lit && !replay) text(panel, 'Light restored', 24, 75, 638, 38, 21, '#F8D6A5', true, true);
    else {
      const length = text(panel, '', 24, 75, 638, 36, 22, '#F4E6DC', false, true);
      void Promise.all(island.stations.map((station) => this.loadIslandDialogue(station))).then((lessons) => {
        if (!length.isValid || !length.node.activeInHierarchy) return;
        const turns = lessons.reduce((total, { variant }) => total + variant.rounds, 0);
        length.string = `${turns} speaking turns`;
      }).catch(() => {});
    }
    if (unlocked) {
      const label = lit ? replay ? 'Continue replay' : 'Replay island'
        : this.voyageSave.islands[index] ? 'Continue journey' : 'Begin journey';
      voyageButton(panel, label, 107, 110, 472, 104, () => this.playVoyage(index, lit), true);
    }
    ISLANDS.forEach((_, n) => {
      const button = voyageButton(panel, LEVELS[n], 8 + n * 113, 234, 105, 104,
        () => this.voyageHome(n), n === index, 'island');
      button.name = `Island ${n + 1}`;
      if (this.voyageSave.lit.includes(n)) text(button, '✦', 68, 4, 27, 31, 21, '#FFE2AE', true, true);
    });
    voyageRule(panel, 343, 350, 550, '#FFE2B54D');
    voyageButton(panel, `${LEVELS[index]} lessons`, 48, 356, 275, 104, () => this.islandLessons(index), false, 'plain');
    voyageButton(panel, 'Settings', 365, 356, 275, 104, () => this.settings(() => this.voyageHome(index)), false, 'plain');
  }

  private playVoyage(index: number, restart = false): void {
    const island = ISLANDS[index];
    if (!island || (index > 0 && !this.voyageSave.lit.includes(index - 1))) return;
    this.voyageSave.last = index;
    const replay = restart || Boolean(this.voyageSave.replays[index]);
    const state = (replay ? this.voyageSave.replays[index] : this.voyageSave.islands[index]) ?? newIsland();
    const wasLit = this.voyageSave.lit.includes(index);
    // Completed islands stay unlocked when replayed.
    const save = (position: IslandState, lit: boolean) => {
      if (replay && !lit) this.voyageSave.replays[index] = position;
      else {
        delete this.voyageSave.replays[index];
        this.voyageSave.islands[index] = position;
      }
      if (lit && !this.voyageSave.lit.includes(index)) {
        this.voyageSave.lit.push(index);
        this.voyageSave.last = Math.min(index + 1, ISLANDS.length - 1);
      }
      this.saveVoyage();
    };
    save(state, wasLit && !replay);
    this.openIsland(island, state, index, {
      lit: wasLit && !replay, save,
      leave: () => this.voyageHome(index), lessons: () => this.islandLessons(index),
      advance: () => index + 1 < ISLANDS.length ? this.playVoyage(index + 1) : this.voyageHome(index),
      last: index === ISLANDS.length - 1,
    });
  }

  private openIsland(island: Island, state: IslandState, index: number,
    controls: Pick<VoyageOptions, 'lit' | 'lesson' | 'lessons' | 'destination' | 'save' | 'leave' | 'advance' | 'last'>, coast?: Coast): void {
    this.screenGeneration++;
    this.stopAudio();
    const root = this.surface(island.palette[0], undefined, coast ?? index);
    this.soundtrack.music(this.progress.settings.sound ? 'isles' : undefined);
    this.voyage = new VoyageGame(root, {
      island, state, index, ...controls,
      reduced: this.reducedMotion(), settings: this.progress.settings, voice: this.voice,
      load: (station) => this.loadIslandDialogue(station),
      speak: (node, ended, failed) => {
        this.stopAudio();
        const emotion = expressionFor(node.line, node.expression);
        this.playVoice(async () => {
          try { return { clip: await fetchVoice(node.audio), key: node.audio, emotion }; }
          catch (error) {
            const fallback = dialogueVoiceFallback(node);
            if (!fallback) throw error;
            return { clip: await fetchVoice(fallback.audio), key: fallback.audio, emotion };
          }
        }, ended, failed);
      },
      silence: () => this.stopAudio(),
      effect: (effect) => { if (this.progress.settings.sound) this.soundtrack.play(effect); },
    });
  }

  private async loadIslandDialogue({ lesson }: Station): Promise<{ scene: Scene; variant: Variant }> {
    const key = sceneKey(lesson.level, lesson.id);
    const scene = this.scenes.get(key) ?? await fetchScene(lesson.level, lesson.id);
    this.scenes.set(key, scene);
    const variant = scene.variants.find(({ id }) => id === lesson.variant);
    if (!variant) throw new Error('This dialogue could not be found.');
    return { scene, variant };
  }

  private islandLessons(index: number, page?: number): void {
    this.screenGeneration++;
    this.soundtrack.music(this.progress.settings.sound ? 'map' : undefined);
    const level = LEVELS[index], island = ISLANDS[index];
    const entries = this.catalog![level];
    const resume = this.progress.resume;
    const savedScene = typeof resume?.scene === 'string' ? resume.scene : '';
    const savedId = Number(savedScene.split('_')[1]);
    const hasResume = this.voice.canRecognize && savedScene.startsWith(`${level}_`) && this.progress.unlocked(level, savedId);
    const current = page ?? (hasResume ? Math.floor((savedId - 1) / 5) : 0);
    const start = current * 5;
    const root = this.surface(island.palette[0], undefined, index);
    const scheme = islandLessonColors(index);
    stageButton(root, '‹ Isles', 40, 47, 151, 104, scheme, () => this.voyageHome(index));
    stageButton(root, 'Challenges & ranks', 432, 47, 278, 104, scheme,
      () => this.activities(() => this.islandLessons(index, current)));
    voyageTitle(root, island.title, 40, 148, 670, 86, 68, voyagePaper, true);
    text(root, `${level} · ${LEVEL_NAMES[index]}`, 42, 236, 666, 55, 28, scheme.accent, true, true);
    entries.slice(start, start + 5).forEach((entry, offset) => {
      const id = start + offset + 1;
      const row = card(root, 40, 319 + offset * 149, 670, 133, scheme.glass, 22, scheme.edge);
      row.name = `Lesson ${id}`;
      text(row, String(id).padStart(2, '0'), 15, 19, 66, 87, 30, scheme.accent, true, true);
      voyageTitle(row, entry.title, 103, 12, 454, 57, 41, scheme.paper);
      text(row, entry.objective, 105, 73, 432, 45, 24, scheme.muted);
      const stars = this.progress.stars(level, id);
      const label = hasResume && savedId === id ? 'Resume ›' : stars ? '★'.repeat(stars) : '›';
      text(row, label, 550, 23, 105, 83, 24, scheme.accent, true, true);
      if (entry.playable) row.on(Node.EventType.TOUCH_END, () => void this.loadScene(level, id, () => this.islandLessons(index, current)));
    });
    const pageButton = (label: string, x: number, target: number, show: boolean) => {
      if (show) stageButton(root, label, x, 1090, 160, 104, scheme, () => this.islandLessons(index, target));
    };
    pageButton('Previous', 40, current - 1, current > 0);
    pageButton('Next', 550, current + 1, start + 5 < entries.length);
    stageButton(root, `${start + 1}–${Math.min(start + 5, entries.length)} / ${entries.length}`, 215, 1090, 320, 104, scheme,
      () => this.lessonRanges(index, current));
    this.status = text(root, this.progress.storageFailed ? 'Progress could not be saved.' : '', 40, 1212, 670, 70, 25, scheme.alert, false, true);
  }

  private lessonRanges(index: number, current: number): void {
    this.screenGeneration++;
    const island = ISLANDS[index], scheme = islandLessonColors(index), level = LEVELS[index];
    const total = STAGES_PER_LEVEL[level];
    const root = this.surface(island.palette[0], undefined, index);
    stageButton(root, '‹ Lessons', 40, 47, 167, 104, scheme, () => this.islandLessons(index, current));
    voyageTitle(root, `${level} lessons`, 40, 151, 670, 95, 73, voyagePaper, true);
    for (let page = 0; page < Math.ceil(total / 5); page++) {
      const low = page * 5 + 1;
      stageButton(root, `${low}–${Math.min(total, low + 4)}`, 40 + (page % 4) * 171, 270 + Math.floor(page / 4) * 120,
        157, 104, scheme, () => this.islandLessons(index, page), current === page);
    }
  }

  private async loadScene(level: Level, id: number, back: () => void, challenge?: Challenge): Promise<void> {
    const generation = ++this.screenGeneration;
    const key = sceneKey(level, id);
    if (this.status) this.status.string = 'Opening lesson…';
    try {
      const scene = this.scenes.get(key) ?? await fetchScene(level, id);
      if (generation !== this.screenGeneration || !this.isValid) return;
      this.scenes.set(key, scene);
      this.lessonLocations(scene, back, challenge);
    } catch {
      if (generation === this.screenGeneration && this.status) this.status.string = 'Could not open the lesson. Try again.';
    }
  }

  private lessonLocations(scene: Scene, back: () => void, challenge?: Challenge): void {
    this.screenGeneration++;
    this.soundtrack.music(this.progress.settings.sound ? 'map' : undefined);
    const index = LEVELS.indexOf(scene.level), scheme = islandLessonColors(index);
    const root = this.surface(ISLANDS[index].palette[0], undefined, index);
    stageButton(root, '‹ Lessons', 40, 47, 168, 104, scheme, back);
    text(root, `${scene.level} · Lesson ${scene.id}`, 466, 68, 244, 56, 24, scheme.accent, true, true);
    voyageTitle(root, scene.title, 40, 157, 670, 106, 71, voyagePaper, true);
    text(root, scene.objective, 48, 271, 654, 67, 27, scheme.paper, false, true);
    const returnToLocations = () => this.lessonLocations(scene, back, challenge);
    const canRank = this.voice.canRecognize && (challenge !== undefined || this.progress.unlocked(scene.level, scene.id));
    const resume = this.progress.resume;
    const tasks = missionIds(scene.level, scene.id);
    const size = scene.variants.length;
    const featured = challenge ? scene.variants[((challenge.week + (challenge.preference ? 1 : 0)) % size + size) % size] : undefined;
    const variants = featured ? [featured] : scene.variants;
    variants.forEach((variant, offset) => {
      const colors = stageColors(venueDesign(variant.theme));
      const panel = card(root, 40, 353 + offset * 269, 670, 246, colors.glass, 25, colors.edge);
      panel.name = variant.id;
      stagePostcard(panel, variant.theme, 16, 17, 120, colors);
      voyageTitle(panel, variant.location, 160, 9, 486, 69, 45, colors.paper);
      const stars = this.progress.history(scene.level, scene.id).cleared[variant.id];
      const detail = `${variant.character} · ${variant.rounds} turns${stars ? ` · ${'★'.repeat(stars)}` : ''}`;
      text(panel, detail, 164, 80, 485, 42, 24, colors.accent);
      const practiced = this.voyageSave.practice[variant.id];
      const mission = !challenge && tasks.find((id) => MAPS[id].variant === variant.id);
      const ranked = challenge ? challenge.week === -1 ? 'Play trial' : 'Play weekly'
        : resume?.variant === variant.id ? 'Resume ranked' : 'Play ranked';
      const width = mission && canRank ? 202 : canRank || mission ? 307 : 624;
      stageButton(panel, practiced ? 'Resume practice' : 'Speaking practice', 23, 124, width, 102, colors,
        () => this.playIslandLesson(scene, variant, returnToLocations, false), !canRank);
      if (canRank) stageButton(panel, ranked, 33 + width, 124, width, 102, colors,
        () => this.playIslandLesson(scene, variant, returnToLocations, true, challenge), true);
      if (mission) stageButton(panel, 'Mission ›', 23 + (canRank ? 2 : 1) * (width + 10), 124, width, 102, colors,
        () => this.islandMission(scene, variant, mission, returnToLocations));
    });
    if (!this.voice.canRecognize) text(root, 'Listen to the NPC and say each reply aloud.',
      45, 1178, 660, 62, 23, scheme.paper, false, true);
  }

  private playIslandLesson(scene: Scene, variant: Variant, back: () => void, ranked: boolean, challenge?: Challenge): void {
    const island = practiceIsland(scene, variant);
    const index = LEVELS.indexOf(scene.level), station = island.stations[0].at;
    const saved = ranked ? this.progress.resume : undefined;
    const resume = ranked && !challenge && saved?.variant === variant.id ? saved : undefined;
    const position = readIsland(island, ranked ? resume && this.voyageSave.ranked : this.voyageSave.practice[variant.id]);
    const state = ranked && (!position?.dialogue?.[station] || (resume?.node !== null && position.seals.includes(station)))
      ? newIsland() : position ?? newIsland();
    if (resume) (state.dialogue ??= {})[station] = resume;
    this.openIsland(island, state, index, {
      lit: false, last: false, leave: back, advance: back,
      lesson: {
        stage: `${scene.level} · ${scene.id}`, scenario: scenarioBrief(scene, variant), ranked,
        variant, notes: fieldObjects(variant.theme, fieldPlan(variant.theme, variant.id), variant.id),
        finish: (position) => {
          const checkpoint = position.dialogue?.[station];
          if (ranked && checkpoint) return this.scoreIslandLesson(new Session(scene, variant, checkpoint), challenge);
        },
        share: () => share(`Speaking Quest · ${scene.title}`, `level=${scene.level}&scene=${scene.id}`),
      },
      save: (position, lit) => {
        if (ranked) {
          if (challenge) return;
          const checkpoint = position.dialogue?.[station];
          if (lit) delete this.voyageSave.ranked;
          else if (checkpoint) {
            this.progress.checkpoint(checkpoint);
            this.voyageSave.ranked = position;
          }
        } else if (lit) delete this.voyageSave.practice[variant.id];
        else this.voyageSave.practice[variant.id] = position;
        this.saveVoyage();
      },
    }, venueDesign(variant.theme).coast);
  }

  private scoreIslandLesson(session: Session, challenge?: Challenge): string | undefined {
    const result = session.result;
    if (!result) return;
    if (!challenge) {
      this.progress.complete(session.scene.level, session.scene.id, session.variant.id, result.stars);
      const { stars, variants, highest } = this.progress.totals();
      publishRank(stars, variants, highest);
    } else if (challenge.week !== -1) this.progress.completeWeekly(challenge.week, result.stars);
    return `${'★'.repeat(result.stars)}${'☆'.repeat(3 - result.stars)}${challenge && challenge.week !== -1 ? ' · Weekly result saved' : ''}`;
  }

  private islandMission(scene: Scene, variant: Variant, id: MissionId, back: () => void): void {
    const island = practiceIsland(scene, variant);
    const state = newIsland();
    const index = LEVELS.indexOf(scene.level);
    const land = () => this.openIsland(island, state, index, {
      lit: false, last: false, leave: back, advance: back, save: () => {},
      destination: { title: MAPS[id].title, scenario: MISSION_BRIEFS[id], arrive: () => this.missionDoor(scene, id, land) },
    }, venueDesign(id).coast);
    this.message = '';
    land();
  }

  private missionDoor(scene: Scene, id: MissionId, back: () => void): void {
    this.screenGeneration++;
    const venue = venueDesign(id), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    stageButton(root, '‹ Island', 40, 47, 161, 104, scheme, back);
    voyageTitle(root, MAPS[id].title, 42, 154, 666, 140, 74, scheme.paper, true);
    const panel = card(root, 40, 310, 670, 756, scheme.glass, 30, scheme.edge);
    stagePostcard(panel, id, 249, 22, 156, scheme);
    const after = scenarioCopy(panel, MISSION_BRIEFS[id], 30, 211, 610, scheme.paper, scheme.accent);
    if (this.voice.canRecognize) {
      const enter = (mode: MissionMode) => {
        this.message = '';
        void this.authorizeMission(scene, id, mode, back, () => this.missionDoor(scene, id, back));
      };
      const practice = this.missionStore.resume(id, 'practice');
      stageButton(panel, practice ? 'Resume practice' : 'Speaking practice', 29, after, 612, 94, scheme, () => enter('practice'));
      if (this.progress.unlocked(scene.level, scene.id)) {
        const saved = this.missionStore.resume(id, 'official');
        stageButton(panel, saved ? 'Resume mission' : 'Play mission', 29, after + 104, 612, 94, scheme, () => enter('official'), true);
      }
    } else text(panel, 'This mission needs speech recognition. The island lesson also supports reading replies aloud.',
      35, after, 600, 124, 27, scheme.paper, false, true);
    if (this.message) text(root, this.message, 44, 1091, 662, 100, 25, scheme.alert, false, true);
  }

  private activities(back: () => void): void {
    this.screenGeneration++;
    const root = this.surface();
    button(root, '‹ Lessons', 40, 62, 150, 72, back);
    text(root, 'Challenges & ranks', 40, 155, 670, 92, 52, palette.ink, true);
    const scores = this.progress.totals();
    const visit = this.progress.visit();
    const week = Math.floor((Date.now() / 86400000 + 3) / 7);
    const levelSize = STAGES_PER_LEVEL[scores.highest];
    const challenge = (week % levelSize + levelSize) % levelSize + 1;
    text(root, `Stars ${scores.stars}/${STAGE_COUNT * 3} · Variants ${scores.variants}/${VARIANT_COUNT}`, 40, 258, 670, 72, 30, palette.ink, true);
    text(root, `Streak: ${visit.streak} days`, 40, 334, 670, 68, 27, palette.muted);
    text(root, visit.weeklyWeek === week ? `Weekly best: ${visit.weeklyBest} stars` : 'A new speaking challenge every week.', 40, 422, 670, 68, 27, palette.muted);
    text(root, scores.stars === STAGE_COUNT * 3 ? 'All three-star results earned' : visit.streak >= 7 ? 'Seven-day challenge unlocked' : '', 40, 1003, 670, 62, 29, palette.green);
    button(root, 'Play weekly challenge', 40, 515, 670, 78, () => {
      const level = scores.highest;
      void this.loadScene(level, challenge, () => this.activities(back), { week, preference: visit.streak >= 7 ? 'last' : undefined });
    }, true);
    this.status = text(root, '', 40, 814, 670, 100, 24, palette.error);
    const rank = rankingContext();
    if (rank) {
      button(root, 'Friends leaderboard', 40, 627, 322, 72, () => this.ranking(false, () => this.activities(back)));
      button(root, 'Dialogue collection', 389, 627, 322, 72, () => this.ranking(true, () => this.activities(back)));
    }
    if (supportsReward()) button(root, 'Watch to try a later stage', 40, 730, 670, 68, () => {
      const gen = this.screenGeneration;
      void reward().then((granted) => {
        if (!granted || gen !== this.screenGeneration || !this.isValid) return;
        const level = LEVELS[Math.min(LEVELS.indexOf(scores.highest) + 1, LEVELS.length - 1)];
        void this.loadScene(level, 1, () => this.activities(back), { week: -1 });
      });
    });
  }

  private ranking(variants: boolean, back: () => void): void {
    const root = this.surface();
    button(root, '‹ Challenges', 40, 60, 165, 72, back);
    text(root, variants ? 'Friends · Dialogues' : 'Friends · Stars', 42, 157, 667, 80, 48, palette.ink, true);
    const context = rankingContext();
    if (!context) return;
    const layout = frame(root, 'Friend ranking', 42, 270, 666, 870);
    layout.addComponent(SubContextView);
    context.postMessage({ type: 'eqg-ranking', variants });
  }

  private settings(back: () => void): void {
    this.screenGeneration++;
    const root = this.surface();
    button(root, '‹ Isles', 40, 67, 128, 60, back);
    text(root, 'Settings', 42, 173, 660, 80, 53, palette.ink, true);
    const settings = this.progress.settings;
    text(root, 'Microphone controls', 45, 275, 640, 53, 32, palette.ink, true);
    button(root, 'Hold to speak', 45, 338, 314, 65, () => {
      this.progress.setSettings({ ...settings, recordMode: 'hold' });
      this.settings(back);
    }, settings.recordMode === 'hold');
    button(root, 'Tap to start / stop', 390, 338, 314, 65, () => {
      this.progress.setSettings({ ...settings, recordMode: 'toggle' });
      this.settings(back);
    }, settings.recordMode === 'toggle');
    text(root, 'Music and effects', 45, 438, 298, 48, 28, palette.ink, true);
    button(root, settings.sound ? 'On' : 'Off', 45, 491, 314, 65, () => {
      this.progress.setSettings({ ...settings, sound: !settings.sound });
      this.soundtrack.music(!settings.sound ? 'map' : undefined);
      this.settings(back);
    }, settings.sound);
    const voiceInfo = this.voice.provider === 'browser' ? 'Your browser may send speech to its recognition service.'
      : this.voice.provider === 'plugin' ? 'Speech recognition is provided by WeChat.' : 'Speech recognition is unavailable on this device.';
    text(root, 'Scene motion', 390, 438, 298, 48, 28, palette.ink, true);
    const fewerEffects = this.reducedMotion();
    button(root, fewerEffects ? 'Reduced motion' : 'Full motion', 390, 491, 314, 65, () => {
      this.progress.setSettings({ ...settings, reducedMotion: !fewerEffects });
      this.settings(back);
    }, !fewerEffects);
    text(root, 'Mission camera', 45, 589, 640, 48, 29, palette.ink, true);
    const viewMode = settings.presentation ?? 'first-person';
    for (const [index, value] of (['first-person', 'overview'] as const).entries()) {
      button(root, value === 'overview' ? 'Overview' : 'First person', 45 + index * 345, 646, 314, 65, () => {
        this.progress.setSettings({ ...settings, presentation: value });
        this.settings(back);
      }, viewMode === value);
    }
    text(root, 'Look sensitivity', 45, 747, 640, 48, 29, palette.ink, true);
    for (const [index, value] of (['slow', 'normal', 'fast'] as const).entries()) {
      button(root, ['Slow', 'Normal', 'Fast'][index], 45 + index * 224, 805, 210, 64, () => {
        this.progress.setSettings({ ...settings, lookSensitivity: value });
        this.settings(back);
      }, (settings.lookSensitivity ?? 'normal') === value);
    }
    text(root, 'Move with the left stick. Drag to look. Use Guide for one-handed play.', 45, 890, 660, 70, 23, palette.muted);
    text(root, voiceInfo, 45, 981, 660, 60, 23, palette.muted);
    button(root, 'Microphone settings', 45, 1049, 249, 70, () => {
      if (!openVoiceSettings()) this.message = 'Manage your microphone in the site settings.';
      this.settings(back);
    });
    text(root, this.message, 45, 1146, 660, 85, 25, palette.muted);
  }

  private async authorizeMission(scene: Scene, id: MissionId, mode: MissionMode, back: () => void, retry: () => void): Promise<void> {
    if (this.authorizeBusy || !this.voice.canRecognize) return;
    const generation = this.screenGeneration;
    this.authorizeBusy = true;
    try {
      await this.voice.requestAccess();
      if (this.progress.settings.presentation !== 'overview') await prepareFirstPersonMaterial();
      if (isImmersiveMission(id)) await loadBundle('cast').catch(() => undefined);
      const voices = await fetchVoiceIndex().catch(() => ({}));
      if (this.isValid && generation === this.screenGeneration) this.enterMission(scene, id, mode, voices, back);
    } catch (error) {
      if (this.isValid && generation === this.screenGeneration) {
        this.message = error instanceof Error ? error.message : 'Microphone access is unavailable.';
        retry();
      }
    } finally {
      this.authorizeBusy = false;
    }
  }

  private enterMission(scene: Scene, id: MissionId, mode: MissionMode, voices: Record<string, string>, back: () => void, restart = false): void {
    this.screenGeneration++;
    this.stopAudio();
    this.soundtrack.music();
    this.message = '';
    const camera = this.progress.settings.presentation === 'overview' ? undefined : this.node.getComponent(Canvas)?.cameraComponent;
    const venue = venueDesign(id);
    const root = this.surface(stageColors(venue).background, camera ? isImmersiveMission(id) ? [199, 1229] : [215, 943] : undefined,
      camera ? undefined : venue.coast);
    const session = new MissionSession(id, mode, restart ? undefined : this.missionStore.resume(id, mode));
    const sourceVariant = scene.variants.find((item) => item.id === session.map.variant);
    const replies = new Map<string, string>();
    if (sourceVariant) {
      for (const node of Object.values(loadDialog(sourceVariant).nodes)) {
        if (node.speaker === 'npc' && !node.spokenFallback) replies.set(node.line, node.audio);
      }
    }
    let lastVoice = '';
    this.mission = new MissionGame(root, session, {
      voice: this.voice,
      camera: camera ?? undefined,
      settings: this.progress.settings,
      store: this.missionStore,
      leave: back,
      replay: () => this.enterMission(scene, id, mode, voices, back, true),
      speak: (line, target, replay) => {
        const fallback = missionVoice(id, target, line, replies);
        const preferred = pilotVoice(id, line);
        const voice = preferred && (voices[preferred.audio] || assetManager.getBundle('cast')?.getInfoWithPath(`voice/${preferred.audio.slice(4)}`))
          ? preferred : fallback;
        if (!voice) return;
        const key = `${target}/${voice.audio}`;
        if (!replay && lastVoice === key) return voice.line;
        lastVoice = key;
        this.stopAudio();
        this.playVoice(async () => {
          try { return { clip: await fetchVoice(voice.audio), key: voice.audio, emotion: expressionFor(voice.line) }; }
          catch (error) {
            if (!fallback || fallback.audio === voice.audio) throw error;
            return { clip: await fetchVoice(fallback.audio), key: fallback.audio, emotion: expressionFor(fallback.line) };
          }
        }, () => {}, () => this.mission?.voiceUnavailable());
        return voice.line;
      },
      silence: () => this.stopAudio(),
      talking: () => this.voicePending || this.audio.playing,
      performance: () => this.voiceFrame(),
      reducedMotion: this.reducedMotion(),
      effect: (effect) => { if (this.progress.settings.sound) this.soundtrack.play(effect); },
      finished: (stars) => {
        if (mode === 'official') {
          this.progress.complete(scene.level, scene.id, session.map.variant, stars);
          const totals = this.progress.totals();
          publishRank(totals.stars, totals.variants, totals.highest);
        }
        if (this.progress.settings.sound) this.soundtrack.play('passed');
      },
    });
  }

  private playVoice(load: () => Promise<{ clip: AudioClip; key: string; emotion: DialogueEmotion }>, ended: () => void, failed: () => void): void {
    const generation = this.audioGeneration;
    this.voicePending = true;
    let done = false;
    const finish = () => {
      if (done || generation !== this.audioGeneration) return;
      done = true;
      this.stopAudio();
      ended();
    };
    const missing = () => {
      if (done || generation !== this.audioGeneration || !this.isValid) return;
      failed();
      finish();
    };
    this.timer = setTimeout(missing, 7000);
    const profiles = fetchVoiceMotion();
    void load().then(({ clip, key, emotion }) => {
      if (generation !== this.audioGeneration || done || !this.isValid) return;
      clearTimeout(this.timer);
      this.audio.clip = clip;
      const duration = clip.getDuration();
      this.voicePerformance = { id: generation, duration, emotion };
      void profiles.then((table) => {
        if (generation === this.audioGeneration && !done) this.voicePerformance = { id: generation, duration, emotion, timing: table?.[key] };
      });
      this.audio.node.once(AudioSource.EventType.ENDED, finish, this);
      this.timer = setTimeout(finish, Math.max(1250, (duration + 0.65) * 1000));
      this.audio.play();
    }).catch(missing);
  }

  private stopAudio(): void {
    this.audioGeneration++;
    this.voicePending = false;
    this.voicePerformance = undefined;
    clearTimeout(this.timer);
    if (this.audio?.isValid) {
      this.audio.node.off(AudioSource.EventType.ENDED, undefined, this);
      this.audio.stop();
    }
  }

  private suspend(): void {
    if (this.voyage) this.voyage.suspend();
    if (this.mission) this.mission.suspend();
    this.soundtrack.music();
  }

  private resumeAudio(): void {
    if (this.voyage) {
      this.soundtrack.music(this.progress.settings.sound ? 'isles' : undefined);
      this.voyage.resumeAudio();
    } else this.mission?.resumeAudio();
  }
}
