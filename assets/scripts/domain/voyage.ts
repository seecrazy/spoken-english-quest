import { LEVELS, validStage } from './model';
import type { Level, Scene, Variant } from './model';
import { sceneKey } from './session';
import type { Checkpoint } from './session';

export type Point = readonly [east: number, south: number, height: number];
type Architecture = 'quay' | 'house' | 'garden' | 'tower' | 'market';
export interface Terrace {
  id: string;
  name: string;
  at: Point;
  size: readonly [width: number, depth: number];
  style: Architecture;
}
export interface Passage { ends: readonly [string, string]; seal?: string }
export interface Mooring { at: Point; links: readonly string[]; angle?: number }
export interface Mechanism {
  id: string;
  kind: 'ferry' | 'lift' | 'bridge';
  stops: readonly Mooring[];
  controls: readonly string[];
}
export interface Station {
  at: string;
  speaker: string;
  lesson: { level: Level; id: number; variant: string };
  work: IslandWork;
}
export interface IslandWork {
  kind: 'carry' | 'sign' | 'record';
  at: string;
  item: string;
  clue: string;
  destination?: string;
  turns?: readonly [correct: string, other: string];
}
export interface WorkProgress {
  briefed?: true;
  step?: 'ready' | 'carrying' | 'done';
  choice?: 'send' | 'review';
  quote?: string;
}
export interface Island {
  title: string;
  finish: string;
  palette: readonly [sky: string, mist: string, water: string, stone: string, vegetation: string, accent: string];
  terraces: readonly Terrace[];
  passages: readonly Passage[];
  mechanisms: readonly Mechanism[];
  stations: readonly Station[];
}
const place = (id: string, name: string, at: Point, size: Terrace['size'], style: Architecture): Terrace => ({ id, name, at, size, style });
const way = (a: string, b: string, seal?: string): Passage => ({ ends: [a, b], seal });
const dock = (at: Point, ...links: string[]): Mooring => ({ at, links });
const pivot = (at: Point, angle: number, ...links: string[]): Mooring => ({ at, links, angle });
const lesson = (at: string, speaker: string, level: Level, id: number, variant: string, work: IslandWork): Station =>
  ({ at, speaker, lesson: { level, id, variant }, work });

