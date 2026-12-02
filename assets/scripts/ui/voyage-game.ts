import { Label, Node, UITransform, Vec3 } from 'cc';
import type { EventTouch } from 'cc';
import { canLight, canShift, nextStop, voyagePath, voyageReply } from '../domain/voyage';
import type { Exchange, Island, IslandState, Mechanism, Point, Station } from '../domain/voyage';
import { ease } from '../domain/mission/performance';
import type { Settings } from '../domain/progress';
import type { Voice } from '../voice/voice';
import { heardReply } from '../voice/voice';
import { card, frame, text } from './draw';
import { between, IslandArt } from './voyage-art';
import type { Hit } from './voyage-art';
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

interface Options {
  index: number;
  island: Island;
  state: IslandState;
  lit: boolean;
  reduced: boolean;
  settings: Settings;
  voice: Voice;
  save(state: IslandState, lit: boolean): void;
  speak(exchange: Exchange): void;
  silence(): void;
  effect(name: Cue): void;
  leave(): void;
  advance(): void;
  last: boolean;
}
interface Motion { from: Point; to: string; progress: number; seconds: number }
interface Shift { mechanism: Mechanism; old: number; next: number; progress: number }
interface Conversation { station: Station; turn: number; choices: boolean; message: string }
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
  private live = true;
  private notice = '';
  private talking?: Conversation;
  private recording?: Capture;
  private utterance = 0;
  private releaseEarly = false;
  private touch?: { id: number; x: number; y: number; hit?: Hit };

  constructor(private readonly root: Node, private readonly options: Options) {
    this.island = options.island;
    this.state = options.state;
    this.lit = options.lit;
    this.art = new IslandArt(root, options.island, 0, sceneHeight);
    const gestures = frame(this.art.root, 'Island controls', 0, 0, 750, sceneHeight);
    gestures.on(Node.EventType.TOUCH_START, (event: EventTouch) => this.touchStart(event));
    gestures.on(Node.EventType.TOUCH_END, (event: EventTouch) => this.touchEnd(event));
    gestures.on(Node.EventType.TOUCH_CANCEL, () => { this.touch = undefined; });
    const header = frame(root, 'Island heading', 0, 0, 750, 255);
    voyageButton(header, '‹ Isles', 35, 22, 152, 96, options.leave, false, 'plain');
    text(header, `I S L A N D   ${options.index + 1}`, 528, 30, 178, 78, 19, voyagePaper, true, true);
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
    this.save();
    if (this.live) this.renderHud();
  }

  dispose(): void {
    this.live = false;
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
      this.lit, this.talking?.station.at, this.reveal && { seal: this.reveal.seal, fraction: ease(this.reveal.elapsed / 0.74) });
    for (const anchor of this.hitAnchors.values()) anchor.active = false;
    for (const hit of this.art.hit) {
      const name = `${{ land: 'Land', control: 'Control', actor: 'Keeper' }[hit.kind]} · ${hit.id}`;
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
    if (this.touch || this.talking || this.motion || this.shift || this.lit) return;
    const id = event.getID();
    if (id === null) return;
    const [x, y] = this.touchPoint(event);
    this.touch = { id, x, y, hit: this.hitAt(x, y) };
  }

  private touchEnd(event: EventTouch): void {
    const touch = this.touch;
    if (touch?.id !== event.getID()) return;
    this.touch = undefined;
    if (!touch.hit || this.talking || this.motion || this.shift || this.lit) return;
    const [x, y] = this.touchPoint(event);
    const dx = x - touch.x, dy = touch.y - y;
    if (touch.hit.kind === 'control') {
      const direction = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      this.operate(touch.hit.id, Math.abs(direction) < 25 ? 1 : direction);
    } else if (Math.hypot(dx, dy) < 42) this.go(touch.hit.id);
  }

  private go(target: string): void {
    const path = voyagePath(this.island, this.state, target);
    if (!path) {
      const mechanism = this.island.mechanisms.find(({ id }) => id === target);
      this.notice = mechanism ? 'Call it to your landing with its brass control.'
        : target === 'light' && !this.island.stations.every(({ at }) => this.state.seals.includes(at))
          ? 'Meet the keeper before heading for the light.' : 'Find a landing connected to the path you’re on.';
      this.renderHud();
      return;
    }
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
    if (canLight(this.island, this.state)) {
      this.lit = true;
      this.save();
      this.options.effect('light');
    } else {
      const station = this.island.stations.find(({ at }) => at === this.state.at && !this.state.seals.includes(at));
      if (station) {
        this.talking = { station, turn: 0, choices: !this.options.voice.canRecognize, message: '' };
        this.options.speak(station.turns[0]);
      } else if (this.state.at === 'light') this.notice = 'The light is waiting for the harbor watch.';
    }
    this.renderHud();
  }

  private closeTalk(): void {
    this.interrupt();
    this.options.silence();
    this.talking = undefined;
    this.dirty = true;
    this.renderHud();
  }

  private answer(success: boolean, message = ''): void {
    const talk = this.talking;
    if (!talk) return;
    if (!success) {
      talk.message = message || 'Listen again and reply with the detail the keeper needs.';
      this.renderHud();
      return;
    }
    this.options.silence();
    if (talk.turn + 1 < talk.station.turns.length) {
      talk.turn++;
      talk.message = '';
      this.options.speak(talk.station.turns[talk.turn]);
      this.renderHud();
      return;
    }
    this.state.seals.push(talk.station.at);
    this.save();
    if (!this.options.reduced) this.reveal = { seal: talk.station.at, elapsed: 0 };
    this.notice = this.island.stations.every(({ at }) => this.state.seals.includes(at))
      ? 'The path to the light is open.' : 'The harbor watch is ready. Find the next keeper.';
    this.options.effect('seal');
    this.closeTalk();
  }

  private async capture(): Promise<void> {
    const talk = this.talking;
    if (!talk || this.recording || !this.options.voice.canRecognize) return;
    this.releaseEarly = false;
    this.options.silence();
    this.recording = 'starting';
    this.micLabel();
    const token = ++this.utterance;
    try {
      await this.options.voice.requestAccess();
      if (!this.live || token !== this.utterance) return;
      const work = this.options.voice.capture(12, () => {
        if (token !== this.utterance) return;
        this.recording = 'listening';
        this.micLabel();
      });
      if (this.releaseEarly) this.stop();
      const reply = await work;
      if (!this.live || token !== this.utterance) return;
      this.recording = undefined;
      this.answer(voyageReply(talk.station, talk.turn, reply),
        heardReply(reply.text) || 'No speech was recognized. Listen again or choose a reply.');
    } catch (failure) {
      if (!this.live || token !== this.utterance) return;
      this.recording = undefined;
      talk.message = failure instanceof Error ? failure.message : 'Microphone unavailable. You can choose a reply.';
      this.renderHud();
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
    if (this.recording) this.options.voice.cancel();
    this.recording = undefined;
  }

  private micLabel(): void {
    if (!this.mic) return;
    this.mic.string = this.recording === 'starting' ? 'Opening microphone…' : this.recording === 'checking'
      ? 'Checking reply…' : this.recording === 'listening'
        ? this.options.settings.recordMode === 'hold' ? 'Listening · Release to send' : 'Listening · Tap to send'
        : this.options.settings.recordMode === 'hold' ? 'Hold to reply' : 'Tap to speak';
  }

  private renderHud(): void {
    this.dirty = true;
    if (this.hud) { this.hud.removeFromParent(); this.hud.destroy(); }
    this.mic = undefined;
    this.hud = frame(this.root, 'Voyage overlay', 0, 0, 750, 1334);
    if (this.lit) {
      const panel = frame(this.hud, 'Island complete', 30, 1014, 690, 300);
      voyageRule(panel, 345, 3, 113);
      voyageTitle(panel, this.options.last ? 'The isles are lit' : 'Light restored', 22, 21, 646, 76, 61, gold, true);
      text(panel, this.island.finish, 23, 103, 644, 47, 26, secondary, false, true);
      voyageButton(panel, this.options.last ? 'Back to the isles' : 'Next island', 124, 173, 442, 104, this.options.advance, true);
      return;
    }
    if (this.talking) { this.dialogue(this.hud, this.talking); return; }
    const panel = frame(this.hud, 'Island directions', 31, 1122, 688, 190);
    voyageRule(panel, 344, 6, 102);
    const landing = this.island.terraces.find(({ id }) => id === this.state.at)?.name;
    const mechanism = this.island.mechanisms.find(({ id }) => id === this.state.at);
    const action = this.shift ? 'The landing is moving…' : this.motion ? 'On the way…' : landing ?? (mechanism?.kind === 'lift' ? 'On the lift' : mechanism?.kind === 'bridge' ? 'On the turnbridge' : 'On the ferry');
    voyageTitle(panel, action, 24, 23, 640, 58, 43, voyagePaper, true);
    const first = this.options.index === 0;
    const note = this.notice || (this.motion || this.shift ? ''
      : mechanism ? 'Tap the brass control to move. Tap the stone to step off.'
      : first && this.state.at === 'start' ? 'Tap Lily’s house across the walkway.'
      : first && this.state.at === 'keeper' ? 'Tap the deck to board the ferry.'
      : 'Tap a terrace to walk. Tap or drag a brass control to shift the path.');
    if (note) text(panel, note, 31, 95, 626, 67, 23, secondary, false, true);
  }

  private dialogue(root: Node, talk: Conversation): void {
    const panel = card(root, 26, 920, 698, 391, surface, 36, '#EDC9B66D');
    const turn = talk.station.turns[talk.turn];
    voyageTitle(panel, talk.station.speaker, 31, 18, 283, 59, 45, gold);
    voyageButton(panel, 'Replay', 348, 7, 144, 86, () => { if (!this.recording) this.options.speak(turn); }, false, 'plain');
    voyageButton(panel, 'Close', 510, 7, 160, 86, () => this.closeTalk(), false, 'plain');
    voyageRule(panel, 349, 93, 630, '#F2CBA754');
    text(panel, turn.line, 31, 113, 634, 84, 30, voyagePaper);
    const detail = talk.message || talk.station.clue;
    if (detail) text(panel, detail, 25, 198, 646, 49, 22, secondary);
    if (talk.choices) {
      const choices = talk.turn % 2 ? [turn.other, turn.example] : [turn.example, turn.other];
      for (const [i, reply] of choices.entries()) {
        voyageButton(panel, reply, 24 + i * 329, 259, 316, 111, () => this.answer(reply === turn.example));
      }
    } else {
      const hold = this.options.settings.recordMode === 'hold';
      const mic = voyageButton(panel, hold ? 'Hold to reply' : 'Tap to speak', 24, 259, 394, 111, undefined, true);
      this.mic = mic.getComponentInChildren(Label)!;
      if (hold) {
        mic.on(Node.EventType.TOUCH_START, () => { void this.capture(); });
        mic.on(Node.EventType.TOUCH_END, () => this.stop());
        mic.on(Node.EventType.TOUCH_CANCEL, () => this.stop());
      } else mic.on(Node.EventType.TOUCH_END, () => { if (this.recording) this.stop(); else void this.capture(); });
      voyageButton(panel, 'Choose reply', 434, 259, 236, 111, () => {
        this.interrupt();
        talk.choices = true;
        talk.message = '';
        this.renderHud();
      });
      this.micLabel();
    }
  }
}
