import { Node, UITransform, Vec3 } from 'cc';
import type { Camera, EventTouch, Label } from 'cc';
import { alternateCup, COFFEE, describe, exactOrder } from '../../domain/mission/coffee';
import type { CoffeeId, Hotspot, Target, Tile } from '../../domain/mission/maps';
import { distance, isImmersiveMission, MAPS } from '../../domain/mission/maps';
import { PLANS } from '../../domain/mission/meeting';
import { NAVIGATION, navigationRoute } from '../../domain/mission/navigation';
import { SHOPPING, shoppingTotal } from '../../domain/mission/shopping';
import type { MissionSession, MissionStore } from '../../domain/mission/session';
import { missionReading, takeMissionObject } from '../../domain/mission/object-readings';
import { missionObjects, roadworksNotice } from '../../domain/mission/world-props';
import type { ObjectId, WorldProp } from '../../domain/mission/world-props';
import type { Settings } from '../../domain/progress';
import type { Stars } from '../../domain/session';
import { MISSION_BRIEFS } from '../../domain/scenario';
import type { Voice } from '../../voice/voice';
import { heardReply } from '../../voice/voice';
import { button, card, frame, text } from '../draw';
import { CELL, MissionMap } from './map-view';
import { FirstPersonStage } from '../first-person/stage';
import { tileProgress } from '../../domain/mission/performance';
import type { Interaction, SpeechFrame } from '../../domain/mission/performance';
import { refreshMissionStage } from '../first-person/mission';
import { mixColor, venueDesign } from '../venue-design';
import { stageButton, stageColors } from '../venue-ui';
import type { StageColors } from '../venue-ui';
import { voyageRule, voyageTitle } from '../voyage-presentation';
import { scenarioCopy } from '../scenario-panel';

const dark = '#182D34';
const clueIds = {
  cafe: ['specials', 'receipt', 'other-cup'], airport: ['specials', 'receipt', 'departures'],
  street: ['roadworks', 'directory', 'library-hours'], mall: ['directory', 'elevator-sign', 'cinema-times'],
  meeting: ['staffing', 'client', 'calendar'], store: ['budget', 'price-card', 'receipt'], market: ['budget', 'stock', 'receipt'],
};
type Recording = 'starting' | 'listening' | 'transcribing';
interface Options {
  voice: Voice;
  camera?: Camera;
  settings: Settings;
  store: MissionStore;
  leave(): void;
  replay(): void;
  finished(stars: Stars): void;
  speak(line: string, target: Target, replay: boolean): string | undefined;
  silence(): void;
  talking(): boolean;
  performance(): SpeechFrame | undefined;
  effect(name: 'tap' | 'retry'): void;
  reducedMotion: boolean;
}

export class MissionGame {
  readonly root: Node;
  private readonly world?: MissionMap;
  private readonly firstPerson?: FirstPersonStage<Target | ObjectId>;
  private readonly session: MissionSession;
  private readonly options: Options;
  private hud?: Node;
  private mic?: Label;
  private countdown?: ReturnType<typeof setTimeout>;
  private route: Tile[] = [];
  private destination?: Hotspot | WorldProp;
  private readonly clues: WorldProp[];
  private reading?: { prop: WorldProp; discovered: boolean };
  private showingClues = false;
  private showingScenario = false;
  private travel = 0;
  private firstStep = true;
  private clock = 0;
  private note = '';
  private recording?: Recording;
  private live = true;
  private captureGeneration = 0;
  private completed = false;
  private showingNotes = false;
  private rejected = false;
  private listenUntil = 0;
  private spokenLine?: string;
  private voiceError = false;
  private heard = '';
  private exampleOpen = false;
  private readonly cafe: boolean;
  private readonly immersive: boolean;
  private readonly colors: StageColors;