export const ISLANDS: readonly Island[] = [
  {
    title: 'The First Light', finish: 'One light answers another.',
    palette: ['#252D57', '#96A7C1', '#354F70', '#D8C2A9', '#7F9C8F', '#FFDAA2'],
    terraces: [
      place('start', 'Arrival steps', [0, 3.4, 0], [2.5, 2.1], 'quay'),
      place('keeper', 'Lily’s house', [0, 0, 0], [2.8, 2.7], 'house'),
      place('landing', 'Far quay', [5.65, 0, 0], [2.3, 2.6], 'quay'),
      place('light', 'Harbor light', [5.65, -3.2, 1.05], [2.6, 2.9], 'tower'),
    ],
    passages: [way('start', 'keeper'), way('landing', 'light', 'keeper')],
    mechanisms: [{ id: 'ferry', kind: 'ferry', controls: ['keeper', 'landing'],
      stops: [dock([1.96, 0, 0], 'keeper'), dock([3.96, 0, 0], 'landing')] }],
    stations: [lesson('keeper', 'Lily', 'A1', 1, 'A1_01_A', {
      kind: 'carry', at: 'landing', item: 'Visitor pass', clue: 'Introduce yourself to Lily. Take your pass to the far quay.',
    })],
  },
  {
    title: 'The Compass Court', finish: 'The library can be found again.',
    palette: ['#40354F', '#A599BB', '#514F73', '#D3A29A', '#80988C', '#FFDCB0'],
    terraces: [
      place('start', 'West court', [-3.4, 0, 0], [2.5, 2.8], 'quay'),
      place('bakery', 'Bakery', [0, 3.65, 0], [2.7, 2.8], 'house'),
      place('library', 'Library stairs', [3.5, 0, 0], [2.6, 2.4], 'house'),
      place('light', 'Reading lantern', [3.5, -3.3, 1.1], [2.4, 2.6], 'tower'),
    ],
    passages: [way('library', 'light', 'bakery')],
    mechanisms: [{ id: 'compass', kind: 'bridge', controls: ['start', 'bakery', 'library'],
      stops: [pivot([0, 0, 0], 0.7, 'start', 'bakery'), pivot([0, 0, 0], -0.65, 'library', 'bakery')] }],
    stations: [lesson('bakery', 'Maya', 'A1', 3, 'A1_03_A', {
      kind: 'sign', at: 'library', item: 'Courtyard sign', destination: 'Library stairs',
      turns: ['Turn left', 'Turn right'],
      clue: 'Ask Maya for directions. Once you find the library, turn the courtyard sign toward its stairs.',
    })],
  },
  {
    title: 'The Upper Café', finish: 'The night watch has a warm cup.',
    palette: ['#27575E', '#91AFAC', '#3D6D66', '#D4BA9A', '#8FA98A', '#FFE1A8'],
    terraces: [
      place('start', 'Lower landing', [0, 3.5, 0], [2.6, 2.5], 'quay'),
      place('cafe', 'Upper café', [0, 0, 2.4], [3.0, 2.8], 'house'),
      place('balcony', 'Delivery balcony', [4.6, 0, 2.4], [2.4, 2.4], 'garden'),
      place('light', 'Watch tower', [4.6, -3.3, 3.5], [2.5, 2.55], 'tower'),
    ],
    passages: [way('cafe', 'balcony', 'cafe'), way('balcony', 'light')],
    mechanisms: [{ id: 'lift', kind: 'lift', controls: ['start', 'cafe'],
      stops: [dock([0, 1.86, 0], 'start'), dock([0, 1.86, 2.4], 'cafe')] }],
    stations: [lesson('cafe', 'Lily', 'A1', 4, 'A1_04_A', {
      kind: 'carry', at: 'balcony', item: 'Coffee', clue: 'Order from Lily, then carry your coffee to the watchkeeper’s delivery balcony.',
    })],
  },
  {
    title: 'The Tidal Market', finish: 'The ferries can follow the market light.',
    palette: ['#214950', '#8EAA9E', '#2F6464', '#D1B794', '#789E85', '#FFD297'],
    terraces: [
      place('start', 'South pier', [-1.8, 3.2, 0], [2.5, 2.6], 'quay'),
      place('market', 'Water market', [-3.25, -0.65, 0], [3.1, 2.8], 'market'),
      place('jetty', 'East pier', [3.8, 1.0, 0], [2.6, 2.55], 'quay'),
      place('light', 'Tide light', [3.8, -2.4, 1.25], [2.6, 2.7], 'tower'),
    ],
    passages: [way('jetty', 'light', 'market')],
    mechanisms: [{ id: 'tide', kind: 'ferry', controls: ['start', 'market', 'jetty'],
      stops: [dock([-1.8, 1.65, 0], 'start'), dock([-1.35, -0.65, 0], 'market'), dock([2.18, 1, 0], 'jetty')] }],
    stations: [lesson('market', 'Maya', 'A1', 5, 'A1_05_B', {
      kind: 'carry', at: 'jetty', item: 'Market order', clue: 'Confirm the market price with Maya. Take the order to the east pier for the ferry crew.',
    })],
  },
  {
    title: 'The Rain Garden', finish: 'There will be a supper under the lanterns.',
    palette: ['#40375E', '#9AA6BC', '#536682', '#B7B9A7', '#789894', '#FFD9A4'],
    terraces: [
      place('start', 'Garden gate', [-3.35, 0, 0], [2.6, 2.5], 'quay'),
      place('host', 'Supper pavilion', [0, 3.7, 0], [2.8, 2.65], 'garden'),
      place('east', 'Rain terrace', [3.65, 0, 0], [2.8, 2.6], 'garden'),
      place('upper', 'Cistern walk', [3.65, -3.6, 2.4], [2.35, 2.45], 'quay'),
      place('light', 'Supper lantern', [0.55, -3.6, 3.05], [2.65, 2.6], 'tower'),
    ],
    passages: [way('upper', 'light', 'host')],
    mechanisms: [
      { id: 'garden-bridge', kind: 'bridge', controls: ['start', 'host', 'east'],
        stops: [pivot([0, 0, 0], -0.85, 'start', 'east'), pivot([0, 0, 0], 0.6, 'host', 'east')] },
      { id: 'cistern-lift', kind: 'lift', controls: ['east', 'upper'],
        stops: [dock([3.65, -1.8, 0], 'east'), dock([3.65, -1.8, 2.4], 'upper')] },
    ],
    stations: [lesson('host', 'Tom', 'A2', 12, 'A2_12_A', {
      kind: 'record', at: 'upper', item: 'Supper arrangements',
      clue: 'Talk with Tom about Friday and the alternative. Leave the arrangements at the cistern walk for the next shift.',
    })],
  },
  {
    title: 'The Last Light', finish: 'Across the islands, every light replies.',
    palette: ['#272449', '#9695BC', '#424672', '#C1AEC5', '#8A8FB0', '#FFE1AB'],
    terraces: [
      place('start', 'Night pier', [-4.9, 3.65, 0], [2.5, 2.55], 'quay'),
      place('watch', 'Harbor watch', [-4.9, 0, 0], [2.8, 2.65], 'market'),
      place('liftbase', 'Lift landing', [0, 3.65, 0], [2.45, 2.65], 'quay'),
      place('chart', 'Chart room', [0, 0, 2.3], [2.95, 2.8], 'house'),
      place('roof', 'High terrace', [3.85, 0, 2.3], [2.7, 2.65], 'garden'),
      place('light', 'Observatory', [3.85, -3.45, 3.45], [2.85, 2.9], 'tower'),
    ],
    passages: [way('start', 'watch'), way('roof', 'light', 'chart')],
    mechanisms: [
      { id: 'night-ferry', kind: 'ferry', controls: ['start', 'liftbase'],
        stops: [dock([-3.15, 3.65, 0], 'start'), dock([-1.80, 3.65, 0], 'liftbase')] },
      { id: 'roof-lift', kind: 'lift', controls: ['liftbase', 'chart'],
        stops: [dock([0, 1.86, 0], 'liftbase'), dock([0, 1.86, 2.3], 'chart')] },
      { id: 'star-bridge', kind: 'bridge', controls: ['chart', 'roof'],
        stops: [pivot([1.9, 0, 2.3], 1.57, 'chart'), pivot([1.9, 0, 2.3], 0, 'chart', 'roof')] },
    ],
    stations: [
      lesson('watch', 'Avery', 'A1', 6, 'A1_06_A', {
        kind: 'carry', at: 'liftbase', item: 'Meeting reminder',
        clue: 'Confirm the meeting time with Avery. Leave a reminder for the lift keeper on the far landing.',
      }),
      lesson('chart', 'Tom', 'B1', 5, 'B1_05_A', {
        kind: 'record', at: 'roof', item: 'Visitor instructions',
        clue: 'Talk through the visitor’s route with Tom. Leave a copy of your instructions on the high terrace.',
      }),
    ],
  },
];

