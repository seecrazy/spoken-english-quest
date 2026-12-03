import { Label, Node, sys, UITransform, Vec3 } from 'cc';
import type { EventTouch } from 'cc';
import { canLight, canShift, finishWork, needsWork, nextStop, voyagePath, workAt } from '../domain/voyage';
import type { Island, IslandState, Mechanism, Point, Station } from '../domain/voyage';
import { ease } from '../domain/mission/performance';
import type { WorldProp } from '../domain/mission/world-props';
import { LEVELS, ROUND_LIMIT } from '../domain/model';
import type { NpcNode, Scene, Variant } from '../domain/model';
import { scenarioBrief } from '../domain/scenario';
import type { ScenarioBrief } from '../domain/scenario';
import { Session } from '../domain/session';
import type { Settings } from '../domain/progress';
import type { Voice } from '../voice/voice';
import { heardReply } from '../voice/voice';
import { card, frame, text } from './draw';
import { between, IslandArt } from './voyage-art';
import type { Hit, WorkMarker } from './voyage-art';
import { dialogueRepair } from './voice-lines';
import { scenarioCopy } from './scenario-panel';
import { voyageRule, voyageTitle } from './voyage-presentation';

export const voyagePaper = '#FFF3E4';
const secondary = '#F2E8E2';
const ink = '#312A49';
const gold = '#FFE2AE';
const surface = '#25253DF0';
const sceneHeight = 1150;
type Cue = 'ferry' | 'lift' | 'bridge' | 'seal' | 'light' | 'tap';

export function voyageButton(parent: Node, label: string, x: number, y: number, w: number, h: number,
  action?: () => void, prominent = false, style: 'pill' | 'plain' | 'island' = 'pill'): Node {
  const node = frame(parent, label, x, y, w, h);
  if (style === 'island') {
    card(node, (w - 62) / 2, (h - 62) / 2, 62, 62, prominent ? gold : '#2D294768', 31,
      prominent ? undefined : '#FFF3DA78');
  } else if (style === 'pill') {
    card(node, 0, 4, w, h - 8, prominent ? gold : '#CAC0E21B', Math.min(42, (h - 8) / 2),
      prominent ? '#FFF0D1' : '#ECE2F073');
  }
  node.name = label;
  text(node, label, 15, 4, w - 30, h - 8,
    style === 'island' ? 25 : prominent ? 30 : 25, prominent ? ink : voyagePaper, prominent || style === 'island', true);
  if (action) node.on(Node.EventType.TOUCH_END, action);
  return node;
}

export interface VoyageOptions {
  index: number;
  island: Island;
  state: IslandState;
  lit: boolean;
  reduced: boolean;
  settings: Settings;
  voice: Voice;
  save(state: IslandState, lit: boolean): void;
  load(station: Station): Promise<{ scene: Scene; variant: Variant }>;
  speak(node: NpcNode, ended: () => void, failed: () => void): void;
  lesson?: {
    stage: string;
    scenario: ScenarioBrief;
    ranked: boolean;
    variant: Variant;
    notes: readonly WorldProp[];
    finish(state: IslandState): string | undefined;
    share(): boolean;
  };
  lessons?(): void;
  destination?: { title: string; scenario: ScenarioBrief; arrive(): void };
  silence(): void;
  effect(name: Cue): void;
  leave(): void;
  advance(): void;
  last: boolean;
}
interface Motion { from: Point; to: string; progress: number; seconds: number }
interface Shift { mechanism: Mechanism; old: number; next: number; progress: number }
interface Conversation {
  station: Station;
  session: Session;
  scenario: ScenarioBrief;
  started: boolean;
  showingScenario: boolean;
  prompt?: NpcNode;
  shadow: boolean;
  couldUseShadow: boolean;
  audioPending: boolean;
  audioUnavailable: boolean;
  help?: 'hint' | 'example';
  repair?: string;
  message: string;
  heard: string;
}
interface StationLoad { station: Station; failed: boolean }
interface OpenWork { station: Station; briefing: boolean; scenario?: ScenarioBrief; message?: string }
type Capture = 'starting' | 'listening' | 'checking';

export class VoyageGame {
  private readonly art: IslandArt;
  private readonly hitAnchors = new Map<string, Node>();
  private readonly state: IslandState;
  private readonly island: Island;
  private hud?: Node;
  private mic?: Label;
  private route: string[] = [];
  private motion?: Motion;
  private shift?: Shift;
  private reveal?: { seal: string; elapsed: number };
  private time = 0;
  private drawnAt = -1;
  private dirty = true;
  private lit: boolean;
  private score?: string;
  private notebook?: 'index' | WorldProp;
  private openWork?: OpenWork;
  private workOnArrival?: OpenWork;
  private readonly readNotes = new Set<string>();
  private live = true;
  private notice = '';
  private talking?: Conversation;
  private pending?: StationLoad;
  private recording?: Capture;
  private utterance = 0;
  private releaseEarly = false;
  private listenTimer?: ReturnType<typeof setTimeout>;
  private touch?: { id: number; x: number; y: number; hit?: Hit };