  constructor(root: Node, session: MissionSession, options: Options) {
    this.root = root;
    this.session = session;
    this.options = options;
    this.cafe = session.id === 'cafe';
    this.immersive = Boolean(options.camera && isImmersiveMission(session.id));
    const props = missionObjects(session.id);
    const works = session.map.spots.find(({ id }) => id === 'roadworks');
    const possible = works ? [roadworksNotice(works), ...props] : props;
    this.clues = possible.filter((prop) => clueIds[session.id].includes(prop.id.slice(7)) && session.path(prop, true));
    this.colors = stageColors(venueDesign(session.id));
    const colors = this.colors;

    stageButton(root, '‹ Island', 36, 37, 134, 66, colors, options.leave);
    const task = { meeting: 'B2 · Meeting', coffee: 'A1 · Coffee order', navigation: 'A1 · Directions', shopping: 'A1 · Shopping' };
    text(root, task[session.world.kind], 188, 46, 202, 47, 22, colors.muted, true);
    stageButton(root, 'Task', 400, 37, 141, 66, colors, () => {
      if (this.recording || this.completed) return;
      this.showingClues = false;
      this.reading = undefined;
      this.showingScenario = !this.showingScenario;
      this.render();
    });
    stageButton(root, 'Clues', 555, 37, 155, 66, colors, () => {
      if (this.recording || this.completed) return;
      this.showingScenario = false;
      this.reading = undefined;
      this.showingClues = !this.showingClues;
      this.render();
    });
    voyageTitle(root, session.map.title, 39, 95, 673, 69, 59, colors.paper);
    if (this.cafe) {
      const goal = card(root, 39, 163, 672, 36, colors.glass, 15, colors.edge);
      text(goal, session.goal, 13, 0, 645, 36, 23, colors.accent);
    } else text(root, session.goal, 39, 162, 668, 37, 24, colors.accent);
    if (options.camera) {
      this.firstPerson = new FirstPersonStage<Target | ObjectId>(root, {
        uiCamera: options.camera, grid: session.map, sceneryGrid: MAPS[session.id], start: session.position,
        face: session.map.face, top: this.immersive ? 199 : 215, height: this.immersive ? 1030 : 728,
        decisionBoard: session.id === 'meeting',
        theme: session.id === 'store' ? 'shop' : session.id,
        spots: [...session.map.spots.map((spot) => ({
          ...spot, counterOffset: spot.id === 'counter' ? 0.81 : undefined, door: spot.id === 'destination',
          prop: spot.id === 'roadworks' ? roadworksNotice(spot) : undefined,
        })), ...props.map((prop) => ({ ...prop, label: prop.title, prop }))],
        reduced: options.reducedMotion, sensitivity: options.settings.lookSensitivity ?? 'normal',
        sound: options.settings.sound, guideList: true,
        canWalk: () => this.live && !this.completed && !this.recording && !this.showingScenario,
        canInteract: (spot) => this.session.target !== spot.id || Boolean(this.actionLabel()),
        action: (spot) => this.session.target === spot.id ? this.actionMotion(this.session.target) : undefined,
        exploration: {
          scope: `mission-${session.id}`,
          read: (prop) => {
            const reading = missionReading(this.session, prop, true);
            this.save();
            this.render();
            return reading;
          },
          take: (id) => {
            if (!takeMissionObject(this.session, id)) return false;
            this.session.clearInteraction();
            this.spokenLine = undefined;
            this.note = this.session.reply.note;
            this.save();
            this.render();
            return true;
          },
        },
        moved: (tile) => this.moveFirstPerson(tile),
        guiding: () => this.clearConversation(),
        interact: (spot) => {
          if (spot.prop) return false;
          if (this.session.target === spot.id) return this.commit(this.session.target);
          this.destination = { ...spot, id: spot.id as Target };
          return this.arrive();
        },
      });
    } else {
      this.world = new MissionMap(root, session, (spot) => this.go(spot, spot), options.reducedMotion);
      this.world.root.on(Node.EventType.TOUCH_END, this.walkTap, this);
      this.world.addClues(this.clues.filter(({ id }) => id !== 'object:roadworks'), (prop) => this.go(prop, prop));
    }
    this.note = session.reply.note || (this.firstPerson ? 'Tap nearby objects to explore, or follow the Guide.'
      : this.cafe ? 'Tap the counter to talk to Lily.' : 'Tap the ground to walk. Tap people or objects to interact.');
    this.render();
  }