const lessonWork: Record<string, readonly [IslandWork['kind'], string]> = {
  cafe: ['carry', 'Counter order'], restaurant: ['carry', 'Table order'], shop: ['carry', 'Collection slip'],
  street: ['sign', 'Street sign'], airport: ['sign', 'Terminal sign'], mall: ['sign', 'Directory arrow'], campus: ['sign', 'Campus sign'],
  hotel: ['record', 'Guest note'], clinic: ['record', 'Visit note'], music: ['record', 'Session note'], home: ['record', 'Household note'],
  meeting: ['record', 'Decision note'], office: ['record', 'Work note'],
};

const courseWork: Record<string, readonly [IslandWork['kind'], string]> = {
  'Introduce Yourself': ['carry', 'Visitor pass'],
  'Ask for Directions': ['sign', 'Direction sign'],
  'Order Coffee': ['carry', 'Coffee order'],
  'Ask the Price': ['carry', 'Price slip'],
  'Tell the Time': ['record', 'Meeting reminder'],
  'Decline an Invitation': ['record', 'Updated invitation'],
  'Welcome a Visitor': ['carry', 'Visitor instructions'],
};

export function practiceIsland(scene: Scene, variant: Variant): Island {
  const template = ISLANDS[LEVELS.indexOf(scene.level)];
  const host = template.stations[template.stations.length - 1];
  const at = host.at;
  const [kind, item] = courseWork[scene.title] ?? lessonWork[variant.theme] ?? lessonWork.office;
  const destination = template.terraces.find(({ id }) => id === host.work.at)!.name;
  return {
    ...template, title: scene.title, finish: variant.location,
    terraces: template.terraces.map((terrace) =>
      terrace.id === at ? { ...terrace, name: variant.location } : terrace),
    stations: [lesson(at, variant.character, scene.level, scene.id, variant.id, {
      kind, at: host.work.at, item, destination, clue: scene.objective,
    })],
  };
}