  constructor(private readonly root: Node, private readonly options: VoyageOptions) {
    this.island = options.island;
    this.state = options.state;
    this.lit = options.lit;
    this.art = new IslandArt(root, options.island, 0, sceneHeight);
    const gestures = frame(this.art.root, 'Island controls', 0, 0, 750, sceneHeight);
    gestures.on(Node.EventType.TOUCH_START, (event: EventTouch) => this.touchStart(event));
    gestures.on(Node.EventType.TOUCH_END, (event: EventTouch) => this.touchEnd(event));
    gestures.on(Node.EventType.TOUCH_CANCEL, () => { this.touch = undefined; });
    const header = frame(root, 'Island heading', 0, 0, 750, 255);
    voyageButton(header, options.lesson || options.destination ? '‹ Lesson' : '‹ Isles', 35, 22, 158, 96, options.leave, false, 'plain');
    if (options.lessons) voyageButton(header, 'Lessons', 538, 22, 173, 96, options.lessons, false, 'plain');
    else if (options.lesson) {
      const key = this.notesKey(options.lesson.variant.id);
      try {
        const saved: unknown = JSON.parse(sys.localStorage.getItem(key) ?? '[]');
        if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') this.readNotes.add(id);
      } catch { /* Notes remain available when storage is unavailable. */ }
      text(header, options.lesson.stage, 250, 34, 250, 68, 24, voyagePaper, true, true);
      voyageButton(header, 'Notebook', 527, 22, 184, 96, () => {
        if (this.recording || this.pending || this.motion || this.shift || this.lit || this.talking?.showingScenario) return;
        this.notebook = 'index';
        this.renderHud();
      }, false, 'plain');
    }
    voyageTitle(header, this.island.title, 38, 109, 674, 100, 75, voyagePaper, true);
    voyageRule(header, 375, 228, 107);
    this.paint();
    this.renderHud();
  }

  update(dt: number): void {
    if (!this.live) return;
    this.time += Math.min(0.06, dt);
    if (this.motion) {
      const motion = this.motion;
      motion.progress = Math.min(1, motion.progress + dt / motion.seconds);
      if (motion.progress === 1) {
        this.state.at = motion.to;
        this.motion = undefined;
        this.save();
        if (this.route.length) this.walkNext();
        else this.arrive();
        if (!this.live) return;
      }
      this.dirty = true;
    }
    if (this.shift) {
      const shift = this.shift;
      shift.progress = Math.min(1, shift.progress + dt / (this.options.reduced ? 0.015 : shift.mechanism.kind === 'bridge' ? 0.78 : 0.92));
      if (shift.progress === 1) {
        this.state.stops[shift.mechanism.id] = shift.next;
        this.shift = undefined;
        this.save();
        this.renderHud();
      }
      this.dirty = true;
    }
    if (this.reveal) {
      this.reveal.elapsed += dt;
      if (this.reveal.elapsed > 0.74) this.reveal = undefined;
      this.dirty = true;
    }
    if ((this.dirty && this.time - this.drawnAt >= 1 / 40) ||
      (!this.options.reduced && this.time - this.drawnAt >= (this.talking ? 0.075 : 0.14))) this.paint();
  }

  suspend(): void {
    this.interrupt();
    this.options.silence();
    if (this.talking) this.talking.audioPending = false;
    this.save();
    if (this.live) this.renderHud();
  }

  resumeAudio(): void {
    if (this.talking?.started && this.talking.session.node?.speaker === 'npc') this.advanceDialogue(this.talking);
  }

  dispose(): void {
    this.live = false;
    this.pending = undefined;
    this.interrupt();
    this.options.silence();
  }

  private save(): void { this.options.save(this.state, this.lit); }

  private paint(): void {
    const shift = this.shift;
    let player = this.art.point(this.state.at, this.state);
    if (this.motion) {
      const target = this.art.point(this.motion.to, this.state);
      const eased = ease(this.motion.progress);
      const betweenSteps = between(this.motion.from, target, eased);
      player = [betweenSteps[0], betweenSteps[1],
        betweenSteps[2] + (this.options.reduced ? 0 : Math.sin(eased * Math.PI * 4) * 0.027)];
    }
    const fraction = shift ? ease(shift.progress) : 1;
    if (shift && this.state.at === shift.mechanism.id) {
      player = between(shift.mechanism.stops[shift.old].at, shift.mechanism.stops[shift.next].at, fraction);
    }
    this.art.draw(this.state, player, this.options.reduced ? 0 : this.time,
      shift && { id: shift.mechanism.id, old: shift.old, next: shift.next, fraction },
      this.lit, this.talking?.station.at, this.reveal && { seal: this.reveal.seal, fraction: ease(this.reveal.elapsed / 0.74) },
      this.workMarkers(), this.island.stations.some(({ at }) => this.state.work?.[at]?.step === 'carrying'));
    for (const anchor of this.hitAnchors.values()) anchor.active = false;
    for (const hit of this.art.hit) {
      const name = `${{ land: 'Land', control: 'Control', actor: 'Keeper', brief: 'Briefing', work: 'Task' }[hit.kind]} · ${hit.id}`;
      let anchor = this.hitAnchors.get(name);
      if (!anchor) {
        anchor = frame(this.art.root, name, 0, 0, 1, 1);
        this.hitAnchors.set(name, anchor);
      }
      anchor.setPosition(hit.point[0] - 375, sceneHeight / 2 - hit.point[1]);
      anchor.active = true;
    }
    this.dirty = false;
    this.drawnAt = this.time;
  }

