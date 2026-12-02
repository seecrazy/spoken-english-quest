import { _decorator, assetManager, AudioSource, Canvas, Component, game, Label, Node, SubContextView, sys, tween, UITransform, Vec3, view } from 'cc';
import type { AudioClip } from 'cc';
import { MissionSession, MissionStore, missionIds } from '../domain/mission/session';
import type { MissionMode } from '../domain/mission/session';
import { isImmersiveMission, MAPS } from '../domain/mission/maps';
import type { MissionId } from '../domain/mission/maps';
import { MissionGame } from './mission/mission-game';
import { loadDialog, pickVariant } from '../domain/dialog';
import { LEVELS, ROUND_LIMIT, STAGE_COUNT, STAGES_PER_LEVEL, validStage, VARIANT_COUNT } from '../domain/model';
import type { Catalog, DialogueEmotion, Level, NpcNode, Scene, Variant, VoiceSample } from '../domain/model';
import { Progress } from '../domain/progress';
import { sceneKey, Session } from '../domain/session';
import type { Checkpoint } from '../domain/session';
import { ISLANDS, newIsland, readVoyage, VOYAGE_KEY } from '../domain/voyage';
import type { IslandState } from '../domain/voyage';
import { heardReply, onSuspended, openVoiceSettings, Voice } from '../voice/voice';
import { launchQuery, publishRank, rankingContext, reward, share, supportsReward, wechatOptions } from '../voice/wechat-platform';
import type { FieldTarget } from '../domain/mission/field';
import { expressionFor } from '../domain/mission/expression';
import type { SpeechFrame } from '../domain/mission/performance';
import { FieldMap } from './mission/field-map';
import { FirstPersonField } from './first-person/field';
import { prepareFirstPersonMaterial } from './first-person/meshes';
import { touchFeedback } from './first-person/spatial-audio';
import { Soundtrack } from './sound';
import { fetchCatalog, fetchScene, fetchVoice, fetchVoiceIndex, fetchVoiceMotion, loadBundle } from './content-assets';
import { button, card, color, doorway, frame, palette, text, townIllustration } from './draw';
import { dialogueRepair, dialogueVoiceFallback, missionVoice, pilotVoice } from './voice-lines';
import { IslandArt } from './voyage-art';
import { VoyageGame, voyageButton, voyagePaper } from './voyage-game';
import { VoyageBackdrop, voyageRule, voyageTitle } from './voyage-presentation';

const { ccclass, property } = _decorator;
type Mode = MissionMode;
type Phase = 'explore' | 'npc' | 'waiting' | 'starting' | 'recording' | 'judging';
const LEVEL_NAMES = ['Survival English', 'Everyday life', 'Keep it going', 'Make your case', 'Think on your feet', 'Speak with precision'];
@ccclass('Quest')
export class Quest extends Component {
  @property
  enableWechatRecognition = false;