export interface IslandState {
  at: string;
  stops: Record<string, number>;
  seals: string[];
  dialogue?: Record<string, Checkpoint>;
  work?: Record<string, WorkProgress>;
}
export interface VoyageSave {
  version: 2;
  islands: Record<number, IslandState>;
  replays: Record<number, IslandState>;
  lit: number[];
  last: number;
  practice: Record<string, unknown>;
  ranked?: unknown;
}
export const VOYAGE_KEY = 'eqg_voyage_v1';
export function newIsland(): IslandState { return { at: 'start', stops: {}, seals: [] }; }

export function canLight(island: Island, state: IslandState): boolean {
  return state.at === 'light' && island.stations.every((station) => state.seals.includes(station.at) && !needsWork(station, state));
}

export function needsWork(station: Station, state: IslandState): boolean {
  const step = state.work?.[station.at]?.step;
  return step === 'ready' || step === 'carrying';
}

export function workAt(station: Station, state: IslandState): string | undefined {
  const step = state.work?.[station.at]?.step;
  if (step === 'ready' && station.work.kind === 'carry') return station.at;
  if (step === 'ready' || step === 'carrying') return station.work.at;
}

export function finishWork(station: Station, state: IslandState, action: 'take' | 'deliver' | 'point' | 'send' | 'review', direction?: string): boolean {
  const work = state.work?.[station.at];
  if (!work || workAt(station, state) !== state.at || !state.seals.includes(station.at)) return false;
  switch (station.work.kind) {
    case 'carry':
      if (action === 'take' && work.step === 'ready') { work.step = 'carrying'; return true; }
      if (action !== 'deliver' || work.step !== 'carrying') return false;
      break;
    case 'sign':
      if (action !== 'point' || direction !== (station.work.turns?.[0] ?? station.work.destination)) return false;
      break;
    case 'record':
      if (action !== 'send' && action !== 'review') return false;
      work.choice = action;
      break;
  }
  work.step = 'done';
  return true;
}
export function connections(island: Island, state: IslandState): [string, string][] {
  return [
    ...island.passages.filter(({ seal }) => !seal || state.seals.includes(seal)).map(({ ends }): [string, string] => [...ends]),
    ...island.mechanisms.flatMap((mechanism) => mechanism.stops[state.stops[mechanism.id] ?? 0].links
      .map((link): [string, string] => [mechanism.id, link])),
  ];
}