  private workMarkers(): WorkMarker[] {
    if (this.lit) return [];
    const marks: WorkMarker[] = [];
    const next = this.island.stations.find((station) => !this.state.seals.includes(station.at));
    if (next) marks.push({ id: next.at, at: this.briefingAt(next), kind: 'brief',
      state: this.state.work?.[next.at]?.briefed ? 'done' : undefined });
    if (this.options.destination) return marks;
    for (const station of this.island.stations) {
      const progress = this.state.work?.[station.at];
      const at = workAt(station, this.state);
      if (at) marks.push({ id: station.at, at, kind: station.work.kind });
      else if (progress?.step === 'done') marks.push({ id: station.at, at: station.work.at, kind: station.work.kind,
        state: progress.choice ?? 'done' });
    }
    return marks;
  }

  private briefingAt(station: Station): string {
    return this.island.stations[0] === station ? 'start' : station.at;
  }

  private hitAt(x: number, y: number): Hit | undefined {
    let best: Hit | undefined, distance = 1;
    for (const hit of this.art.hit) {
      const closeness = Math.hypot(x - hit.point[0], y - hit.point[1]) / hit.radius;
      const rank = closeness * (hit.kind === 'land' ? 1.15 : 1);
      if (closeness < 1 && rank < distance) { best = hit; distance = rank; }
    }
    return best;
  }

  private touchPoint(event: EventTouch): [number, number] {
    const p = event.getUILocation();
    const local = this.art.root.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
    return [local.x + 375, sceneHeight / 2 - local.y];
  }

  private touchStart(event: EventTouch): void {
    if (this.touch || this.talking || this.pending || this.notebook || this.openWork || this.motion || this.shift || this.lit) return;
    const id = event.getID();
    if (id === null) return;
    const [x, y] = this.touchPoint(event);
    this.touch = { id, x, y, hit: this.hitAt(x, y) };
  }

  private touchEnd(event: EventTouch): void {
    const touch = this.touch;
    if (touch?.id !== event.getID()) return;
    this.touch = undefined;
    if (!touch.hit || this.talking || this.pending || this.notebook || this.openWork || this.motion || this.shift || this.lit) return;
    const [x, y] = this.touchPoint(event);
    const dx = x - touch.x, dy = touch.y - y;
    if (touch.hit.kind === 'control') {
      const direction = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      this.operate(touch.hit.id, Math.abs(direction) < 25 ? 1 : direction);
    } else if (Math.hypot(dx, dy) < 42) {
      if (touch.hit.kind === 'brief' || touch.hit.kind === 'work') this.visitWork(touch.hit.id, touch.hit.kind === 'brief');
      else this.go(touch.hit.id);
    }
  }

  private go(target: string, visit?: OpenWork): void {
    const path = voyagePath(this.island, this.state, target);
    if (!path) {
      const mechanism = this.island.mechanisms.find(({ id }) => id === target);
      this.notice = mechanism ? 'Call it to your landing with its brass control.'
        : target === 'light' && !this.island.stations.every(({ at }) => this.state.seals.includes(at))
          ? 'Meet the keeper before heading for the light.' : 'Find a landing connected to the path you’re on.';
      this.renderHud();
      return;
    }
    this.workOnArrival = visit;
    this.notice = '';
    if (!path.length) { this.arrive(); return; }
    this.route = path;
    this.walkNext();
    this.options.effect('tap');
    this.renderHud();
  }

  private walkNext(): void {
    const to = this.route.shift();
    if (!to) return;
    const from = this.art.point(this.state.at, this.state);
    const end = this.art.point(to, this.state);
    const distance = Math.hypot(from[0] - end[0], from[1] - end[1], (from[2] - end[2]) * 1.4);
    this.motion = { from, to, progress: 0,
      seconds: this.options.reduced ? 0.026 : Math.max(0.25, Math.min(0.94, distance * 0.22)) };
  }

  private operate(id: string, direction: number): void {
    const mechanism = this.island.mechanisms.find((item) => item.id === id);
    if (!mechanism) return;
    if (!canShift(mechanism, this.state)) {
      this.notice = 'Walk to one of its landings to use this control.';
      this.renderHud();
      return;
    }
    this.notice = '';
    this.shift = { mechanism, old: this.state.stops[id] ?? 0, next: nextStop(mechanism, this.state, direction), progress: 0 };
    this.options.effect(mechanism.kind);
    this.renderHud();
  }