  update(dt: number): void {
    if (!this.live) return;
    const elapsed = Math.min(dt, 0.06);
    this.clock += elapsed;
    this.firstPerson?.update(dt, { target: this.session.target, voice: this.options.performance(),
      busy: Boolean(this.recording) || this.options.talking() });
    this.world?.speakAt(this.session.target, this.options.talking(), this.recording === 'listening');
    const motion = !this.options.reducedMotion;
    if (this.completed) {
      if (this.cafe) this.world?.drawPlayer(this.session.position, this.clock, false, 0, elapsed);
      return;
    }
    if (this.mic && !this.recording) {
      const label = this.readyMicLabel();
      if (label !== this.mic.string) this.mic.string = label;
    }
    if (this.mic && this.recording === 'listening') {
      const seconds = Math.max(0, Math.ceil(this.listenUntil - this.clock));
      const hold = this.options.settings.recordMode === 'hold';
      const label = `Listening · ${seconds}s · ${hold ? 'Release to send' : 'Tap to send'}`;
      if (label !== this.mic.string) this.mic.string = label;
    }
    const session = this.session;
    if (session.tick(elapsed * 1000)) {
      this.note = 'The pickup light is on. Go claim your drink.';
      if (session.target === 'pickup' && !this.recording) this.speak();
      if (this.cafe && !this.recording && !this.firstPerson) this.options.effect('tap');
      this.save();
      if (this.recording) {
        this.world?.refresh(session);
        if (this.firstPerson) refreshMissionStage(this.firstPerson, session, this.rejected);
      }
      else this.render();
    }

    if (!this.world || this.showingScenario) return;
    const next = this.route[0];
    const from = session.position;
    if (!next) {
      this.world.drawPlayer(from, this.clock, false, 0, elapsed);
      return;
    }
    this.travel += elapsed / 0.142;
    const time = Math.min(this.travel, 1);
    const dx = next.x - from.x;
    const progress = tileProgress(time, this.firstStep, this.route.length === 1);
    this.world.drawPlayer({ x: from.x + dx * progress, y: from.y + (next.y - from.y) * progress }, this.clock, motion, dx, elapsed);
    if (time < 1) return;
    session.move(next);
    this.route.shift();
    this.firstStep = false;
    this.travel = 0;
    if (!this.route.length) this.arrive();
  }

  suspend(): void {
    this.cancelSpeech(false);
    this.options.silence();
    this.spokenLine = undefined;
    this.voiceError = false;
    this.heard = '';
    this.route = [];
    this.destination = undefined;
    this.travel = 0;
    this.world?.cursor();
    this.firstPerson?.suspend();
    this.save();
    if (this.live) this.render();
  }

  resumeAudio(): void {
    if (!this.live || this.completed || !this.session.target) return;
    this.speak();
    this.render();
  }

  dispose(): void {
    this.live = false;
    this.firstPerson?.dispose();
    this.cancelSpeech(false);
    this.options.silence();
    this.save();
  }

  private walkTap(event: EventTouch): void {
    if (this.reading || this.showingClues) return;
    const point = event.getUILocation();
    const box = this.world!.root.getComponent(UITransform)!;
    const local = box.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
    this.go({ x: Math.floor((local.x + box.width / 2) / CELL), y: Math.floor((box.height / 2 - local.y) / CELL) });
  }