export function voyagePath(island: Island, state: IslandState, target: string): string[] | undefined {
  const edges = connections(island, state);
  const queue: string[][] = [[state.at]];
  const visited = new Set([state.at]);
  for (const path of queue) {
    const at = path[path.length - 1];
    if (at === target) return path.slice(1);
    for (const [a, b] of edges) {
      const neighbor = a === at ? b : b === at ? a : undefined;
      if (neighbor && !visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }
}

export function canShift(mechanism: Mechanism, state: IslandState): boolean {
  return state.at === mechanism.id || mechanism.controls.includes(state.at);
}
export function nextStop(mechanism: Mechanism, state: IslandState, direction: number): number {
  return ((state.stops[mechanism.id] ?? 0) + Math.sign(direction) + mechanism.stops.length) % mechanism.stops.length;
}
export function readIsland(island: Island, value: unknown): IslandState | undefined {
  const saved = value as Partial<IslandState> | null;
  if (!saved || ![...island.terraces, ...island.mechanisms].some(({ id }) => id === saved.at)) return;
  const stops = Object.fromEntries(island.mechanisms.map(({ id, stops }) => {
    const stop = saved.stops?.[id] ?? 0;
    return [id, Number.isInteger(stop) && stop >= 0 && stop < stops.length ? stop : 0];
  }));
  const state: IslandState = { at: saved.at!, stops,
    seals: island.stations.filter(({ at }) => Array.isArray(saved.seals) && saved.seals.includes(at)).map(({ at }) => at) };
  for (const { at, work, lesson: { level, id, variant } } of island.stations) {
    const checkpoint = saved.dialogue?.[at];
    if (checkpoint?.scene === sceneKey(level, id) && checkpoint.variant === variant &&
      Array.isArray(checkpoint.path) && Array.isArray(checkpoint.responses)) {
      (state.dialogue ??= {})[at] = checkpoint;
    }
    const savedWork = saved.work?.[at];
    if (!savedWork || typeof savedWork !== 'object') continue;
    const restored: WorkProgress = {};
    if (savedWork.briefed === true) restored.briefed = true;
    if (state.seals.includes(at) && (savedWork.step === 'ready' || savedWork.step === 'done' ||
      (savedWork.step === 'carrying' && work.kind === 'carry'))) {
      restored.step = savedWork.step;
      if (work.kind === 'record' && (savedWork.choice === 'send' || savedWork.choice === 'review')) restored.choice = savedWork.choice;
      if (typeof savedWork.quote === 'string') restored.quote = savedWork.quote.slice(0, 280);
    }
    if (restored.step || restored.briefed) (state.work ??= {})[at] = restored;
  }
  return state;
}

export function readVoyage(raw: string | null): VoyageSave {
  const result: VoyageSave = { version: 2, islands: {}, replays: {}, lit: [], last: 0, practice: {} };
  try {
    const parsed = JSON.parse(raw ?? 'null') as (Partial<Omit<VoyageSave, 'version'>> & { version?: number }) | null;
    if (!parsed || (parsed.version !== 1 && parsed.version !== 2)) return result;
    ISLANDS.forEach((island, index) => {
      const saved = readIsland(island, parsed.islands?.[index]);
      if (!saved) return;
      const lit = Array.isArray(parsed.lit) && parsed.lit.includes(index) && canLight(island, saved);
      // A legacy seal could be earned in one reply. Resume that unfinished chapter from a reachable landing.
      result.islands[index] = parsed.version === 1 && saved.seals.length && !lit ? newIsland() : saved;
      if (lit) {
        result.lit.push(index);
        const replay = readIsland(island, parsed.replays?.[index]);
        if (replay) result.replays[index] = replay;
      }
    });
    if (parsed.practice && typeof parsed.practice === 'object' && !Array.isArray(parsed.practice)) {
      for (const [variant, value] of Object.entries(parsed.practice)) {
        const match = /^([A-C][12])_(\d{2,3})_[ABC]$/.exec(variant);
        if (match && validStage(match[1] as Level, Number(match[2]))) result.practice[variant] = value;
      }
    }
    result.ranked = parsed.ranked;
    const last = parsed.last;
    if (typeof last === 'number' && Number.isInteger(last) && last >= 0 && last < ISLANDS.length &&
      (last === 0 || result.lit.includes(last - 1))) result.last = last;
  } catch { /* Resume from a new voyage if the saved data cannot be read. */ }
  return result;
}