  private arrive(): void {
    if (this.workOnArrival) {
      const next = this.openWork = this.workOnArrival;
      this.workOnArrival = undefined;
      if (next.briefing) {
        const work = this.state.work ??= {};
        (work[next.station.at] ??= {}).briefed = true;
        this.save();
        if (this.options.destination) next.scenario = this.options.destination.scenario;
        else void this.options.load(next.station).then(({ scene, variant }) => {
          if (!this.live || this.openWork !== next) return;
          next.scenario = scenarioBrief(scene, variant);
          this.renderHud();
        }).catch(() => { /* The island notice is still readable. */ });
      }
      this.options.effect('tap');
      this.renderHud();
      return;
    }
    const station = this.island.stations.find(({ at }) => at === this.state.at && !this.state.seals.includes(at));
    if (station && this.options.destination) { this.options.destination.arrive(); return; }
    if (canLight(this.island, this.state)) {
      this.lit = true;
      this.score = this.options.lesson?.finish(this.state);
      this.save();
      this.options.effect('light');
    } else {
      if (station) void this.openStation(station);
      else if (this.state.at === 'light') this.notice = this.island.stations.some((item) => needsWork(item, this.state))
        ? 'Finish the keeper’s task before lighting the beacon.' : 'Finish the remaining dialogue to light the beacon.';
    }
    this.renderHud();
  }

  private visitWork(id: string, briefing: boolean): void {
    const station = this.island.stations.find(({ at }) => at === id);
    if (!station) return;
    const progress = this.state.work?.[id];
    const destination = briefing ? this.briefingAt(station) : workAt(station, this.state) ??
      (progress?.step === 'done' ? station.work.at : undefined);
    if (destination) this.go(destination, { station, briefing });
  }

  private async openStation(station: Station): Promise<void> {
    const loading: StationLoad = { station, failed: false };
    this.pending = loading;
    this.renderHud();
    try {
      const { scene, variant } = await this.options.load(station);
      if (!this.live || this.pending !== loading) return;
      const saved = this.state.dialogue?.[station.at];
      const session = new Session(scene, variant, saved);
      const path = session.snapshot().path;
      const previous = [...path].reverse().map((id) => session.graph.nodes[id]).find((node): node is NpcNode => node.speaker === 'npc');
      const talk: Conversation = {
        station, session, prompt: previous, shadow: !this.options.voice.canRecognize && !this.options.lesson?.ranked,
        scenario: scenarioBrief(scene, variant), started: Boolean(saved), showingScenario: !saved,
        couldUseShadow: false, audioPending: false, audioUnavailable: false, message: '', heard: '',
      };
      this.pending = undefined;
      this.talking = talk;
      if (talk.started) this.beginTalking(talk);
      else this.renderHud();
    } catch {
      if (!this.live || this.pending !== loading) return;
      loading.failed = true;
      this.renderHud();
    }
  }

  private beginTalking(talk: Conversation): void {
    talk.showingScenario = false;
    talk.started = true;
    if (talk.session.node?.speaker === 'player' && talk.prompt) this.playPrompt(talk, talk.prompt, false);
    else this.advanceDialogue(talk);
  }

  private closeTalk(): void {
    this.pending = undefined;
    this.interrupt();
    this.options.silence();
    this.talking = undefined;
    this.renderHud();
  }

  private saveDialogue(talk: Conversation): void {
    (this.state.dialogue ??= {})[talk.station.at] = talk.session.snapshot();
    this.save();
  }

  private playPrompt(talk: Conversation, prompt: NpcNode, advance: boolean): void {
    talk.prompt = prompt;
    talk.audioPending = true;
    talk.audioUnavailable = false;
    this.renderHud();
    this.options.speak(prompt, () => {
      if (!this.live || this.talking !== talk) return;
      talk.audioPending = false;
      if (advance) {
        talk.session.advanceNpc();
        this.advanceDialogue(talk);
      } else this.renderHud();
    }, () => {
      if (this.talking === talk) {
        talk.audioUnavailable = true;
        talk.message = 'Replay to try the recording again, or read the caption.';
      }
    });
  }

  private advanceDialogue(talk: Conversation): void {
    const node = talk.session.node;
    if (node) {
      this.saveDialogue(talk);
      if (node.speaker === 'npc') this.playPrompt(talk, node, true);
      else this.renderHud();
      return;
    }
    const result = talk.session.result;
    if (!result) return;
    const { station } = talk;
    const work = (this.state.work ??= {})[station.at] ??= {};
    work.step = 'ready';
    const alternative = result.responses.find((response) => response.alternate);
    const remarks = result.path.map((id) => talk.session.graph.nodes[id])
      .filter((candidate): candidate is NpcNode => candidate.speaker === 'npc' && candidate.next !== null);
    const reaction = alternative ? talk.session.graph.nodes[result.path[result.path.indexOf(alternative.node) + 1]]
      : station.work.turns ? remarks.find((remark) => remark.line.toLowerCase().includes(station.work.turns![0].toLowerCase()))
        : remarks.find((remark) => remark.briefing) ?? remarks[1];
    if (reaction?.speaker === 'npc') work.quote = (reaction.briefing || reaction.line).slice(0, 280);
    this.state.seals.push(talk.station.at);
    this.saveDialogue(talk);
    if (!this.options.reduced) this.reveal = { seal: talk.station.at, elapsed: 0 };
    this.notice = `Dialogue complete · ${result.responses.length} replies. ${this.workInstruction(station)}`;
    this.options.effect('seal');
    this.closeTalk();
  }

  private workInstruction(station: Station): string {
    const { work, speaker } = station;
    const target = this.island.terraces.find(({ id }) => id === work.at)?.name ?? work.at;
    if (work.kind === 'carry') return this.state.work?.[station.at]?.step === 'ready' ? `Collect ${work.item.toLowerCase()} from ${speaker}.`
      : `Carry ${work.item.toLowerCase()} to ${target}.`;
    return work.kind === 'sign' ? `Set the sign at ${target}.` : `Leave your notes at ${target}.`;
  }