  private go(tile: Tile, spot?: Hotspot | WorldProp): void {
    if (!this.live || this.completed || this.recording || this.showingScenario) return;
    if (spot && this.session.target === spot.id && !this.route.length &&
      this.session.world.kind === 'coffee' && spot.id === 'pickup' &&
      this.session.world.ticket?.phase === 'claimed') {
      this.commit('pickup');
      return;
    }
    const stride = this.cafe && this.travel > 0 ? this.route[0] : undefined;
    const path = this.session.path(tile, Boolean(spot), stride);
    if (!path) {
      this.note = 'Find a route around the furniture or walls.';
      this.render();
      return;
    }
    this.options.silence();
    this.spokenLine = undefined;
    this.voiceError = false;
    this.heard = '';
    this.exampleOpen = false;
    this.showingNotes = false;
    this.reading = undefined;
    this.showingClues = false;
    this.rejected = false;
    this.session.clearInteraction();
    this.route = stride ? [stride, ...path] : path;
    if (!stride) {
      this.travel = 0;
      this.firstStep = true;
    }
    this.destination = spot;
    this.world?.cursor(this.route[this.route.length - 1], this.route);
    if (!this.route.length) this.arrive();
    else {
      this.note = spot ? `Walking to ${'fixture' in spot ? spot.title : spot.label}…` : 'Walk up to an object or person to interact.';
      this.render();
    }
  }

  private moveFirstPerson(tile: Tile): void {
    this.session.move(tile);
    this.clearConversation();
  }

  private clearConversation(): void {
    if (!this.session.target) return;
    this.session.clearInteraction();
    this.options.silence();
    this.spokenLine = undefined;
    this.heard = '';
    this.voiceError = this.exampleOpen = this.showingNotes = false;
    this.note = 'Choose a place to interact.';
    this.render();
  }

  private arrive(): boolean {
    const spot = this.destination;
    this.destination = undefined;
    this.world?.cursor();
    if (spot && 'fixture' in spot) {
      if (distance(this.session.position, spot) !== 1) return false;
      this.reading = { prop: spot, discovered: true };
      this.render();
      return true;
    }
    const accepted = Boolean(spot && this.session.interact(spot.id));
    if (accepted) {
      this.note = this.session.reply.note;
      this.speak();
    }
    this.save();
    this.render();
    return accepted;
  }

  private requestCommit(target: Target): void {
    if (this.firstPerson) this.firstPerson.perform(target, this.actionMotion(target), () =>
      this.session.target === target && Boolean(this.actionLabel()) && this.commit(target), true);
    else this.commit(target);
  }

  private actionMotion(target: Target): Interaction {
    if (target === 'pickup' || target === 'bag') return 'pickup';
    if (target === 'friend') return 'handoff';
    if (target === 'destination') return 'door';
    return 'inspect';
  }

  private commit(target: Hotspot['id']): boolean {
    if (this.recording || !this.session.interact(target, true)) return false;
    this.note = this.session.reply.note;
    this.speak();
    if (this.cafe) {
      this.rejected = target === 'friend' && !this.session.stars;
      if (this.rejected) this.world?.rejectDelivery();
      if (!this.session.stars && !this.firstPerson) this.options.effect(this.rejected ? 'retry' : 'tap');
    }
    this.save();
    this.render();
    return true;
  }

  private save(): void {
    const stars = this.session.stars;
    if (stars && !this.completed) {
      this.completed = true;
      this.options.store.write(this.session);
      this.options.finished(stars);
    } else if (!stars) this.options.store.write(this.session);
  }

  private afterSpeech(token: number, speech: string): void {
    const previousExample = this.session.guidance()[0]?.speech;
    if (!this.session.respond(token, speech)) return;
    if (previousExample !== this.session.guidance()[0]?.speech) this.exampleOpen = false;
    this.heard = heardReply(speech);
    this.note = this.session.reply.note;
    if (this.session.world.kind === 'coffee' && this.session.world.ticket?.phase !== 'carried') this.rejected = false;
    this.speak(this.session.reply.replay === true);
    this.save();
    this.render();
  }

  private speak(replay = true): void {
    this.voiceError = false;
    this.spokenLine = this.session.target ? this.options.speak(this.session.reply.line, this.session.target, replay) : undefined;
  }

  voiceUnavailable(): void {
    if (!this.live) return;
    this.voiceError = true;
    this.render();
  }

