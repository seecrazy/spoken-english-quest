import { coffeeAction, coffeeCues, coffeeSpeech, coffeeStars, COFFEE, describe, startCoffee, validOrder } from './coffee';
import type { CoffeeState, Cue, Reply } from './coffee';
import { meetingAction, meetingCues, meetingSpeech, meetingStars, PLANS, startMeeting } from './meeting';
import type { MeetingState } from './meeting';
import { NAVIGATION, navigationAction, navigationCues, navigationSpeech, navigationSpeechOpen, navigationStars, startNavigation, validNavigation } from './navigation';
import type { NavigationState } from './navigation';
import { SHOPPING, shoppingAction, shoppingCues, shoppingSpeech, shoppingSpeechOpen, shoppingStars, startShopping, validShopping } from './shopping';
import type { ShoppingState } from './shopping';
import { distance, MAPS, route, STREET_WITH_WORKS, walkable } from './maps';
import type { CoffeeId, MissionId, Target, Tile } from './maps';
import type { Stars } from '../session';

export type MissionMode = 'practice' | 'official';
type World = CoffeeState | MeetingState | NavigationState | ShoppingState;
export interface MissionSave {
  version: 1;
  id: MissionId;
  mode: MissionMode;
  position: Tile;
  world: World;
  brewMs: number;
}

export class MissionSession {
  position: Tile;
  world: World;
  brewMs: number;
  target?: Target;
  reply: Reply = { line: '', note: '' };
  private interaction = 0;
  private spoken = 0;

  readonly id: MissionId;
  readonly mode: MissionMode;

  constructor(id: MissionId, mode: MissionMode, saved?: MissionSave) {
    this.id = id;
    this.mode = mode;
    const restore = saved && validSave(saved, id, mode);
    this.world = restore ? copy(saved.world) : startWorld(id);
    this.position = restore ? { ...saved.position } : { ...MAPS[id].start };
    this.brewMs = this.world.kind === 'coffee' && this.world.ticket?.phase === 'brewing'
      ? Math.min(Math.max(1, restore ? saved.brewMs : 1450), 1450) : 0;
  }

  get map() { return this.world.kind === 'navigation' && this.world.works ? STREET_WITH_WORKS : MAPS[this.id]; }
  get goal(): string {
    switch (this.world.kind) {
      case 'meeting': return 'Get the team to approve a workable launch plan.';
      case 'navigation': return NAVIGATION[this.world.id].goal;
      case 'shopping': return SHOPPING[this.world.id].goal;
      case 'coffee': {
        const { friend, goal } = COFFEE[this.id as CoffeeId];
        return `Bring ${friend} a ${describe(goal)}`;
      }
    }
  }

  get stars(): Stars | undefined {
    switch (this.world.kind) {
      case 'coffee': return coffeeStars(this.world);
      case 'meeting': return meetingStars(this.world);
      case 'navigation': return navigationStars(this.world);
      case 'shopping': return shoppingStars(this.world);
    }
  }

  snapshot(): MissionSave {
    return { version: 1, id: this.id, mode: this.mode, position: { ...this.position }, world: copy(this.world), brewMs: this.brewMs };
  }

  clearInteraction(): void {
    this.interaction++;
    this.target = undefined;
  }

  path(to: Tile, forTarget = false, from = this.position): Tile[] | null {
    return route(this.map, from, to, forTarget);
  }

  move(to: Tile): void {
    if (!this.stars && walkable(this.map, to) && distance(this.position, to) === 1) this.position = { ...to };
  }

  interact(target: Target, commit = false): boolean {
    const spot = this.map.spots.find((item) => item.id === target);
    if (!spot || distance(this.position, spot) !== 1 || this.stars) return false;
    this.interaction++;
    this.target = target;
    switch (this.world.kind) {
      case 'coffee': this.reply = coffeeAction(this.world, this.id as CoffeeId, target, commit); break;
      case 'meeting': this.reply = meetingAction(this.world, target); break;
      case 'navigation': this.reply = navigationAction(this.world, target, commit); break;
      case 'shopping': this.reply = shoppingAction(this.world, target, commit); break;
    }
    return true;
  }

  acceptsSpeech(): boolean {
    if (this.stars) return false;
    switch (this.world.kind) {
      case 'meeting': return Boolean(this.target);
      case 'navigation': return navigationSpeechOpen(this.world, this.target);
      case 'shopping': return shoppingSpeechOpen(this.world, this.target);
      case 'coffee': return this.target === 'counter' || (this.target === 'pickup' && this.world.ticket?.phase === 'ready');
    }
  }

  ticket(): number | undefined {
    return this.acceptsSpeech() ? ++this.interaction : undefined;
  }

  respond(token: number, speech: string): boolean {
    const target = this.target;
    if (!target || token !== this.interaction || token <= this.spoken || !this.acceptsSpeech()) return false;
    this.spoken = token;
    switch (this.world.kind) {
      case 'meeting': this.reply = meetingSpeech(this.world, target, speech); break;
      case 'navigation': this.reply = navigationSpeech(this.world, speech); break;
      case 'shopping': this.reply = shoppingSpeech(this.world, speech); break;
      case 'coffee': {
        const old = this.world.ticket?.number;
        this.reply = coffeeSpeech(this.world, target, speech);
        if (this.world.ticket?.number !== old && this.world.ticket?.phase === 'brewing') this.brewMs = 1450;
        break;
      }
    }
    return true;
  }

