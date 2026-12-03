import { _decorator, assetManager, AudioSource, Canvas, Component, game, Graphics, Label, Node, screen, SubContextView, sys, tween, UITransform, Vec3, view } from 'cc';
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
import { ISLANDS, newIsland, practiceIsland, readIsland, readVoyage, VOYAGE_KEY } from '../domain/voyage';
import type { Island, IslandState, Station } from '../domain/voyage';
import { heardReply, onSuspended, openVoiceSettings, Voice } from '../voice/voice';
import { launchQuery, publishRank, rankingContext, reward, share, supportsReward, wechatOptions } from '../voice/wechat-platform';
import type { FieldTarget } from '../domain/mission/field';
import { expressionFor } from '../domain/mission/expression';
import type { SpeechFrame } from '../domain/mission/performance';
import { FieldMap } from './mission/field-map';
import { FIELD_VIEW_HEIGHT, FIELD_VIEW_TOP, FirstPersonField } from './first-person/field';
import { prepareFirstPersonMaterial } from './first-person/meshes';
import { touchFeedback } from './first-person/spatial-audio';
import { Soundtrack } from './sound';
import { fetchCatalog, fetchScene, fetchVoice, fetchVoiceIndex, fetchVoiceMotion, loadBundle } from './content-assets';
import { button, card, color, frame, palette, text } from './draw';
import { dialogueRepair, dialogueVoiceFallback, missionVoice, pilotVoice } from './voice-lines';
import { IslandArt } from './voyage-art';
import { VoyageGame, voyageButton, voyagePaper } from './voyage-game';
import type { VoyageOptions } from './voyage-game';
import { VoyageBackdrop, voyageRule, voyageTitle } from './voyage-presentation';
import { mixColor, venueDesign } from './venue-design';
import type { Coast } from './venue-design';
import { stageButton, stageColors, stagePostcard } from './venue-ui';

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
  private gameMatte?: { pen: Graphics; viewport: [number, number]; fill: string };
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
      const pen = frame(this.page, 'Full-screen stage surround', 0, 0, 750, 1334).addComponent(Graphics);
      this.gameMatte = { pen, viewport, fill };
      this.paintGameMatte();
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
      leave: () => this.voyageHome(index),
      advance: () => index + 1 < ISLANDS.length ? this.playVoyage(index + 1) : this.voyageHome(index),
      last: index === ISLANDS.length - 1,
    });
  }

  private openIsland(island: Island, state: IslandState, index: number,
    controls: Pick<VoyageOptions, 'lit' | 'practice' | 'save' | 'leave' | 'advance' | 'last'>, coast?: Coast): void {
    this.screenGeneration++;
    this.stopAudio();
    this.session = undefined;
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

  private chooseIslandPractice(scene: Scene): void {
    this.screenGeneration++;
    const venue = venueDesign(scene.variants[0].theme), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    stageButton(root, '‹ Stage', 38, 46, 148, 74, scheme, () => this.chooseMode(scene));
    text(root, `${scene.level} · Stage ${scene.id}`, 484, 54, 226, 55, 23, scheme.paper, true, true);
    voyageTitle(root, scene.title, 43, 146, 664, 123, 74, scheme.paper, true);
    text(root, 'Choose a location for the full dialogue.', 49, 272, 652, 65, 26, scheme.paper, false, true);
    scene.variants.forEach((variant, index) => {
      const colors = stageColors(venueDesign(variant.theme));
      const panel = card(root, 40, 375 + index * 240, 670, 211, colors.glass, 24, colors.edge);
      stagePostcard(panel, variant.theme, 18, 22, 149, colors);
      voyageTitle(panel, variant.location, 207, 12, 431, 73, 43, colors.paper);
      text(panel, `${variant.character} · ${variant.rounds} turns`, 210, 83, 428, 33, 22, colors.muted);
      const label = this.voyageSave.practice[variant.id] ? 'Resume island practice' : 'Start island practice';
      stageButton(panel, label, 209, 125, 429, 71, colors, () => this.playIslandPractice(scene, variant), true);
    });
  }

  private playIslandPractice(scene: Scene, variant: Variant): void {
    const island = practiceIsland(scene, variant);
    const index = LEVELS.indexOf(scene.level);
    const state = readIsland(island, this.voyageSave.practice[variant.id]) ?? newIsland();
    const leave = () => this.chooseIslandPractice(scene);
    this.scenes.set(sceneKey(scene.level, scene.id), scene);
    this.openIsland(island, state, index, {
      lit: false, last: false, practice: { stage: `${scene.level} · ${scene.id}` }, leave, advance: leave,
      save: (position, lit) => {
        if (lit) delete this.voyageSave.practice[variant.id];
        else this.voyageSave.practice[variant.id] = position;
        this.saveVoyage();
      },
    }, venueDesign(variant.theme).coast);
  }

  private menu(): void {
    this.screenGeneration++;
    this.soundtrack.music(this.progress.settings.sound ? 'map' : undefined);
    const level = this.level;
    const entries = this.catalog![level];
    const saved = this.voice.canRecognize ? this.progress.resume?.scene : undefined;
    const savedIndex = saved ? entries.findIndex((entry, index) => entry.playable && sceneKey(level, index + 1) === saved) : -1;
    const resume = savedIndex >= 0 && this.progress.unlocked(level, savedIndex + 1);
    let suggested = 1;
    while (entries[suggested]?.playable && this.progress.unlocked(level, suggested + 1)) suggested++;
    const featured = resume ? savedIndex + 1 : suggested;
    const theme = entries[featured - 1].themes[0];
    const venue = venueDesign(theme), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    voyageTitle(root, 'Stage library', 40, 27, 670, 80, 67, scheme.paper, true);
    stageButton(root, 'Challenges & ranks', 40, 112, 325, 105, scheme, () => this.activities());
    stageButton(root, 'Settings', 385, 112, 325, 105, scheme, () => this.settings());
    const hero = card(root, 40, 233, 670, 228, scheme.glass, 27, scheme.edge);
    hero.name = 'Featured stage';
    stagePostcard(hero, theme, 455, 15, 182, scheme);
    text(hero, `${level} · Stage ${featured}`, 28, 16, 395, 35, 22, scheme.accent, true);
    voyageTitle(hero, entries[featured - 1].title, 28, 50, 405, 61, 46, scheme.paper);
    const action = resume ? 'Resume dialogue' : 'Open stage';
    stageButton(hero, action, 28, 111, 271, 104, scheme,
      () => void this.loadScene(level, featured, { dialogue: resume }), true);

    LEVELS.forEach((level, i) => {
      const x = 40 + i * 113;
      const selected = level === this.level;
      stageButton(root, level, x, 476, 104, 104, scheme, () => {
        this.level = level;
        this.indexPage = 0;
        this.menu();
      }, selected);
    });
    voyageTitle(root, LEVEL_NAMES[LEVELS.indexOf(this.level)], 44, 590, 450, 71, 50, scheme.paper);
    const total = STAGES_PER_LEVEL[this.level];
    const pages = Math.ceil(total / 5);
    stageButton(root, `${this.indexPage * 5 + 1}–${Math.min(total, (this.indexPage + 1) * 5)} / ${total}`,
      523, 589, 187, 78, scheme, () => this.selectPage());

    entries.slice(this.indexPage * 5, this.indexPage * 5 + 5).forEach((entry, offset) => {
      const id = this.indexPage * 5 + offset + 1;
      const stars = this.progress.stars(this.level, id);
      const unlocked = this.progress.unlocked(this.level, id);
      const lab = entry.playable && !unlocked;
      const y = 675 + offset * 89;
      const row = card(root, 40, y, 670, 86, scheme.glass, 17, scheme.edge);
      const badge = card(row, 18, 17, 55, 52, venueDesign(entry.themes[0]).accent, 24);
      text(badge, String(id).padStart(2, '0'), 1, 0, 53, 52, 22, scheme.ink, true, true);
      text(row, entry.title, 91, 8, 420, 40, 28, scheme.paper, true);
      text(row, entry.objective, 91, 48, 426, 29, 21, scheme.muted);
      const state = stars ? '★'.repeat(stars) : lab ? 'Practice ›' : entry.playable ? 'Play ›' : 'Coming soon';
      text(row, state, 527, 9, 125, entry.playable ? 41 : 66, 24, entry.playable ? scheme.accent : scheme.muted, true, true);
      if (entry.playable) {
        const count = Object.keys(this.progress.history(this.level, id).cleared).length;
        const marks = '●'.repeat(count) + '○'.repeat(Math.max(0, entry.locations.length - count));
        text(row, marks, 527, 53, 125, 22, 17, scheme.muted, true, true);
      }
      row.on(Node.EventType.TOUCH_END, () => {
        if (entry.playable) this.loadScene(this.level, id);
        else this.menuNote(`Planned settings: ${entry.locations.join(' / ')}`);
      });
    });
    stageButton(root, 'Previous', 40, 1128, 156, 104, scheme, this.indexPage > 0 ? () => { this.indexPage--; this.menu(); } : undefined);
    stageButton(root, 'Echo Isles', 218, 1128, 314, 104, scheme, () => this.voyageHome());
    stageButton(root, 'Next', 554, 1128, 156, 104, scheme, this.indexPage + 1 < pages ? () => { this.indexPage++; this.menu(); } : undefined);
    const score = this.progress.totals();
    const note = this.progress.storageFailed ? 'Progress could not be saved.' : `${score.cleared}/${STAGE_COUNT} cleared · ${score.variants}/${VARIANT_COUNT} variants`;
    this.status = text(root, note, 45, 1240, 660, 58, 23, scheme.paper, false, true);
  }

  private selectPage(): void {
    this.screenGeneration++;
    const theme = this.catalog![this.level][this.indexPage * 5].themes[0];
    const venue = venueDesign(theme), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    const total = STAGES_PER_LEVEL[this.level];
    stageButton(root, '‹ Stages', 40, 65, 148, 68, scheme, () => this.menu());
    voyageTitle(root, `${this.level} stages`, 40, 156, 670, 83, 67, scheme.paper);
    for (let page = 0; page < Math.ceil(total / 5); page++) {
      const low = page * 5 + 1;
      const high = Math.min(total, low + 4);
      stageButton(root, `${low}–${high}`, 40 + (page % 4) * 171, 279 + Math.floor(page / 4) * 96, 157, 71, scheme,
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
    const theme = scene.variants[0].theme;
    const venue = venueDesign(theme), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    stageButton(root, '‹ Stages', 38, 46, 148, 74, scheme, () => this.leave());
    text(root, `${scene.level} · Stage ${scene.id}`, 484, 54, 226, 55, 23, scheme.paper, true, true);
    const hero = card(root, 40, 168, 670, 303, scheme.glass, 28, scheme.edge);
    stagePostcard(hero, theme, 410, 28, 216, scheme);
    voyageTitle(hero, scene.title, 25, 23, 370, 155, 66, scheme.paper);
    const objective = this.weeklyWeek === undefined ? scene.objective
      : `${this.weeklyWeek === -1 ? 'Stage trial' : 'Weekly challenge'} · ${scene.objective}`;
    text(hero, objective, 28, 185, 361, 90, 26, scheme.muted);
    const panel = card(root, 40, 505, 670, 184, scheme.glass, 24, scheme.edge);
    text(panel, 'Locations', 29, 17, 607, 43, 23, scheme.accent, true);
    text(panel, scene.variants.map(({ location }) => location).join('  ·  '), 28, 68, 612, 88, 31, scheme.paper);

    const official = this.voice.canRecognize && (this.weeklyWeek !== undefined || this.progress.unlocked(scene.level, scene.id));
    const saved = this.weeklyWeek === undefined && this.progress.resume?.scene === sceneKey(scene.level, scene.id) ? this.progress.resume : undefined;
    if (official) {
      const description = this.voice.provider === 'browser'
        ? 'Your browser may send speech to its recognition service.'
        : 'Your microphone audio is processed by WeChat.';
      text(root, description, 56, 717, 638, 74, 23, scheme.paper, false, true);
      stageButton(root, saved ? 'Resume stage' : 'Play stage', 40, 808, 670, 91, scheme,
        () => void this.authorize(scene, 'official', saved), true);
      if (saved) stageButton(root, 'Restart', 40, 920, 670, 67, scheme,
        () => void this.authorize(scene, 'official', undefined, saved.variant));
    } else {
      const note = this.voice.canRecognize ? 'Clear earlier stages to unlock ranked play.' : 'Speech recognition is unavailable on this device.';
      text(root, note, 53, 725, 644, 70, 25, scheme.paper, false, true);
    }
    if (this.voice.canRecognize) {
      stageButton(root, 'Speaking practice', 40, 1001, 670, 87, scheme,
        () => void this.authorize(scene, 'practice'), !official);
    }
    stageButton(root, 'Practice on an island', 40, 1104, 670, 88, scheme,
      () => this.chooseIslandPractice(scene), !this.voice.canRecognize);
    this.status = text(root, this.message, 42, 1206, 666, 81, 24, scheme.alert);
    if (this.message && this.voice.provider !== 'browser') {
      stageButton(root, 'Permissions', 540, 932, 170, 63, scheme, () => openVoiceSettings());
    }
  }

  private missionPicker(scene: Scene, ids: readonly MissionId[]): void {
    const venue = venueDesign(ids[0]), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    stageButton(root, '‹ Stages', 38, 46, 148, 74, scheme, () => this.leave());
    text(root, `${scene.level} · Stage ${scene.id}`, 484, 54, 226, 55, 23, scheme.paper, true, true);
    voyageTitle(root, scene.title, 41, 151, 668, 115, 76, scheme.paper, true);
    voyageRule(root, 375, 272, 124);
    const official = this.voice.canRecognize && this.progress.unlocked(scene.level, scene.id);
    ids.forEach((id, i) => {
      const y = 342 + i * 245;
      const colors = stageColors(venueDesign(id));
      const panel = card(root, 39, y, 672, 215, colors.glass, 23, colors.edge);
      stagePostcard(panel, id, 20, 22, 145, colors);
      const best = this.missionStore.best(id, 'official');
      voyageTitle(panel, MAPS[id].title, 209, 15, 428, 75, 46, colors.paper);
      if (best) text(panel, '★'.repeat(best), 211, 165, 398, 37, 22, colors.accent, true);
      if (this.voice.canRecognize) {
        const resumable = this.missionStore.resume(id, 'practice');
        stageButton(panel, resumable ? 'Resume practice' : 'Speaking practice', 209, 97, 212, 70, colors,
          () => void this.authorizeMission(scene, id, 'practice'), !official);
      }
      if (official) {
        const saved = this.missionStore.resume(id, 'official');
        stageButton(panel, saved ? 'Resume mission' : 'Play mission', 431, 97, 212, 70, colors,
          () => void this.authorizeMission(scene, id, 'official'), true);
      }
    });
    stageButton(root, `Dialogue stage · ${scene.variants[0].rounds} turns`, 40, 1005, 326, 84, scheme, () => this.chooseMode(scene, true));
    stageButton(root, 'Practice on an island', 384, 1005, 326, 84, scheme, () => this.chooseIslandPractice(scene), true);
    if (this.message || !this.voice.canRecognize) text(root, this.message ||
      'Speech recognition is unavailable here. Open the game in a supported browser with a microphone.',
      42, 1117, 665, 96, 23, scheme.paper, false, true);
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
      const { character, theme, id } = session.variant;
      const venue = venueDesign(theme);
      const root = this.surface(stageColors(venue).background, camera ? [FIELD_VIEW_TOP, FIELD_VIEW_TOP + FIELD_VIEW_HEIGHT] : undefined,
        camera ? undefined : venue.coast);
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
    const scheme = stageColors(venueDesign(variant.theme));
    const snapshot = session.snapshot();
    stageButton(root, '‹ Stages', 31, 49, 127, 68, scheme, () => this.leave());
    text(root, `${scene.level} · Stage ${scene.id}`, 169, 56, 290, 54, 22, scheme.muted, true);
    text(root, this.mode === 'official' ? 'Stage' : 'Speaking practice',
      548, 60, 169, 53, 22, scheme.accent, false, true);
    voyageTitle(root, variant.location, 38, 111, 470, 75, 60, scheme.paper);
    const progress = Math.min(variant.rounds, snapshot.responses.length + 1);
    text(root, `Turn ${progress} / ${variant.rounds}`, 533, 133, 183, 47, 23, scheme.paper, false, true);
    const gap = variant.rounds > 8 ? 4 : 8;
    const stepWidth = (194 - (variant.rounds - 1) * gap) / variant.rounds;
    for (let i = 0; i < variant.rounds; i++) {
      const tint = i < snapshot.responses.length ? scheme.accent : i < progress ? '#F0A87C' : scheme.edge;
      card(root, 523 + i * (stepWidth + gap), 183, stepWidth, 6, tint, 3);
    }

    if (this.phase === 'explore') {
      const panel = card(root, 39, this.field instanceof FirstPersonField ? 909 : 740, 672, 233, scheme.glass, 25, scheme.edge);
      voyageTitle(panel, `Talk to ${variant.character}`, 28, 16, 610, 76, 51, scheme.accent);
      text(panel, this.fieldMessage || scene.objective, 28, 93, 610, 92, 30, scheme.paper);
      if (!this.fieldMessage) text(panel, `${this.field!.plan.brief} · Optional context`, 28, 183, 610, 33, 22, scheme.muted);
      return;
    }

    const caption = card(root, 32, 722, 686, 186, scheme.glass, 28, scheme.edge);
    const speaker = card(root, 51, 698, 171, 52, scheme.accent, 22);
    voyageTitle(speaker, variant.character, 10, 0, 151, 52, 37, scheme.ink, true);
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
      stageButton(root, 'Replay audio', 528, 690, 170, 66, scheme, () => {
        if (this.phase !== 'waiting' || !this.lastNpc) return;
        this.playNpc(this.lastNpc, () => this.updateMic());
        this.updateMic();
      });
    }
    const upcoming = node?.speaker === 'npc' && node.next ? session.graph.nodes[node.next] : node;
    const extra = upcoming?.speaker === 'player' && this.help ? 89 : 0;
    if (upcoming?.speaker === 'player') {
      const help = card(root, 40, 922, 670, 74 + extra, scheme.panel, 22, scheme.edge);
      const toggle = (kind: 'hint' | 'example') => {
        if (this.phase !== 'waiting' && this.phase !== 'npc') return;
        this.help = this.help === kind ? undefined : kind;
        this.game();
      };
      stageButton(help, this.help === 'hint' ? 'Hide hint' : 'Hint', 20, 9, 304, 56, scheme, () => toggle('hint'));
      if (upcoming.example) {
        stageButton(help, this.help === 'example' ? 'Hide example' : 'Example', 346, 9, 304, 56, scheme, () => toggle('example'));
      }
      if (this.help === 'hint') text(help, upcoming.hint, 20, 75, 630, 80, 25, '#F5EFDC', true);
      if (this.help === 'example') {
        const examples = upcoming.alternate ? `“${upcoming.example}”\n“${upcoming.alternate.example}”` : `“${upcoming.example}”`;
        text(help, examples, 20, 75, 630, 80, 26, '#FFE2AA').node.name = 'Spoken example';
      }
    }
    this.status = text(root, this.message, 42, 1123 + extra, 666, 61, 24, scheme.alert);
    if (this.phase === 'npc' && !this.canInterrupt()) {
      const listen = card(root, 40, 1008 + extra, 670, 102, scheme.panel, 44, scheme.edge);
      text(listen, 'Listen…', 9, 4, 652, 94, 31, '#E5ECF7', true, true);
      return;
    }
    this.microphone = card(root, 63, 1008 + extra, 624, 102, scheme.accent, 46);
    this.microphoneText = text(this.microphone, '', 9, 4, 606, 94, 32, scheme.ink, true, true);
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
    const venue = venueDesign(variant.theme), scheme = stageColors(venue);
    const root = this.surface(scheme.background, undefined, venue.coast);
    stageButton(root, '‹ Stages', 40, 62, 143, 72, scheme, () => this.leave());
    const hero = card(root, 40, 177, 670, 254, scheme.glass, 28, scheme.edge);
    stagePostcard(hero, variant.theme, 460, 20, 198, scheme);
    if (!this.reducedMotion()) {
      hero.setScale(0.94, 0.94, 1);
      tween(hero).to(0.5, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }
    voyageTitle(hero, this.mode === 'official' ? 'Stage cleared' : 'Dialogue finished', 27, 31, 407, 122, 71, scheme.paper);
    text(hero, variant.location, 30, 162, 390, 55, 28, scheme.muted);
    if (reaction?.speaker === 'npc') {
      const quote = card(root, 40, 538, 670, 129, scheme.glass, 22, scheme.edge);
      text(quote, variant.character, 20, 10, 620, 31, 22, scheme.accent, true);
      text(quote, `“${reaction.line}”`, 20, 44, 630, 74, 26, scheme.paper);
    }
    if (this.mode === 'official' && result) {
      text(root, '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars), 42, 434, 666, 90, 61,
        scheme.accent, true, true);
      const matches = Array.from(new Set(result.responses.flatMap((item) => item.matches))).join(' · ');
      if (matches) text(root, `Replies used: ${matches}`, 46, 680, 656, 110, 27, scheme.paper);
      const branches = result.path.filter((id) => /hard|challenge|n1h/.test(id)).length;
      if (branches) text(root, `Answered ${branches} follow-up questions`, 45, 791, 660, 37, 23, scheme.paper);
      const history = this.progress.history(scene.level, scene.id);
      const left = scene.variants.filter(({ id }) => !(id in history.cleared)).length;
      const note = this.weeklyWeek !== undefined
        ? this.weeklyWeek === -1 ? 'Stage trial finished' : 'Weekly result saved'
        : left ? `${left} more dialogues to clear here.` : 'All dialogues cleared.';
      text(root, note, 44, 832, 662, 72, 29, scheme.paper);
    } else {
      text(root, 'Earn stars by completing speaking stages.', 45, 696, 660, 83, 26, scheme.paper);
    }
    stageButton(root, 'Try another dialogue', 40, 921, 670, 88, scheme, () => this.begin(scene, this.mode, undefined, undefined, variant.id), true);
    stageButton(root, 'Share challenge', 40, 1128, 670, 69, scheme, () => {
      const text = `Speaking Quest · ${scene.level} Stage ${scene.id} · ${scene.title}`;
      if (!share(text, `level=${scene.level}&scene=${scene.id}`)) {
        this.message = 'Sharing is unavailable on this device.';
        this.result();
      }
    });
    if (this.message) text(root, this.message, 40, 1210, 670, 65, 24, scheme.paper, false, true);
    const lastInLevel = scene.id === STAGES_PER_LEVEL[scene.level];
    const nextLevel = lastInLevel ? LEVELS[LEVELS.indexOf(scene.level) + 1] : scene.level;
    const nextId = lastInLevel ? 1 : scene.id + 1;
    if (this.mode === 'official' && this.weeklyWeek === undefined && nextLevel && this.catalog?.[nextLevel][nextId - 1]?.playable &&
      this.progress.unlocked(nextLevel, nextId)) {
      stageButton(root, 'Next stage', 40, 1029, 670, 79, scheme, () => {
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
    if (this.voyage) {
      this.soundtrack.music(this.progress.settings.sound ? 'isles' : undefined);
      this.voyage.resumeAudio();
    }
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