  private async capture(): Promise<void> {
    if (this.recording || this.options.talking() || !this.session.acceptsSpeech()) return;
    this.options.silence();
    const token = this.session.ticket();
    if (token === undefined) return;
    const generation = ++this.captureGeneration;
    const current = () => generation === this.captureGeneration && this.live;
    this.heard = '';
    this.recording = 'starting';
    if (this.mic) this.mic.string = 'Opening the microphone…';
    const limit = this.session.id === 'meeting' ? 15 : 5;
    try {
      const sample = await this.options.voice.capture(limit, () => {
        if (!current()) return;
        this.recording = 'listening';
        this.listenUntil = this.clock + limit;
        if (this.mic) this.mic.string = 'Listening…';
        this.countdown = setTimeout(() => this.stopCapture(), limit * 1000);
      });
      if (!current()) return;
      clearTimeout(this.countdown);
      this.recording = undefined;
      if (sample.duration >= 0.2 && sample.text.trim()) this.afterSpeech(token, sample.text);
      else {
        this.note = sample.text.trim() ? 'Hold the microphone a little longer and try again.'
          : 'No speech was recognized. Wait for Listening, then try again.';
        this.render();
      }
    } catch (error) {
      if (!current()) return;
      clearTimeout(this.countdown);
      this.recording = undefined;
      this.note = error instanceof Error ? error.message : 'Microphone unavailable.';
      this.render();
    }
  }

  private stopCapture(): void {
    if (this.recording !== 'listening' && this.recording !== 'starting') return;
    this.recording = 'transcribing';
    this.options.voice.stop();
    if (this.mic) this.mic.string = 'Recognizing speech…';
  }

  private cancelSpeech(showMessage: boolean): void {
    clearTimeout(this.countdown);
    this.captureGeneration++;
    if (!this.recording) return;
    this.recording = undefined;
    this.options.voice.cancel();
    if (showMessage) {
      this.note = 'Recording canceled.';
      this.render();
    }
  }