  guidance(): Cue[] {
    if (!this.target || !this.acceptsSpeech()) return [];
    switch (this.world.kind) {
      case 'meeting': return meetingCues(this.world, this.target);
      case 'navigation': return navigationCues(this.world);
      case 'shopping': return shoppingCues(this.world);
      case 'coffee': return coffeeCues(this.world, this.id as CoffeeId, this.target);
    }
  }

  useHint(): void { this.world.usedHint = true; }

  tick(ms: number): boolean {
    if (this.world.kind !== 'coffee' || this.world.ticket?.phase !== 'brewing') return false;
    this.brewMs = Math.max(0, this.brewMs - ms);
    if (this.brewMs > 0) return false;
    this.world.ticket.phase = 'ready';
    if (this.target === 'pickup') this.reply = coffeeAction(this.world, this.id as CoffeeId, 'pickup');
    return true;
  }
}

export function missionIds(level: string, scene: number): readonly MissionId[] {
  const prefix = `${level}_${String(scene).padStart(2, '0')}_`;
  return Object.values(MAPS).filter((map) => map.variant.startsWith(prefix)).map((map) => map.id);
}

function startWorld(id: MissionId): World {
  switch (id) {
    case 'meeting': return startMeeting();
    case 'street': case 'mall': return startNavigation(id);
    case 'store': case 'market': return startShopping(id);
    default: return startCoffee();
  }
}

type Storage = Pick<StorageLike, 'getItem' | 'setItem'>;
interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
interface RecordData { state?: MissionSave; best?: Stars; speaking?: true }
export class MissionStore {
  private data: Record<string, RecordData> = {};
  storageFailed = false;

  private readonly disk: Storage;

  constructor(disk: Storage) {
    this.disk = disk;
    try {
      const stored = JSON.parse(disk.getItem('eqg_tasks_v1') ?? '{}') as Record<string, RecordData> | null;
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return;
      for (const { id } of Object.values(MAPS)) {
        for (const mode of ['practice', 'official'] as const) {
          const key = `${id}/${mode}`;
          const entry = stored[key];
          if (!entry || typeof entry !== 'object') continue;
          // Older practice saves could advance by tapping an answer.
          if (mode === 'practice' && entry.speaking !== true) continue;
          const best = entry.best;
          this.data[key] = {
            speaking: true,
            best: best === 1 || best === 2 || best === 3 ? best : undefined,
            state: entry.state && validSave(entry.state, id, mode) ? entry.state : undefined,
          };
        }
      }
    } catch { this.storageFailed = true; }
  }

  resume(id: MissionId, mode: MissionMode): MissionSave | undefined {
    return this.data[`${id}/${mode}`]?.state;
  }

  best(id: MissionId, mode: MissionMode): Stars | undefined {
    return this.data[`${id}/${mode}`]?.best;
  }

  write(session: MissionSession): void {
    const key = `${session.id}/${session.mode}`;
    const current = this.data[key] ?? {};
    const stars = session.stars;
    this.data[key] = stars
      ? { speaking: true, best: Math.max(current.best ?? 0, stars) as Stars }
      : { speaking: true, best: current.best, state: session.snapshot() };
    try {
      this.disk.setItem('eqg_tasks_v1', JSON.stringify(this.data));
      this.storageFailed = false;
    } catch {
      this.storageFailed = true;
    }
  }
}

function validSave(value: MissionSave, id: MissionId, mode: MissionMode): boolean {
  if (value.version !== 1 || value.id !== id || value.mode !== mode || !value.position ||
    !Number.isFinite(value.brewMs)) return false;
  const world = value.world;
  const map = world?.kind === 'navigation' && world.works && id === 'street' ? STREET_WITH_WORKS : MAPS[id];
  if (!walkable(map, value.position)) return false;
  if (id === 'street' || id === 'mall') return world?.kind === 'navigation' && validNavigation(world, id);
  if (id === 'store' || id === 'market') return world?.kind === 'shopping' && validShopping(world, id);
  if (id === 'meeting') {
    return world?.kind === 'meeting' && Object.prototype.hasOwnProperty.call(PLANS, world.plan) &&
      world.signed === false && [world.staffing, world.customer, world.calendar,
        world.supports, world.announces, world.compared, world.usedHint].every((flag) => typeof flag === 'boolean') &&
      (world.review === undefined || /^(Monday|Tuesday|Wednesday|Thursday|Friday)$/.test(world.review));
  }
  if (world?.kind !== 'coffee' || !validOrder(world.draft, false) || !Number.isSafeInteger(world.nextNumber) ||
    world.nextNumber < 12 || ![world.edits, world.completeUtterance, world.verifiedPickup, world.usedHint]
      .every((flag) => typeof flag === 'boolean')) return false;
  const ticket = world.ticket;
  if (world.otherCup !== undefined && (world.otherCup !== true || ticket?.phase !== 'carried')) return false;
  if (ticket === undefined) return !world.edits && world.nextNumber === 12;
  return Boolean(ticket && Number.isSafeInteger(ticket.number) && ticket.number >= 12 &&
    world.nextNumber === ticket.number + 1 && validOrder(ticket.order, true) &&
    ['brewing', 'ready', 'claimed', 'carried'].includes(ticket.phase));
}

function copy<T>(data: T): T { return JSON.parse(JSON.stringify(data)) as T; }