  private applyWork(opened: OpenWork, action: Parameters<typeof finishWork>[2], direction?: string): void {
    const { station } = opened;
    if (!finishWork(station, this.state, action, direction)) {
      opened.message = station.work.turns ? 'That turn misses the library. Check Maya’s directions.'
        : 'That points back to the keeper. Check the destination on your task.';
      this.options.effect('tap');
      this.renderHud();
      return;
    }
    this.openWork = undefined;
    this.notice = action === 'take' ? this.workInstruction(station) :
      action === 'send' ? 'Notes posted for the next shift.' : action === 'review' ? 'Notes pinned for a second look.' :
        action === 'point' ? `Sign set toward ${station.work.destination}.` : `${station.work.item} handed over.`;
    this.save();
    this.options.effect(action === 'take' ? 'tap' : 'seal');
    this.renderHud();
  }

  private shadowReply(talk: Conversation): void {
    if (talk.audioPending || talk.session.node?.speaker !== 'player') return;
    talk.session.advancePractice();
    talk.message = '';
    talk.heard = '';
    this.advanceDialogue(talk);
  }

  private canInterrupt(talk: Conversation): boolean {
    const node = talk.session.node;
    return !talk.shadow && talk.audioPending && node?.speaker === 'npc' && Boolean(node.interruptible);
  }

  private async capture(): Promise<void> {
    const talk = this.talking;
    if (!talk || talk.shadow || this.recording) return;
    const interruptible = this.canInterrupt(talk);
    if (!interruptible && (talk.audioPending || talk.session.node?.speaker !== 'player')) return;
    this.releaseEarly = false;
    this.options.silence();
    if (interruptible) {
      talk.audioPending = false;
      talk.session.advanceNpc();
      this.saveDialogue(talk);
    }
    this.recording = 'starting';
    this.micLabel();
    const token = ++this.utterance;
    const limit = ROUND_LIMIT[talk.session.scene.level];
    try {
      await this.options.voice.requestAccess();
      if (!this.live || token !== this.utterance) return;
      const work = this.options.voice.capture(limit, () => {
        if (token !== this.utterance) return;
        this.recording = 'listening';
        this.listenTimer = setTimeout(() => this.stop(), limit * 1000);
        this.micLabel();
      });
      if (this.releaseEarly) this.stop();
      const reply = await work;
      if (!this.live || token !== this.utterance) return;
      this.recording = undefined;
      if (reply.text.trim()) {
        const verdict = talk.session.respond(reply);
        if (verdict.pass) {
          talk.message = '';
          talk.heard = '';
          talk.help = undefined;
          talk.repair = undefined;
          this.advanceDialogue(talk);
          return;
        }
        this.saveDialogue(talk);
        talk.message = verdict.message;
        talk.heard = heardReply(reply.text);
        if (!talk.repair) {
          const repair = dialogueRepair(talk.session.variant.character);
          talk.repair = repair.line;
          this.options.speak({ ...repair, speaker: 'npc', next: null, expression: 'curious' }, () => {}, () => {});
        }
      } else {
        talk.message = 'No English was recognized. Listen and try again.';
        talk.heard = '';
      }
      this.renderHud();
    } catch (failure) {
      if (!this.live || token !== this.utterance) return;
      this.recording = undefined;
      talk.message = failure instanceof Error ? failure.message : 'Microphone unavailable.';
      talk.heard = '';
      talk.couldUseShadow = !this.options.lesson?.ranked;
      this.renderHud();
    } finally {
      if (token === this.utterance) clearTimeout(this.listenTimer);
    }
  }

  private stop(): void {
    if (this.recording !== 'starting' && this.recording !== 'listening') return;
    this.releaseEarly = true;
    this.options.voice.stop();
    if (this.recording === 'listening') {
      this.recording = 'checking';
      this.micLabel();
    }
  }

  private interrupt(): void {
    this.utterance++;
    clearTimeout(this.listenTimer);
    if (this.recording) this.options.voice.cancel();
    this.recording = undefined;
  }

  private micLabel(): void {
    if (!this.mic) return;
    this.mic.string = this.recording === 'starting' ? 'Opening microphone…' : this.recording === 'checking'
      ? 'Checking reply…' : this.recording === 'listening'
        ? this.options.settings.recordMode === 'hold' ? 'Listening · Release to send' : 'Listening · Tap to send'
        : this.talking && this.canInterrupt(this.talking)
          ? this.options.settings.recordMode === 'hold' ? 'Hold to jump in' : 'Tap to jump in'
          : this.options.settings.recordMode === 'hold' ? 'Hold to speak' : 'Tap to speak';
  }