  private render(): void {
    this.world?.refresh(this.session);
    if (this.firstPerson) refreshMissionStage(this.firstPerson, this.session, this.rejected);
    if (this.hud?.isValid) {
      this.hud.removeFromParent();
      this.hud.destroy();
    }
    this.mic = undefined;
    if (this.showingScenario) {
      const panel = this.hud = card(this.root, 40, 756, 670, 544, this.colors.glass, 26, this.colors.edge);
      voyageTitle(panel, this.session.map.title, 26, 12, 620, 76, 45, this.colors.paper);
      const after = scenarioCopy(panel, MISSION_BRIEFS[this.session.id], 29, 98, 612, this.colors.paper, this.colors.accent);
      stageButton(panel, 'Back to mission', 27, after, 616, 98, this.colors, () => {
        this.showingScenario = false;
        this.render();
      }, true);
      return;
    }
    if (this.reading || this.showingClues) { this.renderClues(); return; }
    const guidance = this.route.length ? undefined : this.session.guidance()[0];
    const action = this.actionLabel();
    const example = !action && this.exampleOpen ? guidance : undefined;
    const stars = this.session.stars;
    const state = this.session.world;
    const colors = this.colors;
    const compact = this.immersive && !stars && !action && !this.session.acceptsSpeech() &&
      (!this.session.target || this.session.target === 'roadworks' || this.session.target === 'board');
    if (this.immersive) this.firstPerson?.setControlInset(compact ? 0 : 286);
    if (compact) {
      const objective = this.hud = card(this.root, 39, 1241, 672, 64, colors.glass, 24, colors.edge);
      objective.name = 'Exploration objective';
      const activeNote = this.note === 'The pickup light is on. Go claim your drink.' || this.note.startsWith('Route saved.');
      const goal = state.kind === 'coffee' && state.otherCup ? `${this.sceneStatus()} · Return to the counter`
        : activeNote ? this.note : this.direction();
      text(objective, goal, 20, 4, 632, 56, 24, colors.paper);
      return;
    }
    const hud = this.hud = card(this.root, 39, 953, 672, example ? 378 : 329, mixColor('#FFF4EB', colors.accent, 0.26), 28, colors.edge);
    hud.name = 'Mission conversation';
    voyageRule(hud, 336, 49, 622, '#8D727878');
    if (stars) {
      voyageTitle(hud, 'Mission complete  ' + '★'.repeat(stars), 25, 17, 618, 59, 52, colors.ink);
      text(hud, this.resultLabel(), 25, 88, 618, 51, 28, dark, true);
      text(hud, this.session.mode === 'practice' ? 'Practice result saved.' : 'Mission result saved.', 25, 154, 618, 45, 22, dark);
      stageButton(hud, 'Play again', 25, 226, 295, 70, colors, this.options.replay, true);
      stageButton(hud, 'Back to island', 348, 226, 295, 70, colors, this.options.leave);
      return;
    }

    text(hud, this.sceneStatus(), 25, 11, state.kind === 'meeting' ? 464 : 622, 40, 24, '#294B50', true);
    if (state.kind === 'meeting') {
      button(hud, this.showingNotes ? 'Hide notes' : 'Notes', 508, 9, 138, 40, () => {
        if (this.recording) return;
        this.showingNotes = !this.showingNotes;
        this.render();
      });
      if (this.showingNotes) {
        const notes = [
          state.staffing ? 'Friday: 12 tickets available · full launch 30 · pilot 8' : 'Ask Support about staffing and ticket estimates.',
          state.customer ? 'Customers need an update on Friday, whichever day we launch.' : 'Ask Communications what customers were promised.',
          state.calendar ? 'Tuesday has extra staff and can handle 36 tickets.' : 'Ask the project lead about Tuesday.',
        ];
        for (const [index, note] of notes.entries()) {
          const row = card(hud, 24, 65 + index * 75, 624, 63, '#FCF3DC', 10);
          text(row, note, 12, 3, 599, 57, 23, dark);
        }
        return;
      }
    }
    const reply = this.route.length ? '' : this.session.reply.line;
    text(hud, reply || this.note, 25, 52, 622, this.heard ? 61 : 78, 26, dark, true);
    const note = this.options.store.storageFailed ? 'Could not save progress to this device.'
      : this.voiceError ? 'Voice clip unavailable. Try Replay.' : reply ? this.note : '';
    text(hud, note, 25, this.heard ? 111 : 130, 622, 39, 20, this.rejected ? '#9B3D26' : '#4F5749', this.rejected);
    if (this.heard) text(hud, this.heard, 25, 148, 622, 25, 17, '#3E624F');

    const target = this.session.target;
    if (action && target) {
      if (this.cafe) {
        const control = card(hud, 24, 176, 624, 69, colors.glass, 28, colors.edge);
        text(control, action, 9, 2, 606, 65, 26, colors.paper, true, true);
        control.on(Node.EventType.TOUCH_START, () => control.setScale(0.986, 0.966, 1));
        control.on(Node.EventType.TOUCH_CANCEL, () => control.setScale(1, 1, 1));
        control.on(Node.EventType.TOUCH_END, () => { control.setScale(1, 1, 1); this.requestCommit(target); });
      } else stageButton(hud, action, 24, 170, 624, 55, colors, () => this.requestCommit(target), true);
    }
    if (this.session.acceptsSpeech()) {
      const mic = card(hud, 24, action ? 234 : 193, 623, 73, colors.accent, 34, colors.edge);
      const hold = this.options.settings.recordMode === 'hold';
      this.mic = text(mic, this.readyMicLabel(), 10, 1, 603, 71, 28, dark, true, true);
      if (hold) {
        mic.on(Node.EventType.TOUCH_START, () => void this.capture());
        mic.on(Node.EventType.TOUCH_END, () => this.stopCapture());
        mic.on(Node.EventType.TOUCH_CANCEL, () => this.cancelSpeech(true));
      } else {
        mic.on(Node.EventType.TOUCH_END, () => this.recording ? this.stopCapture() : void this.capture());
      }
      if (guidance && !action) {
        const toggle = button(hud, this.exampleOpen ? 'Hide example' : 'Example', 478, 274, 169, 39, () => {
          if (this.recording) return;
          this.exampleOpen = !this.exampleOpen;
          if (this.exampleOpen) {
            this.session.useHint();
            this.save();
          }
          this.render();
        });
        toggle.name = 'Toggle example';
        text(hud, guidance.label, 181, 277, 290, 32, 18, '#416653', true);
        if (example) {
          const strip = card(hud, 24, 318, 624, 53, '#EDE0C1', 9);
          text(strip, `“${example.speech}”`, 10, 3, 604, 47, 22, '#1D4039', true).node.name = 'Spoken example';
        }
      }
      if (this.spokenLine && !action) button(hud, 'Replay', 24, 274, 145, 39, () => {
        if (this.recording) return;
        this.speak();
        this.render();
      });
      return;
    }
    if (!action) {
      text(hud, this.direction(), 25, 177, 620, 62, 22, '#627168');
      if (this.cafe && state.kind === 'coffee') {
        const next = state.edits || !state.ticket ? 0 : state.ticket.phase === 'carried' ? 2 : 1;
        for (const [index, label] of ['Order', 'Pick up', 'Deliver'].entries()) {
          const active = next === index;
          const step = card(hud, 24 + 211 * index, 255, 201, 44, active ? '#315545' : '#E9DFC6', 10);
          text(step, `${index < next ? '✓' : index + 1}   ${label}`, 5, 0, 191, 43, 21, active ? '#FFF2CD' : '#53664E', true, true);
        }
      }
    }
  }