  private page!: Node;
  private audio!: AudioSource;
  private soundtrack!: Soundtrack;
  private field?: FieldMap | FirstPersonField;
  private fieldMessage = '';
  private stagedSession?: Session;
  private encounterHud?: Node;
  private progress = new Progress(sys.localStorage);
  private missionStore = new MissionStore(sys.localStorage);
  private mission?: MissionGame;
  private voyage?: VoyageGame;
  private voyageBackdrop?: VoyageBackdrop;
  private voyageSave = readVoyage(this.readVoyage());
  private voyageCover?: { art: IslandArt; state: IslandState; lit: boolean; seconds: number; drawn: number };
  private voice!: Voice;
  private removeSuspend?: () => void;
  private catalog?: Catalog;
  private readonly scenes = new Map<string, Scene>();
  private level: Level = 'A1';
  private indexPage = 0;
  private session?: Session;
  private mode: Mode = 'practice';
  private phase: Phase = 'waiting';
  private lastNpc?: NpcNode;
  private voiceCaption?: string;
  private voiceBriefing?: string;
  private repair?: ReturnType<typeof dialogueRepair>;
  private repairPlaying = false;
  private voicePending = false;
  private voicePerformance?: Omit<SpeechFrame, 'seconds'>;
  private npcAudioUnavailable = false;
  private timer?: ReturnType<typeof setTimeout>;
  private audioGeneration = 0;
  private heard = '';
  private screenGeneration = 0;
  private status?: Label;
  private microphoneText?: Label;
  private microphone?: Node;
  private message = '';
  private remaining = 0;
  private authorizeBusy = false;
  private held = false;
  private weeklyWeek?: number;
  private challengeVariant?: 'last';
  private help?: 'hint' | 'example';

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
    if (this.field instanceof FirstPersonField) this.field.dispose();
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
    if (this.mission) { this.mission.update(dt); return; }
    if (this.field instanceof FirstPersonField) {
      const engaged = this.phase === 'npc' || this.phase === 'waiting' || this.phase === 'starting' ||
        this.phase === 'recording' || this.phase === 'judging';
      const busy = this.voicePending || this.phase === 'starting' || this.phase === 'recording' || this.phase === 'judging';
      this.field.update(dt, engaged, this.voiceFrame(), busy);
    } else this.field?.update(dt, this.audio.playing, this.phase === 'recording');
  }

  private voiceFrame(): SpeechFrame | undefined {
    if (!this.audio.playing || !this.voicePerformance) return;
    return { ...this.voicePerformance, seconds: this.audio.currentTime };
  }

  private reducedMotion(): boolean {
    return this.progress.settings.reducedMotion ??
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  private surface(fill = palette.paper, viewport?: [number, number], paintedIsland?: number): Node {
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
    if (this.field instanceof FirstPersonField) this.field.dispose();
    this.field = undefined;
    this.stagedSession = undefined;
    this.encounterHud = undefined;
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
      card(this.page, 0, 0, 750, viewport[0], fill, 0);
      card(this.page, 0, viewport[1], 750, 1334 - viewport[1], fill, 0);
    } else if (paintedIsland === undefined) card(this.page, 0, 0, 750, 1334, fill, 0);
    else this.voyageBackdrop = new VoyageBackdrop(this.node, paintedIsland);
    this.status = undefined;
    this.microphoneText = undefined;
    this.microphone = undefined;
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
      const saved = this.progress.resume?.scene;
      const match = typeof saved === 'string' ? /^([A-C][12])_([1-9]\d{0,2})$/.exec(saved) : null;
      if (match) {
        const level = match[1] as Level, id = Number(match[2]);
        if (this.progress.unlocked(level, id)) {
          this.level = level;
          this.indexPage = Math.floor((id - 1) / 5);
        }
      }
      const query = launchQuery();
      const level = query.level as Level, id = Number(query.scene);
      if (validStage(level, id)) {
        this.level = level;
        this.indexPage = Math.floor((id - 1) / 5);
        this.menu();
        void this.loadScene(level, id);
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
    const state = this.voyageSave.islands[index] ?? newIsland();
    art.draw(state, art.point(state.at, state), 0, undefined, lit);
    this.voyageCover = { state, art, lit, seconds: 0, drawn: 0 };
    text(root, 'S P E A K I N G   Q U E S T', 49, 48, 652, 34, 19, '#FFF0D9', true, true);
    voyageTitle(root, 'Echo Isles', 45, 87, 660, 146, 119, voyagePaper, true);
    voyageRule(root, 375, 256, 137);
    const panel = frame(root, 'Navigate the isles', 32, 856, 686, 456);
    voyageTitle(panel, island.title, 22, 6, 642, 66, 54, voyagePaper, true);
    if (!unlocked) text(panel, 'Restore the previous island’s light to continue.', 24, 80, 638, 42, 23, '#F4E6DC', false, true);
    else if (lit) text(panel, 'Light restored', 24, 75, 638, 38, 21, '#F8D6A5', true, true);
    if (unlocked) {
      const label = lit ? 'Replay island' : this.voyageSave.islands[index] ? 'Continue journey' : 'Begin journey';
      voyageButton(panel, label, 107, 110, 472, 104, () => this.playVoyage(index, lit), true);
    }
    ISLANDS.forEach((_, n) => {
      const button = voyageButton(panel, this.voyageSave.lit.includes(n) ? '✦' : String(n + 1), 8 + n * 113, 234, 105, 104,
        () => this.voyageHome(n), n === index, 'island');
      button.name = `Island ${n + 1}`;
    });
    voyageRule(panel, 343, 350, 550, '#FFE2B54D');
    voyageButton(panel, 'Stage library', 48, 356, 275, 104, () => this.menu(), false, 'plain');
    voyageButton(panel, 'Settings', 365, 356, 275, 104, () => this.settings(true), false, 'plain');
  }

  private playVoyage(index: number, restart = false): void {
    const island = ISLANDS[index];
    if (!island || (index > 0 && !this.voyageSave.lit.includes(index - 1))) return;
    this.screenGeneration++;
    this.stopAudio();
    this.session = undefined;
    this.voyageSave.last = index;
    const root = this.surface(island.palette[0], undefined, index);
    this.soundtrack.music(this.progress.settings.sound ? 'isles' : undefined);
    const state = restart ? newIsland() : this.voyageSave.islands[index] ?? newIsland();
    const wasLit = this.voyageSave.lit.includes(index);
    // Completed islands stay unlocked when replayed.
    const save = (position: IslandState, lit: boolean) => {
      if (!wasLit || lit) this.voyageSave.islands[index] = position;
      if (lit && !this.voyageSave.lit.includes(index)) {
        this.voyageSave.lit.push(index);
        this.voyageSave.last = Math.min(index + 1, ISLANDS.length - 1);
      }
      this.saveVoyage();
    };
    save(state, wasLit && !restart);
    this.voyage = new VoyageGame(root, {
      island, state, index, lit: wasLit && !restart,
      reduced: this.reducedMotion(), settings: this.progress.settings, voice: this.voice,
      save,
      speak: ({ audio, line }) => {
        this.stopAudio();
        this.playVoice(async () => ({ clip: await fetchVoice(audio), key: audio, emotion: expressionFor(line) }), () => {}, () => {});
      },
      silence: () => this.stopAudio(),
      effect: (effect) => { if (this.progress.settings.sound) this.soundtrack.play(effect); },
      leave: () => this.voyageHome(index),
      advance: () => index + 1 < ISLANDS.length ? this.playVoyage(index + 1) : this.voyageHome(index),
      last: index === ISLANDS.length - 1,
    });
  }

  private menu(): void {
    this.screenGeneration++;
    this.soundtrack.music(this.progress.settings.sound ? 'map' : undefined);
    const root = this.surface();
    text(root, 'Speaking Quest', 40, 35, 670, 69, 49, palette.ink, true);
    button(root, 'Challenges & ranks', 40, 112, 325, 105, () => this.activities());
    button(root, 'Settings', 385, 112, 325, 105, () => this.settings());
    const level = this.level;
    const entries = this.catalog![level];
    const saved = this.voice.canRecognize ? this.progress.resume?.scene : undefined;
    const savedIndex = saved ? entries.findIndex((entry, index) => entry.playable && sceneKey(level, index + 1) === saved) : -1;
    const resume = savedIndex >= 0 && this.progress.unlocked(level, savedIndex + 1);
    let suggested = 1;
    while (entries[suggested]?.playable && this.progress.unlocked(level, suggested + 1)) suggested++;
    const featured = resume ? savedIndex + 1 : suggested;
    const hero = card(root, 40, 233, 670, 228, '#294743', 34);
    hero.name = 'Featured stage';
    townIllustration(hero);
    text(hero, `${level} · Stage ${featured}`, 28, 18, 325, 32, 23, '#D7DECA', true);
    text(hero, entries[featured - 1].title, 28, 52, 325, 51, 34, '#FFF0D5', true);
    const action = resume ? 'Resume dialogue' : 'Open stage';
    const shortcut = card(hero, 28, 111, 271, 104, '#F5DFC0', 22);
    shortcut.name = action;
    text(shortcut, action, 8, 0, 255, 104, 28, '#294743', true, true);
    shortcut.on(Node.EventType.TOUCH_END, () => void this.loadScene(level, featured, { dialogue: resume }));

    LEVELS.forEach((level, i) => {
      const x = 40 + i * 113;
      const selected = level === this.level;
      button(root, level, x, 476, 104, 104, () => {
        this.level = level;
        this.indexPage = 0;
        this.menu();
      }, selected);
    });
    text(root, LEVEL_NAMES[LEVELS.indexOf(this.level)], 40, 599, 440, 59, 38, palette.ink, true);
    const total = STAGES_PER_LEVEL[this.level];
    const pages = Math.ceil(total / 5);
    button(root, `${this.indexPage * 5 + 1}–${Math.min(total, (this.indexPage + 1) * 5)} / ${total}`,
      523, 589, 187, 78, () => this.selectPage());

    entries.slice(this.indexPage * 5, this.indexPage * 5 + 5).forEach((entry, offset) => {
      const id = this.indexPage * 5 + offset + 1;
      const stars = this.progress.stars(this.level, id);
      const unlocked = this.progress.unlocked(this.level, id);
      const lab = entry.playable && !unlocked;
      const y = 675 + offset * 89;
      const row = card(root, 40, y, 670, 86, palette.white, 22, palette.line);
      text(row, String(id).padStart(2, '0'), 17, 13, 65, 60, 26, palette.muted, true, true);
      text(row, entry.title, 91, 8, 420, 40, 29, palette.ink, true);
      text(row, entry.objective, 91, 48, 426, 29, 21, palette.muted);
      const state = stars ? '★'.repeat(stars) : lab ? 'Practice ›' : entry.playable ? 'Play ›' : 'Coming soon';
      text(row, state, 527, 9, 125, entry.playable ? 41 : 66, 24, entry.playable ? palette.green : palette.muted, true, true);
      if (entry.playable) {
        const count = Object.keys(this.progress.history(this.level, id).cleared).length;
        const marks = '●'.repeat(count) + '○'.repeat(Math.max(0, entry.locations.length - count));
        text(row, marks, 527, 53, 125, 22, 17, palette.muted, true, true);
      }
      row.on(Node.EventType.TOUCH_END, () => {
        if (entry.playable) this.loadScene(this.level, id);
        else this.menuNote(`Planned settings: ${entry.locations.join(' / ')}`);
      });
    });
    button(root, 'Previous', 40, 1128, 156, 104, this.indexPage > 0 ? () => { this.indexPage--; this.menu(); } : undefined);
    button(root, 'Echo Isles', 218, 1128, 314, 104, () => this.voyageHome());
    button(root, 'Next', 554, 1128, 156, 104, this.indexPage + 1 < pages ? () => { this.indexPage++; this.menu(); } : undefined);
    const score = this.progress.totals();
    const note = this.progress.storageFailed ? 'Progress could not be saved.' : `${score.cleared}/${STAGE_COUNT} cleared · ${score.variants}/${VARIANT_COUNT} variants`;
    this.status = text(root, note, 45, 1240, 660, 58, 23, palette.muted, false, true);
  }

  private selectPage(): void {
    this.screenGeneration++;
    const root = this.surface();
    const total = STAGES_PER_LEVEL[this.level];
    button(root, '‹ Stages', 40, 65, 130, 60, () => this.menu());
    text(root, `${this.level} stages`, 40, 156, 670, 83, 49, palette.ink, true);
    for (let page = 0; page < Math.ceil(total / 5); page++) {
      const low = page * 5 + 1;
      const high = Math.min(total, low + 4);
      button(root, `${low}–${high}`, 40 + (page % 4) * 171, 279 + Math.floor(page / 4) * 96, 157, 71,
        () => { this.indexPage = page; this.menu(); }, page === this.indexPage);
    }
  }

  private menuNote(message: string): void {
    if (this.status) this.status.string = message;
  }

  private activities(): void {
    this.screenGeneration++;
    const root = this.surface();
    button(root, '‹ Stages', 40, 62, 130, 60, () => this.menu());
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
      this.level = level;
      this.indexPage = Math.floor((challenge - 1) / 5);
      this.menu();
      void this.loadScene(level, challenge, { week, preference: visit.streak >= 7 ? 'last' : undefined });
    }, true);
    const rank = rankingContext();
    if (rank) {
      button(root, 'Friends leaderboard', 40, 627, 322, 72, () => this.ranking(false));
      button(root, 'Dialogue collection', 389, 627, 322, 72, () => this.ranking(true));
    }
    if (supportsReward()) button(root, 'Watch to try a later stage', 40, 730, 670, 68, () => {
      const gen = this.screenGeneration;
      void reward().then((granted) => {
        if (!granted || gen !== this.screenGeneration || !this.isValid) return;
        const level = LEVELS[Math.min(LEVELS.indexOf(scores.highest) + 1, LEVELS.length - 1)];
        this.level = level;
        this.indexPage = 0;
        this.menu();
        void this.loadScene(level, 1, { week: -1 });
      });
    });
  }

  private ranking(variants: boolean): void {
    const root = this.surface();
    button(root, '‹ Challenges', 40, 60, 135, 60, () => this.activities());
    text(root, variants ? 'Friends · Dialogues' : 'Friends · Stars', 42, 157, 667, 80, 48, palette.ink, true);
    const context = rankingContext();
    if (!context) return;
    const layout = frame(root, 'Friend ranking', 42, 270, 666, 870);
    layout.addComponent(SubContextView);
    context.postMessage({ type: 'eqg-ranking', variants });
  }

  private settings(fromVoyage = false): void {
    this.screenGeneration++;
    const root = this.surface();
    button(root, fromVoyage ? '‹ Isles' : '‹ Stages', 40, 67, 128, 60, () => fromVoyage ? this.voyageHome() : this.menu());
    text(root, 'Settings', 42, 173, 660, 80, 53, palette.ink, true);
    const settings = this.progress.settings;
    text(root, 'Microphone controls', 45, 275, 640, 53, 32, palette.ink, true);
    button(root, 'Hold to speak', 45, 338, 314, 65, () => {
      this.progress.setSettings({ ...settings, recordMode: 'hold' });
      this.settings(fromVoyage);
    }, settings.recordMode === 'hold');
    button(root, 'Tap to start / stop', 390, 338, 314, 65, () => {
      this.progress.setSettings({ ...settings, recordMode: 'toggle' });
      this.settings(fromVoyage);
    }, settings.recordMode === 'toggle');
    text(root, 'Music and effects', 45, 438, 298, 48, 28, palette.ink, true);
    button(root, settings.sound ? 'On' : 'Off', 45, 491, 314, 65, () => {
      this.progress.setSettings({ ...settings, sound: !settings.sound });
      this.soundtrack.music(!settings.sound ? 'map' : undefined);
      this.settings(fromVoyage);
    }, settings.sound);
    const voiceInfo = this.voice.provider === 'browser' ? 'Your browser may send speech to its recognition service.'
      : this.voice.provider === 'plugin' ? 'Speech recognition is provided by WeChat.' : 'Speech recognition is unavailable on this device.';
    text(root, 'Scene motion', 390, 438, 298, 48, 28, palette.ink, true);
    const fewerEffects = this.reducedMotion();
    button(root, fewerEffects ? 'Reduced motion' : 'Full motion', 390, 491, 314, 65, () => {
      this.progress.setSettings({ ...settings, reducedMotion: !fewerEffects });
      this.settings(fromVoyage);
    }, !fewerEffects);
    text(root, 'Stage library view', 45, 589, 640, 48, 29, palette.ink, true);
    const viewMode = settings.presentation ?? 'first-person';
    for (const [index, value] of (['first-person', 'overview'] as const).entries()) {
      button(root, value === 'overview' ? 'Overview' : 'First person', 45 + index * 345, 646, 314, 65, () => {
        this.progress.setSettings({ ...settings, presentation: value });
        this.settings(fromVoyage);
      }, viewMode === value);
    }
    text(root, 'Look sensitivity', 45, 747, 640, 48, 29, palette.ink, true);
    for (const [index, value] of (['slow', 'normal', 'fast'] as const).entries()) {
      button(root, ['Slow', 'Normal', 'Fast'][index], 45 + index * 224, 805, 210, 64, () => {
        this.progress.setSettings({ ...settings, lookSensitivity: value });
        this.settings(fromVoyage);
      }, (settings.lookSensitivity ?? 'normal') === value);
    }
    text(root, 'Move with the left stick. Drag to look. Use Guide for one-handed play.', 45, 890, 660, 70, 23, palette.muted);
    text(root, voiceInfo, 45, 981, 660, 60, 23, palette.muted);
    button(root, 'Microphone settings', 45, 1049, 249, 70, () => {
      if (!openVoiceSettings()) this.message = 'Manage your microphone in the site settings.';
      this.settings(fromVoyage);
    });
    text(root, this.message, 45, 1146, 660, 85, 25, palette.muted);
  }

  private async loadScene(level: Level, id: number, { week, preference, dialogue }:
    { week?: number; preference?: 'last'; dialogue?: boolean } = {}): Promise<void> {
    this.weeklyWeek = week;
    this.challengeVariant = preference;
    const generation = ++this.screenGeneration;
    void fetchVoiceIndex().catch(() => undefined);
    const key = sceneKey(level, id);
    const cached = this.scenes.get(key);
    if (cached) { this.chooseMode(cached, dialogue); return; }
    this.menuNote('Loading dialogue…');
    try {
      const scene = await fetchScene(level, id);
      if (generation !== this.screenGeneration || !this.isValid) return;
      this.scenes.set(key, scene);
      this.chooseMode(scene, dialogue);
    } catch {
      if (generation === this.screenGeneration) this.menuNote('Could not load the dialogue. Try again.');
    }
  }

  private chooseMode(scene: Scene, dialogue = false): void {
    const tasks = missionIds(scene.level, scene.id);
    if (tasks.length && this.weeklyWeek === undefined && !dialogue) {
      this.missionPicker(scene, tasks);
      return;
    }
    const root = this.surface();
    button(root, '‹ Stages', 40, 66, 130, 60, () => this.leave());
    text(root, `${scene.level}  /  Stage ${scene.id}`, 43, 177, 660, 54, 29, palette.muted, true);
    text(root, scene.title, 42, 237, 665, 96, 62, palette.ink, true);
    text(root, this.weeklyWeek === undefined ? scene.objective : `${this.weeklyWeek === -1 ? 'Stage trial' : 'Weekly challenge'} · ${scene.objective}`, 45, 339, 660, 80, 31, palette.muted);
    const panel = card(root, 40, 456, 670, 240, palette.ink, 28);
    text(panel, 'Locations', 26, 18, 590, 55, 27, '#CEDCE9', true);
    text(panel, scene.variants.map(({ location }) => location).join('  ·  '), 27, 80, 612, 107, 34, palette.white, true);

    const official = this.voice.canRecognize && (this.weeklyWeek !== undefined || this.progress.unlocked(scene.level, scene.id));
    const saved = this.weeklyWeek === undefined && this.progress.resume?.scene === sceneKey(scene.level, scene.id) ? this.progress.resume : undefined;
    if (official) {
      const description = this.voice.provider === 'browser'
        ? 'Your browser may send speech to its recognition service.'
        : 'Your microphone audio is processed by WeChat.';
      text(root, description, 43, 727, 664, 74, 24, palette.muted);
      button(root, saved ? 'Resume stage' : 'Play stage', 40, 808, 670, 84,
        () => void this.authorize(scene, 'official', saved), true);
      if (saved) button(root, 'Restart', 40, 910, 670, 67,
        () => void this.authorize(scene, 'official', undefined, saved.variant));
    } else {
      const note = this.voice.canRecognize ? 'Clear earlier stages to unlock ranked play.' : 'Speech recognition is unavailable on this device.';
      text(root, note, 43, 728, 664, 74, 25, palette.muted);
    }
    if (this.voice.canRecognize) {
      button(root, 'Speaking practice', 40, 1001, 670, 76, () => void this.authorize(scene, 'practice'), !official);
    }
    this.status = text(root, this.message, 42, 1190, 666, 96, 24, palette.error);
    if (this.message && this.voice.provider !== 'browser') {
      button(root, 'Permissions', 540, 865, 170, 63, () => openVoiceSettings());
    }
  }

  private missionPicker(scene: Scene, ids: readonly MissionId[]): void {
    const root = this.surface('#192F37');
    button(root, '‹ Stages', 39, 59, 127, 56, () => this.leave());
    text(root, `${scene.level} · Stage ${scene.id}`, 42, 166, 666, 47, 26, '#C8DFD4', true);
    text(root, scene.title, 39, 215, 666, 91, 62, '#FFF0CC', true);
    text(root, 'Walk around, listen, and speak to complete the mission.', 42, 321, 666, 55, 26, '#DADBC4');
    const official = this.voice.canRecognize && this.progress.unlocked(scene.level, scene.id);
    ids.forEach((id, i) => {
      const y = 432 + i * 234;
      const panel = card(root, 39, y, 672, 203, '#F0DEB7', 25);
      text(panel, MAPS[id].title, 23, 15, 510, 52, 33, '#203A42', true);
      const best = this.missionStore.best(id, 'official');
      if (best) text(panel, '★'.repeat(best), 519, 22, 131, 42, 24, '#3C5E45', true, true);
      const resumable = this.missionStore.resume(id, 'practice');
      if (this.voice.canRecognize) {
        button(panel, resumable ? 'Resume practice' : 'Speaking practice', 23, 90, 297, 76,
          () => void this.authorizeMission(scene, id, 'practice'), !official);
      }
      if (official) {
        const saved = this.missionStore.resume(id, 'official');
        button(panel, saved ? 'Resume mission' : 'Play mission', 352, 90, 297, 76,
          () => void this.authorizeMission(scene, id, 'official'), true);
      }
    });
    button(root, `Dialogue stage · ${scene.variants[0].rounds} turns`, 39, 1029, 283, 64, () => this.chooseMode(scene, true));
    text(root, this.message || (this.voice.canRecognize
      ? 'Listen to the characters, then answer through your microphone.'
      : 'Speech recognition is unavailable here. Open the game in a supported browser with a microphone.'),
      42, 1120, 665, 89, 23, '#DCE3D1');
  }

  private async authorizeMission(scene: Scene, id: MissionId, mode: MissionMode): Promise<void> {
    if (this.authorizeBusy || !this.voice.canRecognize) return;
    const generation = this.screenGeneration;
    this.authorizeBusy = true;
    try {
      await this.voice.requestAccess();
      if (this.progress.settings.presentation !== 'overview') await prepareFirstPersonMaterial();
      if (isImmersiveMission(id)) await loadBundle('cast').catch(() => undefined);
      const voices = await fetchVoiceIndex().catch(() => ({}));
      if (this.isValid && generation === this.screenGeneration) this.enterMission(scene, id, mode, voices);
    } catch (error) {
      if (this.isValid && generation === this.screenGeneration) {
        this.message = error instanceof Error ? error.message : 'Microphone access is unavailable.';
        this.missionPicker(scene, missionIds(scene.level, scene.id));
      }
    } finally {
      this.authorizeBusy = false;
    }
  }

  private enterMission(scene: Scene, id: MissionId, mode: MissionMode, voices: Record<string, string>, restart = false): void {
    this.screenGeneration++;
    this.stopAudio();
    this.soundtrack.music();
    this.session = undefined;
    this.message = '';
    const camera = this.progress.settings.presentation === 'overview' ? undefined : this.node.getComponent(Canvas)?.cameraComponent;
    const root = this.surface(id === 'cafe' ? '#15291F' : '#192F37', camera ? isImmersiveMission(id) ? [199, 1229] : [215, 943] : undefined);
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
      leave: () => this.leave(),
      replay: () => this.enterMission(scene, id, mode, voices, true),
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

  private async authorize(scene: Scene, mode: Mode, saved?: Checkpoint, preferred?: string): Promise<void> {
    if (this.authorizeBusy || !this.voice.canRecognize) return;
    const generation = this.screenGeneration;
    this.authorizeBusy = true;
    try {
      await this.voice.requestAccess();
      if (this.progress.settings.presentation !== 'overview') await prepareFirstPersonMaterial();
      if (generation === this.screenGeneration && this.isValid) this.begin(scene, mode, saved, preferred);
    } catch (error) {
      if (generation === this.screenGeneration && this.isValid) {
        this.message = (error as Error).message;
        this.chooseMode(scene, Boolean(missionIds(scene.level, scene.id).length));
      }
    } finally {
      this.authorizeBusy = false;
    }
  }

  private begin(scene: Scene, mode: Mode, saved?: Checkpoint, preferred?: string, avoid?: string): void {
    this.screenGeneration++;
    const history = this.progress.history(scene.level, scene.id);
    if (avoid) history.lastVariant = avoid;
    const selectedWeek = this.weeklyWeek;
    const packSize = scene.variants.length;
    const featured = selectedWeek !== undefined && !avoid
      ? scene.variants[(((selectedWeek + (this.challengeVariant ? 1 : 0)) % packSize) + packSize) % packSize]
      : undefined;
    const variant = scene.variants.find(({ id }) => id === (saved?.variant ?? preferred)) ?? featured ?? pickVariant(scene.variants, history);
    this.mode = mode;
    this.help = undefined;
    this.heard = '';
    this.session = new Session(scene, variant, saved);
    this.lastNpc = undefined;
    this.voiceCaption = undefined;
    this.voiceBriefing = undefined;
    this.repair = undefined;
    this.npcAudioUnavailable = false;
    const snapshot = this.session.snapshot();
    if (this.session.node?.speaker !== 'npc') {
      const previous = snapshot.path.slice().reverse().find((id) => this.session!.graph.nodes[id]?.speaker === 'npc');
      if (previous) this.lastNpc = this.session.graph.nodes[previous] as NpcNode;
    }
    const opening = this.session.node?.speaker === 'npc' ? this.session.node : this.lastNpc;
    if (opening) void fetchVoice(opening.audio).catch(() => undefined);
    this.message = '';
    this.fieldMessage = '';
    this.saveCheckpoint();
    if (!this.session.node) this.step();
    else {
      this.phase = 'explore';
      this.game();
    }
  }

  private step(): void {
    const session = this.session;
    if (!session) return;
    const node = session.node;
    if (!node) {
      this.settle();
      return;
    }
    if (node.speaker === 'npc') {
      this.lastNpc = node;
      this.voiceCaption = undefined;
      this.voiceBriefing = undefined;
      this.npcAudioUnavailable = false;
      this.phase = 'npc';
      this.game();
      this.playNpc(node, () => {
        if (this.session !== session || this.phase !== 'npc') return;
        session.advanceNpc();
        this.saveCheckpoint();
        this.step();
      });
    } else {
      this.phase = 'waiting';
      this.game();
    }
  }

  private canInterrupt(): boolean {
    const node = this.session?.node;
    return this.phase === 'npc' && node?.speaker === 'npc' && Boolean(node.interruptible);
  }

  private encounterLayer(session: Session): Node {
    if (this.stagedSession !== session) {
      const camera = this.progress.settings.presentation === 'overview' ? undefined : this.node.getComponent(Canvas)?.cameraComponent;
      const root = this.surface('#0C1320', camera ? [199, 824] : undefined);
      const { character, theme, id } = session.variant;
      const canWalk = () => this.phase === 'explore';
      const interact = (target: FieldTarget) => this.reachFieldTarget(target);
      const describeTask = () => {
        const node = session.node;
        const player = node?.speaker === 'npc' && node.next ? session.graph.nodes[node.next] : node;
        const followUp = typeof session.variant.followUp === 'object' ? session.variant.followUp : undefined;
        return { objective: session.scene.objective, detail: node?.speaker === 'npc' ? node.briefing : this.lastNpc?.briefing,
          hint: player?.speaker === 'player' ? player.hint : undefined, topic: followUp?.topic, next: followUp?.action,
          advanced: LEVELS.indexOf(session.scene.level) >= 2 };
      };
      this.field = camera ? new FirstPersonField(root, camera, theme, id, character, this.progress.settings, this.reducedMotion(), canWalk, interact, describeTask)
        : new FieldMap(root, theme, id, character, this.reducedMotion(), canWalk, interact);
      this.stagedSession = session;
    }
    if (this.encounterHud?.isValid) {
      this.encounterHud.removeFromParent();
      this.encounterHud.destroy();
    }
    this.encounterHud = frame(this.page, 'Encounter controls', 0, 0, 750, 1334);
    this.status = undefined;
    this.microphoneText = undefined;
    this.microphone = undefined;
    return this.encounterHud;
  }

  private reachFieldTarget(target: FieldTarget): void {
    const session = this.session;
    if (!session || this.phase !== 'explore') return;
    if (target === 'brief') {
      const first = session.graph.nodes[session.graph.entry];
      this.fieldMessage = first?.speaker === 'npc' && first.briefing ? first.briefing : session.scene.objective;
      this.game();
      return;
    }
    this.step();
    if (session.node?.speaker === 'player' && this.lastNpc) {
      this.playNpc(this.lastNpc, () => this.updateMic());
      this.updateMic();
    }
  }

  private game(): void {
    const session = this.session!;
    const root = this.encounterLayer(session);
    const { scene, variant } = session;
    const snapshot = session.snapshot();
    button(root, '‹ Stages', 31, 57, 116, 56, () => this.leave());
    text(root, `${scene.level} · Stage ${scene.id}`, 169, 58, 290, 54, 25, palette.white, true);
    text(root, this.mode === 'official' ? 'Stage' : 'Speaking practice',
      548, 60, 169, 53, 24, '#FFF1D9', true, true);
    text(root, variant.location, 36, 118, 472, 60, 41, palette.white, true);
    const progress = Math.min(variant.rounds, snapshot.responses.length + 1);
    text(root, `Turn ${progress} / ${variant.rounds}`, 533, 133, 183, 47, 25, palette.white, true, true);
    const gap = variant.rounds > 8 ? 4 : 8;
    const stepWidth = (194 - (variant.rounds - 1) * gap) / variant.rounds;
    for (let i = 0; i < variant.rounds; i++) {
      const tint = i < snapshot.responses.length ? palette.gold : i < progress ? palette.coral : '#718095';
      card(root, 523 + i * (stepWidth + gap), 183, stepWidth, 6, tint, 3);
    }

    if (this.phase === 'explore') {
      const panel = card(root, 39, this.field instanceof FirstPersonField ? 844 : 740, 672, 252, '#1B2E38', 23, '#516B69');
      text(panel, `Talk to ${variant.character}`, 28, 22, 610, 60, 38, '#FFEABD', true);
      text(panel, this.fieldMessage || scene.objective, 28, 96, 610, 104, 30, '#E3ECD9', true);
      if (!this.fieldMessage) text(panel, `${this.field!.plan.brief} · Optional context`, 28, 202, 610, 33, 22, '#BBCDC5');
      return;
    }

    const caption = card(root, 32, 722, 686, 186, '#131E2F', 27, '#435069');
    const speaker = card(root, 51, 698, 171, 52, '#FFDAA0', 18);
    text(speaker, variant.character, 12, 0, 147, 52, 28, '#253145', true, true);
    const onScreenPrompt = this.lastNpc?.briefing === this.lastNpc?.line ? this.lastNpc?.line : undefined;
    const hideTranscript = this.mode === 'official' && LEVELS.indexOf(scene.level) >= 3 &&
      !this.npcAudioUnavailable && !this.voiceBriefing && !onScreenPrompt;
    const keywords = this.mode === 'official' && scene.level === 'B1' &&
      !this.npcAudioUnavailable && this.lastNpc
      ? this.lastNpc.line.match(/[A-Za-z]{6,}/g)?.slice(-4).join(' · ') : undefined;
    const spoken = hideTranscript ? 'Listen and respond in your own words.'
      : onScreenPrompt ?? this.voiceCaption ?? keywords ?? this.lastNpc?.line ?? '…';
    const context = this.repair?.line ?? (this.voiceBriefing ? `Briefing: ${this.voiceBriefing}` : undefined);
    text(caption, spoken, 28, 22, 630, context ? 83 : 141, hideTranscript ? 32 : 36, '#FFF9EC', !hideTranscript);
    if (context) text(caption, context, 28, 111, 630, 60, 23, '#C5D7C5');

    const node = session.node;
    const canRetry = this.phase === 'waiting' && Boolean(this.lastNpc);
    if (canRetry) {
      button(root, 'Replay audio', 528, 695, 170, 55, () => {
        if (this.phase !== 'waiting' || !this.lastNpc) return;
        this.playNpc(this.lastNpc, () => this.updateMic());
        this.updateMic();
      });
    }
    const upcoming = node?.speaker === 'npc' && node.next ? session.graph.nodes[node.next] : node;
    const extra = upcoming?.speaker === 'player' && this.help ? 89 : 0;
    if (upcoming?.speaker === 'player') {
      const help = card(root, 40, 922, 670, 74 + extra, '#1D3639', 18, '#49665A');
      const toggle = (kind: 'hint' | 'example') => {
        if (this.phase !== 'waiting' && this.phase !== 'npc') return;
        this.help = this.help === kind ? undefined : kind;
        this.game();
      };
      button(help, this.help === 'hint' ? 'Hide hint' : 'Hint', 20, 9, 304, 56, () => toggle('hint'));
      if (upcoming.example) {
        button(help, this.help === 'example' ? 'Hide example' : 'Example', 346, 9, 304, 56, () => toggle('example'));
      }
      if (this.help === 'hint') text(help, upcoming.hint, 20, 75, 630, 80, 25, '#F5EFDC', true);
      if (this.help === 'example') {
        const examples = upcoming.alternate ? `“${upcoming.example}”\n“${upcoming.alternate.example}”` : `“${upcoming.example}”`;
        text(help, examples, 20, 75, 630, 80, 26, '#FFE2AA').node.name = 'Spoken example';
      }
    }
    this.status = text(root, this.message, 42, 1123 + extra, 666, 61, 24, '#FFBDA7');
    if (this.phase === 'npc' && !this.canInterrupt()) {
      const listen = card(root, 40, 1008 + extra, 670, 102, '#26364E', 31);
      text(listen, 'Listen…', 9, 4, 652, 94, 31, '#E5ECF7', true, true);
      return;
    }
    this.microphone = card(root, 40, 1008 + extra, 670, 102, '#FFA379', 34);
    this.microphoneText = text(this.microphone, '', 9, 4, 652, 94, 34, '#172231', true, true);
    this.updateMic();
    if (this.heard) text(root, this.heard, 42, 1186 + extra, 666, 47, 22, '#CAD5E6', false, true);
    if (this.progress.settings.recordMode === 'hold') {
      this.microphone.on(Node.EventType.TOUCH_START, () => {
        this.held = this.phase === 'waiting' || this.canInterrupt();
        if (this.held) void this.capture();
      });
      this.microphone.on(Node.EventType.TOUCH_END, () => {
        if (this.held) this.endCapture();
        this.held = false;
      });
      this.microphone.on(Node.EventType.TOUCH_CANCEL, () => {
        this.held = false;
        this.voice.cancel();
      });
    } else {
      this.microphone.on(Node.EventType.TOUCH_END, () => {
        if (this.phase === 'waiting' || this.canInterrupt()) void this.capture();
        else this.endCapture();
      });
    }
  }

  private playNpc(node: NpcNode, ended?: () => void): void {
    this.stopAudio();
    this.soundtrack.music();
    const generation = this.audioGeneration;
    this.playVoice(async () => {
      try { return { clip: await fetchVoice(node.audio), key: node.audio, emotion: expressionFor(node.line, node.expression) }; }
      catch (error) {
        const fallback = dialogueVoiceFallback(node);
        if (!fallback || generation !== this.audioGeneration) throw error;
        const audio = await fetchVoice(fallback.audio);
        if (generation === this.audioGeneration && this.isValid) {
          this.voiceCaption = fallback.line;
          this.voiceBriefing = node.briefing === node.line ? undefined : node.briefing ??
            node.line.slice(fallback.line.length).replace(/^\s*Here is the situation\.\s*/, '').trim();
          this.game();
        }
        return { clip: audio, key: fallback.audio, emotion: expressionFor(fallback.line, node.expression) };
      }
    }, () => ended?.(), () => {
      this.npcAudioUnavailable = true;
      this.message = 'Could not play the voice clip. Read the caption or replay the audio.';
      if (this.status) this.status.string = this.message;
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
    this.repairPlaying = false;
    this.voicePerformance = undefined;
    clearTimeout(this.timer);
    if (this.audio?.isValid) {
      this.audio.node.off(AudioSource.EventType.ENDED, undefined, this);
      this.audio.stop();
    }
  }

  private async capture(): Promise<void> {
    const session = this.session;
    if (!session || (this.phase !== 'waiting' && !this.canInterrupt()) ||
      (this.phase === 'waiting' && this.voicePending && !this.repairPlaying)) return;
    if (this.canInterrupt()) {
      session.advanceNpc();
      this.saveCheckpoint();
    }
    this.stopAudio();
    this.soundtrack.music();
    const generation = this.screenGeneration;
    this.phase = 'starting';
    this.message = '';
    this.heard = '';
    if (this.status) this.status.string = '';
    this.updateMic();
    const limit = ROUND_LIMIT[session.scene.level];
    let interval: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const sample = await this.voice.capture(limit, () => {
        if (generation !== this.screenGeneration) return;
        this.phase = 'recording';
        this.remaining = limit;
        this.updateMic();
        const started = Date.now();
        interval = setInterval(() => {
          this.remaining = Math.max(0, Math.ceil(limit - (Date.now() - started) / 1000));
          this.updateMic();
        }, 200);
        timeout = setTimeout(() => this.endCapture(), limit * 1000);
      });
      if (generation !== this.screenGeneration || !this.isValid) return;
      this.processSample(sample);
    } catch (error) {
      if (generation !== this.screenGeneration || !this.isValid) return;
      this.message = (error as Error).message;
      this.retryInput();
    } finally {
      clearInterval(interval);
      clearTimeout(timeout);
    }
  }

  private endCapture(): void {
    if (this.phase !== 'starting' && this.phase !== 'recording') return;
    this.phase = 'judging';
    this.voice.stop();
    this.updateMic();
  }

  private updateMic(): void {
    if (!this.microphoneText?.isValid) return;
    const hold = this.progress.settings.recordMode === 'hold';
    const action = hold ? 'Hold to speak' : 'Tap to speak';
    this.microphoneText.string = this.canInterrupt() ? (hold ? 'Hold to jump in' : 'Tap to jump in') : this.phase === 'recording' ?
      `Listening · ${this.remaining}s · ${hold ? 'Release to send' : 'Tap to send'}`
      : this.phase === 'starting' ? 'Opening the microphone…' : this.phase === 'judging' ? 'Checking your reply…'
        : this.voicePending && !this.repairPlaying ? 'Listen…' : action;
  }

  private processSample(sample: VoiceSample): void {
    const session = this.session!;
    if (!sample.text.trim()) {
      this.message = 'No speech was recognized. Wait for Listening, then try again.';
    } else {
      const verdict = session.respond(sample);
      this.saveCheckpoint();
      if (verdict.pass) {
        this.message = '';
        this.heard = '';
        this.help = undefined;
        this.repair = undefined;
        this.step();
        return;
      }
      this.heard = heardReply(sample.text);
      this.message = verdict.message;
      if (!this.repair) {
        const repair = this.repair = dialogueRepair(session.variant.character);
        this.help ??= 'hint';
        this.repairPlaying = true;
        this.playVoice(async () => ({ clip: await fetchVoice(repair.audio), key: repair.audio, emotion: 'curious' }),
          () => this.updateMic(), () => {});
      }
    }
    this.retryInput();
  }

  private retryInput(): void {
    this.phase = 'waiting';
    this.game();
  }

  private saveCheckpoint(): void {
    if (this.mode === 'official' && this.session?.node && this.weeklyWeek === undefined) this.progress.checkpoint(this.session.snapshot());
  }

  private settle(): void {
    const session = this.session!;
    const result = session.result;
    if (this.mode === 'official' && result) {
      if (this.weeklyWeek !== undefined && this.weeklyWeek !== -1) this.progress.completeWeekly(this.weeklyWeek, result.stars);
      if (this.weeklyWeek === undefined) {
        this.progress.complete(session.scene.level, session.scene.id, session.variant.id, result.stars);
        const { stars, variants, highest } = this.progress.totals();
        publishRank(stars, variants, highest);
      }
    }
    if (this.progress.settings.sound) this.soundtrack.play('passed');
    if (!this.reducedMotion()) touchFeedback();
    this.result();
  }

  private result(): void {
    const session = this.session!;
    const { scene, variant, result } = session;
    const choice = result?.responses.find(({ node }) => {
      const reply = session.graph.nodes[node];
      return reply?.speaker === 'player' && reply.alternate;
    });
    const reaction = choice && result ? session.graph.nodes[result.path[result.path.indexOf(choice.node) + 1]] : this.lastNpc;
    const root = this.surface();
    button(root, '‹ Stages', 40, 64, 129, 60, () => this.leave());
    const hero = card(root, 40, 173, 670, 248, palette.ink, 34);
    doorway(hero, 440, 10);
    if (!this.reducedMotion()) {
      hero.setScale(0.94, 0.94, 1);
      tween(hero).to(0.5, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }
    text(hero, this.mode === 'official' ? 'Stage cleared' : 'Dialogue finished', 27, 50, 400, 84, 52, palette.white, true);
    text(hero, variant.location, 30, 153, 390, 55, 29, '#CEDCE9');
    if (reaction?.speaker === 'npc') {
      const quote = card(root, 40, 538, 670, 129, palette.soft, 18);
      text(quote, variant.character, 20, 10, 620, 31, 22, palette.green, true);
      text(quote, `“${reaction.line}”`, 20, 44, 630, 74, 26, palette.ink);
    }
    if (this.mode === 'official' && result) {
      text(root, '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars), 42, 434, 666, 90, 61,
        palette.ink, true, true);
      const matches = Array.from(new Set(result.responses.flatMap((item) => item.matches))).join(' · ');
      if (matches) text(root, `Replies used: ${matches}`, 46, 680, 656, 110, 27, palette.ink);
      const branches = result.path.filter((id) => /hard|challenge|n1h/.test(id)).length;
      if (branches) text(root, `Answered ${branches} follow-up questions`, 45, 791, 660, 37, 23, palette.muted);
      const history = this.progress.history(scene.level, scene.id);
      const left = scene.variants.filter(({ id }) => !(id in history.cleared)).length;
      const note = this.weeklyWeek !== undefined
        ? this.weeklyWeek === -1 ? 'Stage trial finished' : 'Weekly result saved'
        : left ? `${left} more dialogues to clear here.` : 'All dialogues cleared.';
      text(root, note, 44, 832, 662, 72, 29, palette.muted);
    } else {
      text(root, 'Earn stars by completing speaking stages.', 45, 696, 660, 83, 26, palette.muted);
    }
    button(root, 'Try another dialogue', 40, 921, 670, 88, () => this.begin(scene, this.mode, undefined, undefined, variant.id), true);
    button(root, 'Share challenge', 40, 1128, 670, 69, () => {
      const text = `Speaking Quest · ${scene.level} Stage ${scene.id} · ${scene.title}`;
      if (!share(text, `level=${scene.level}&scene=${scene.id}`)) {
        this.message = 'Sharing is unavailable on this device.';
        this.result();
      }
    });
    if (this.message) text(root, this.message, 40, 1210, 670, 65, 24, palette.muted, false, true);
    const lastInLevel = scene.id === STAGES_PER_LEVEL[scene.level];
    const nextLevel = lastInLevel ? LEVELS[LEVELS.indexOf(scene.level) + 1] : scene.level;
    const nextId = lastInLevel ? 1 : scene.id + 1;
    if (this.mode === 'official' && this.weeklyWeek === undefined && nextLevel && this.catalog?.[nextLevel][nextId - 1]?.playable &&
      this.progress.unlocked(nextLevel, nextId)) {
      button(root, 'Next stage', 40, 1029, 670, 79, () => {
        this.level = nextLevel;
        this.indexPage = Math.floor((nextId - 1) / 5);
        this.message = '';
        void this.loadScene(nextLevel, nextId);
      });
    }
  }

  private suspend(): void {
    if (this.voyage) { this.voyage.suspend(); this.soundtrack.music(); return; }
    if (this.mission) { this.mission.suspend(); this.soundtrack.music(); return; }
    if (this.field instanceof FirstPersonField) this.field.suspend();
    if (!this.session?.node) return;
    this.soundtrack.music();
    this.saveCheckpoint();
    if (this.phase === 'starting' || this.phase === 'recording' || this.phase === 'judging') this.voice.cancel();
    this.stopAudio();
  }

  private resumeAudio(): void {
    if (this.voyage) this.soundtrack.music(this.progress.settings.sound ? 'isles' : undefined);
    else if (this.mission) this.mission.resumeAudio();
    else if (this.session?.node?.speaker === 'npc' && this.phase === 'npc') this.step();
    else if (this.phase === 'waiting') this.updateMic();
  }

  private leave(): void {
    this.screenGeneration++;
    this.saveCheckpoint();
    this.session = undefined;
    this.weeklyWeek = undefined;
    this.challengeVariant = undefined;
    this.voice.cancel();
    this.stopAudio();
    this.message = '';
    this.menu();
  }
}