  private renderHud(): void {
    this.dirty = true;
    if (this.hud) { this.hud.removeFromParent(); this.hud.destroy(); }
    this.mic = undefined;
    this.hud = frame(this.root, 'Voyage overlay', 0, 0, 750, 1334);
    if (this.notebook && this.options.lesson) { this.renderNotebook(this.hud, this.options.lesson, this.notebook); return; }
    if (this.openWork) { this.renderWork(this.hud, this.openWork); return; }
    if (this.lit) {
      const panel = frame(this.hud, 'Island complete', 30, 1014, 690, 300);
      voyageRule(panel, 345, 3, 113);
      const lesson = this.options.lesson;
      const title = lesson ? lesson.ranked ? 'Lesson cleared' : 'Practice complete' : this.options.last ? 'The isles are lit' : 'Light restored';
      voyageTitle(panel, title, 22, 21, 646, 76, 61, gold, true);
      text(panel, this.island.finish, 23, 98, 644, 38, 25, secondary, false, true);
      const saved = Object.values(this.state.dialogue ?? {});
      const turns = saved.reduce((total, dialogue) => total + dialogue.responses.length, 0);
      if (turns) text(panel, `${turns} replies completed${this.score ? ` · ${this.score}` : ''}`, 23, 136, 644, 34, 21, gold, false, true);
      if (lesson) {
        voyageButton(panel, 'Back to lesson', 24, 173, 344, 104, this.options.advance, true);
        voyageButton(panel, 'Share', 391, 173, 273, 104, () => {
          if (!lesson.share()) { this.notice = 'Sharing is unavailable on this device.'; this.renderHud(); }
        });
        if (this.notice) text(panel, this.notice, 23, 274, 644, 29, 18, secondary, false, true);
      } else voyageButton(panel, this.options.last ? 'Back to the isles' : 'Next island', 124, 173, 442, 104, this.options.advance, true);
      return;
    }
    if (this.talking) {
      if (this.talking.showingScenario) this.conversationBrief(this.hud, this.talking);
      else this.dialogue(this.hud, this.talking);
      return;
    }
    if (this.pending) {
      const { station, failed } = this.pending;
      const loading = card(this.hud, 26, 1040, 698, 266, surface, 36, '#EDC9B66D');
      voyageTitle(loading, station.speaker, 25, 15, 647, 62, 42, gold);
      text(loading, failed ? 'The dialogue could not load.' : 'Opening the dialogue…', 26, 83, 646, 55, 28, voyagePaper);
      if (failed) voyageButton(loading, 'Retry', 27, 155, 309, 93, () => void this.openStation(station), true);
      voyageButton(loading, 'Close', 361, 155, 309, 93, () => this.closeTalk());
      return;
    }
    const panel = frame(this.hud, 'Island directions', 31, 1122, 688, 190);
    voyageRule(panel, 344, 6, 102);
    const landing = this.island.terraces.find(({ id }) => id === this.state.at)?.name;
    const mechanism = this.island.mechanisms.find(({ id }) => id === this.state.at);
    const action = this.shift ? 'The landing is moving…' : this.motion ? 'On the way…' : landing ?? (mechanism?.kind === 'lift' ? 'On the lift' : mechanism?.kind === 'bridge' ? 'On the turnbridge' : 'On the ferry');
    voyageTitle(panel, action, 24, 23, 640, 58, 43, voyagePaper, true);
    const first = !this.options.lesson && !this.options.destination && this.options.index === 0;
    const pendingWork = this.island.stations.find((station) => needsWork(station, this.state));
    const note = this.notice || (this.motion || this.shift ? ''
      : mechanism ? 'Tap the brass control to move. Tap the stone to step off.'
      : pendingWork ? this.workInstruction(pendingWork)
      : first && this.state.at === 'start' ? 'Read the notice at the landing, or walk across to Lily.'
      : first && this.state.at === 'keeper' ? 'Tap the deck to board the ferry.'
      : this.options.destination ? `Walk to ${this.options.destination.title} and tap the entrance.`
      : this.state.at === 'start' ? 'Read the notice at the landing, or follow the path to the keeper.'
      : 'Tap a terrace to walk. Tap or drag a brass control to shift the path.');
    if (note) text(panel, note, 31, 95, 626, 67, 23, secondary, false, true);
  }