  private renderClues(): void {
    const panel = this.hud = card(this.root, 40, 862, 670, 443, this.colors.glass, 23, this.colors.edge);
    panel.name = 'Mission clues';
    const close = () => {
      this.reading = undefined;
      this.showingClues = false;
      this.render();
    };
    stageButton(panel, 'Close', 500, 12, 143, 84, this.colors, close);
    if (this.reading) {
      const { prop, discovered } = this.reading;
      const result = missionReading(this.session, prop, discovered);
      if (discovered) {
        this.reading.discovered = false;
        this.save();
      }
      voyageTitle(panel, result.title, 24, 23, 450, 64, 43, this.colors.paper);
      text(panel, result.lines.join('\n'), 27, 111, 616, 148, 29, this.colors.paper);
      if (result.phrase) text(panel, `“${result.phrase}”`, 27, 263, 616, 78, 27, this.colors.accent);
      if (result.action) stageButton(panel, result.action, 27, 342, 616, 93, this.colors, () => {
        if (!takeMissionObject(this.session, prop.id)) return;
        this.note = this.session.reply.note;
        this.save();
        close();
      }, true);
      return;
    }
    voyageTitle(panel, 'Clues', 24, 23, 450, 64, 47, this.colors.paper);
    if (!this.clues.length) text(panel, 'Walk to a person or an object on the map.', 26, 111, 612, 72, 26, this.colors.paper);
    this.clues.forEach((prop, index) => stageButton(panel, prop.title, 26, 110 + index * 105, 618, 98, this.colors, () => {
      close();
      if (this.firstPerson) this.firstPerson.approach(prop.id);
      else this.go(prop, prop);
    }));
  }

  private readyMicLabel(): string {
    if (this.options.talking()) return 'Listen…';
    return this.options.settings.recordMode === 'hold' ? 'Hold to speak' : 'Tap to speak';
  }

  private resultLabel(): string {
    const state = this.session.world;
    switch (state.kind) {
      case 'coffee': return `Delivered ${describe(state.ticket!.order)}`;
      case 'meeting': return PLANS[state.plan].label + ' · Approved';
      case 'navigation': return `Reached ${NAVIGATION[state.id].destination}`;
      case 'shopping': return `Collected ${SHOPPING[state.id].item} · Paid $${shoppingTotal(state)}`;
    }
  }

  private sceneStatus(): string {
    const state = this.session.world;
    switch (state.kind) {
      case 'coffee': {
        if (state.edits) return `Revised order  ${describe(state.draft)}`;
        if (!state.ticket) return this.cafe && !state.draft.drink ? 'Order at the counter' : `Order draft  ${describe(state.draft)}`;
        const { number, order, phase } = state.ticket;
        if (state.otherCup) return `Cup in hand · ${describe(alternateCup(order))}`;
        const labels = { brewing: 'Brewing', ready: 'Ready', claimed: 'On tray', carried: 'In hand', delivered: 'Delivered' };
        return `#${number}  ${describe(order)} · ${labels[phase]}`;
      }
      case 'meeting': return `${PLANS[state.plan].label}   ${state.supports ? '✓ Support' : '○ Support'}  ${state.announces ? '✓ Update' : '○ Update'}`;
      case 'navigation': {
        const { landmark, direction } = navigationRoute(state);
        if (state.stage === 'landmark') return `Route saved · ${direction} · Find ${landmark}`;
        if (state.stage === 'destination') return `Checked ${landmark} · Head to the entrance`;
        return state.stage === 'ask' ? 'Route · Ask for directions' : state.stage === 'turn' ? 'Route · Confirm the turn' : 'Route · Ask them to repeat if needed';
      }
      case 'shopping': {
        const budget = SHOPPING[state.id].budget;
        if (state.stage === 'bag') return `Paid $${shoppingTotal(state)} · Ready for pickup`;
        if (state.stage === 'ask') return `Budget $${budget} · Ask for a price`;
        if (state.stage === 'quote' && state.id === 'market') return `Price $${shoppingTotal(state)} / bag · Budget $${budget}`;
        return `Total $${shoppingTotal(state)} · Budget $${budget}${state.stage === 'pay' ? ' · Payment due' : ''}`;
      }
    }
  }

  private actionLabel(): string | undefined {
    const { world, target } = this.session;
    if (world.kind === 'coffee') {
      if (target === 'pickup' && world.ticket?.phase === 'claimed') return 'Take cup';
      if (target === 'friend' && world.ticket?.phase === 'carried') return 'Hand over cup';
    }
    if (world.kind === 'navigation') {
      if (target === navigationRoute(world).target && world.stage === 'landmark') return 'Check landmark';
      if (target === 'destination' && world.stage === 'destination') return `Go through door`;
    }
    if (world.kind === 'shopping') {
      if (target === 'vendor' && world.stage === 'pay') return `Pay $${shoppingTotal(world)}`;
      if (target === 'bag' && world.stage === 'bag') return 'Collect order';
    }
    return undefined;
  }

  private direction(): string {
    const world = this.session.world;
    if (world.kind === 'meeting') {
      if (!world.staffing) return 'Find out how many tickets Friday Support can handle.';
      if (world.plan === 'full-friday') return 'Go to the whiteboard and suggest a plan.';
      if (!world.supports) return 'Explain how staffing will cover your proposal.';
      if (!world.announces) return 'Tell Comms how you will update clients on Friday.';
      return 'Agree a review date and ask Jordan to sign.';
    }
    if (world.kind === 'navigation') {
      const map = NAVIGATION[world.id];
      if (world.works?.seen === false) return 'Read the roadworks notice at the crossing.';
      if (world.stage === 'landmark') return `Follow the signs to ${navigationRoute(world).landmark} first.`;
      if (world.stage === 'destination') return `Walk to ${map.destination}.`;
      return world.works ? 'Ask Maya how to get around the roadworks.' : 'Walk over and ask for directions.';
    }
    if (world.kind === 'shopping') {
      if (world.stage === 'bag') return 'The pickup sign is lit. Go collect your order.';
      return 'Check the price tags, then ask at the counter.';
    }
    return this.coffeeDirection(this.session.id as CoffeeId);
  }

  private coffeeDirection(id: CoffeeId): string {
    const world = this.session.world;
    if (world.kind !== 'coffee') return '';
    const ticket = world.ticket;
    if (world.edits) return 'Confirm the correction at the counter to replace your order.';
    if (ticket?.phase === 'carried') {
      const { goal, friend } = COFFEE[id];
      return !world.otherCup && exactOrder(ticket.order, goal)
        ? `Walk over to ${friend} and hand over the cup.`
        : 'That cup does not match the order. Tell the barista what to change.';
    }
    if (ticket?.phase === 'ready' || ticket?.phase === 'claimed') return 'Go to pickup. Say your order number, then take the cup.';
    if (ticket?.phase === 'brewing') return 'Head to pickup while your drink brews.';
    return 'Check the menu or head to the counter.';
  }

}