  private renderWork(root: Node, opened: OpenWork): void {
    const { station, briefing } = opened;
    const { work, speaker } = station;
    const progress = this.state.work?.[station.at];
    if (opened.scenario) {
      this.briefPanel(root, 'Island notice', opened.scenario, 'Back to the island', () => {
        this.openWork = undefined;
        this.renderHud();
      }, undefined, this.options.destination ? undefined : work.clue);
      return;
    }
    const sheet = card(root, 26, 824, 698, 488, surface, 34, '#EDC9B66D');
    voyageTitle(sheet, briefing ? 'Island notice' : work.item, 29, 12, 490, 73, 51, gold);
    const close = () => {
      this.openWork = undefined;
      this.renderHud();
    };
    voyageButton(sheet, 'Close', 532, 10, 140, 97, close, false, 'plain');
    voyageRule(sheet, 349, 104, 616);
    if (briefing) {
      const destination = this.island.terraces.find(({ id }) => id === station.at)?.name;
      text(sheet, work.clue, 31, 123, 635, 140, 32, voyagePaper);
      text(sheet, `Find ${speaker} at ${destination}.`, 31, 271, 635, 63, 26, gold);
      voyageButton(sheet, 'Back to the island', 70, 367, 558, 99, close, true);
      return;
    }
    if (progress?.step === 'done') {
      const outcome = work.kind === 'carry' ? 'Handed over.' : work.kind === 'sign' ? `Points toward ${work.destination}.`
        : progress.choice === 'review' ? 'Flagged for a second look.' : 'Posted for the next shift.';
      text(sheet, outcome, 31, 120, 635, 74, 32, voyagePaper);
      if (progress.quote) text(sheet, `“${progress.quote}”`, 31, 207, 635, 151, 24, secondary);
      voyageButton(sheet, 'Back to the island', 70, 367, 558, 99, close, true);
      return;
    }
    const quote = progress?.quote;
    const subtitle = work.kind === 'sign' ? work.turns ? `Which turn did ${speaker} give you for the library?`
      : `The next visitor needs ${work.destination}. Which way should the sign point?`
      : work.kind === 'record' ? 'Send this note to the next shift, or leave it flagged for review.' : this.workInstruction(station);
    text(sheet, subtitle, 31, 123, 635, quote || opened.message ? 101 : 190, 28, voyagePaper);
    if (quote) text(sheet, `“${quote}”`, 31, 224, 635, opened.message ? 80 : 121, 24, gold);
    if (opened.message) text(sheet, opened.message, 31, 306, 635, 50, 22, gold);
    if (work.kind === 'carry') {
      const collect = progress?.step === 'ready';
      voyageButton(sheet, collect ? 'Take it' : 'Hand it over', 67, 365, 563, 103,
        () => this.applyWork(opened, collect ? 'take' : 'deliver'), true);
    } else if (work.kind === 'sign') {
      const previous = this.island.terraces.find(({ id }) => id === station.at)?.name;
      const other = previous !== work.destination ? previous! : this.island.terraces[0].name;
      const directions = work.turns ? [work.turns[0], work.turns[1]] : [other, work.destination!];
      for (const [index, direction] of directions.entries()) {
        voyageButton(sheet, direction, 28 + 326 * index, 365, 316, 103, () => this.applyWork(opened, 'point', direction));
      }
    } else {
      voyageButton(sheet, 'Flag for review', 28, 365, 316, 103, () => this.applyWork(opened, 'review'));
      voyageButton(sheet, 'Post to next shift', 354, 365, 316, 103, () => this.applyWork(opened, 'send'), true);
    }
  }

  private briefPanel(root: Node, title: string, brief: ScenarioBrief, action: string, next: () => void,
    close?: () => void, islandStep?: string): void {
    const height = 560 + (brief.reference ? 108 : 0) + (islandStep ? 92 : 0);
    const panel = card(root, 26, 1312 - height, 698, height, surface, 36, '#EDC9B66D');
    voyageTitle(panel, title, 30, 14, close ? 480 : 637, 76, 48, gold);
    if (close) voyageButton(panel, 'Close', 532, 7, 138, 90, close, false, 'plain');
    voyageRule(panel, 349, 101, 628);
    const after = scenarioCopy(panel, brief, 30, 117, 638, voyagePaper, gold);
    if (islandStep) {
      text(panel, 'On the island', 30, after, 638, 29, 21, gold, true);
      text(panel, islandStep, 30, after + 29, 638, 62, 23, secondary);
    }
    voyageButton(panel, action, 58, height - 109, 582, 95, next, true);
  }

  private conversationBrief(root: Node, talk: Conversation): void {
    this.briefPanel(root, talk.session.variant.location, talk.scenario, talk.started ? 'Back to dialogue' : 'Start conversation', () => {
      if (!talk.started) this.beginTalking(talk);
      else {
        talk.showingScenario = false;
        this.renderHud();
      }
    }, talk.started ? undefined : () => this.closeTalk());
  }

  private notesKey(variant: string): string { return `eqg_scene_notes_v1:${variant}`; }

  private renderNotebook(root: Node, lesson: NonNullable<VoyageOptions['lesson']>, opened: 'index' | WorldProp): void {
    const sheet = card(root, 26, 280, 698, 888, surface, 36, '#EDC9B66D');
    voyageTitle(sheet, opened === 'index' ? 'Notebook' : opened.title, 25, 14, 488, 99, 56, gold);
    voyageButton(sheet, 'Close', 532, 15, 139, 98, () => {
      this.notebook = undefined;
      this.renderHud();
    }, false, 'plain');
    if (opened === 'index') {
      lesson.notes.forEach((prop, index) => {
        voyageButton(sheet, prop.title, 31 + (index % 2) * 321, 152 + Math.floor(index / 2) * 152, 303, 135,
          () => {
            this.readNotes.add(prop.id);
            try { sys.localStorage.setItem(this.notesKey(lesson.variant.id), JSON.stringify(Array.from(this.readNotes))); }
            catch { /* Keep the notebook readable during this lesson. */ }
            this.notebook = prop;
            this.renderHud();
          }, this.readNotes.has(prop.id));
      });
      return;
    }
    const followUp = typeof lesson.variant.followUp === 'object' ? lesson.variant.followUp : undefined;
    const textForNote = opened.task === 'objective' ? `${lesson.scenario.situation}\n${lesson.scenario.task}` : opened.task === 'evidence'
      ? [this.talking?.prompt?.briefing || followUp?.topic || lesson.scenario.task, followUp?.action].filter(Boolean).join('\n')
      : opened.fact;
    text(sheet, textForNote ?? '', 36, 142, 626, 331, 34, voyagePaper);
    if (opened.phrase) text(sheet, opened.phrase, 36, 497, 626, 137, 31, gold);
    voyageButton(sheet, '‹ Notebook', 36, 702, 287, 108, () => {
      this.notebook = 'index';
      this.renderHud();
    });
  }

  private dialogue(root: Node, talk: Conversation): void {
    const panel = card(root, 26, 769, 698, 542, surface, 36, '#EDC9B66D');
    const { session } = talk;
    const { node } = session;
    const reply = node?.speaker === 'player' ? node : node?.speaker === 'npc' && node.next ? session.graph.nodes[node.next] : undefined;
    const turn = Math.min(session.variant.rounds, session.snapshot().responses.length + 1);
    voyageTitle(panel, session.variant.character, 30, 18, 212, 59, 45, gold);
    text(panel, `Turn ${turn} / ${session.variant.rounds}`, 239, 18, 138, 55, 23, secondary, false, true);
    voyageButton(panel, 'Task', 386, 7, 134, 83, () => {
      if (this.recording) return;
      talk.showingScenario = true;
      this.renderHud();
    }, false, 'plain');
    voyageButton(panel, 'Close', 532, 7, 138, 83, () => this.closeTalk(), false, 'plain');
    voyageRule(panel, 349, 90, 630, '#F2CBA754');
    const prompt = talk.prompt;
    const ranked = this.options.lesson?.ranked && !talk.audioUnavailable;
    const level = session.scene.level;
    const listenOnly = ranked && LEVELS.indexOf(level) >= 3 && !prompt?.briefing;
    const keywords = ranked && level === 'B1' && !prompt?.briefing ? prompt?.line.match(/[A-Za-z]{6,}/g)?.slice(-4).join(' · ') : undefined;
    const caption = listenOnly ? 'Listen and respond in your own words.' : keywords ??
      (prompt ? [prompt.line, prompt.briefing !== prompt.line ? prompt.briefing : undefined].filter(Boolean).join('\n') : '…');
    text(panel, caption, 30, 106, 638, 141, 31, voyagePaper);
    const example = reply?.speaker === 'player' && reply.alternate && !talk.shadow ? [reply.example, reply.alternate.example].filter(Boolean).join('\n')
      : reply?.speaker === 'player' ? reply.example : undefined;
    const detail = talk.help === 'hint' && reply?.speaker === 'player' ? reply.hint
      : talk.help === 'example' || talk.shadow ? example
        : talk.message;
    if (detail) text(panel, detail, 30, 253, 638, talk.repair && !talk.help ? 50 : 76, 25, gold);
    if (talk.repair && !talk.help) text(panel, talk.repair, 30, 301, 638, 29, 19, secondary);
    if (talk.heard) text(panel, talk.heard, 30, 331, 638, 27, 19, secondary);
    const replay = () => {
      if (prompt && !this.recording && !talk.audioPending) this.playPrompt(talk, prompt, false);
    };
    const toggleHelp = (kind: 'hint' | 'example') => {
      if (this.recording) return;
      talk.help = talk.help === kind ? undefined : kind;
      this.renderHud();
    };
    voyageButton(panel, 'Replay', 25, 358, 186, 66, replay, false, 'plain');
    if (reply?.speaker === 'player') {
      voyageButton(panel, talk.help === 'hint' ? 'Hide hint' : 'Hint', 221, 358, 215, 66, () => toggleHelp('hint'), false, 'plain');
      if (reply.example) voyageButton(panel, talk.help === 'example' ? 'Hide example' : 'Example', 449, 358, 223, 66,
        () => toggleHelp('example'), false, 'plain');
    }
    if (!this.canInterrupt(talk) && (node?.speaker !== 'player' || talk.audioPending)) {
      text(panel, 'Listen…', 28, 433, 642, 91, 27, secondary, false, true);
    } else if (talk.shadow) {
      text(panel, 'Say the reply aloud and continue.', 27, 416, 642, 29, 18, secondary, false, true);
      voyageButton(panel, 'I said it aloud', 26, 451, 646, 78, () => this.shadowReply(talk), true);
    } else {
      const hold = this.options.settings.recordMode === 'hold';
      const width = talk.couldUseShadow ? 383 : 646;
      const mic = voyageButton(panel, hold ? 'Hold to speak' : 'Tap to speak', 26, 432, width, 95, undefined, true);
      this.mic = mic.getComponentInChildren(Label)!;
      if (hold) {
        mic.on(Node.EventType.TOUCH_START, () => { void this.capture(); });
        mic.on(Node.EventType.TOUCH_END, () => this.stop());
        mic.on(Node.EventType.TOUCH_CANCEL, () => this.stop());
      } else mic.on(Node.EventType.TOUCH_END, () => { if (this.recording) this.stop(); else void this.capture(); });
      if (talk.couldUseShadow) voyageButton(panel, 'Without mic', 424, 432, 248, 95, () => {
        this.interrupt();
        talk.shadow = true;
        talk.help = undefined;
        talk.message = '';
        this.renderHud();
      });
      this.micLabel();
    }
  }
}
