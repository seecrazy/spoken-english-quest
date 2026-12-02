import { judge } from './judge';
import type { Expectation, Level, VoiceSample } from './model';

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
export interface Exchange {
  audio: string;
  line: string;
  example: string;
  other: string;
  expect: Expectation;
}
export interface Station {
  at: string;
  speaker: string;
  level: Level;
  clue?: string;
  turns: readonly Exchange[];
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
const exchange = (audio: string, line: string, example: string, other: string, ...answers: string[]): Exchange => ({
  audio, line, example, other,
  expect: { minSeconds: audio.startsWith('B1_') ? 1.5 : 0.65,
    phrases: [{ label: 'Include the key detail', any: answers, affirmative: true }] },
});

const greeting = exchange('A1_01_A_1', 'Hi! I’m Lily. What’s your name?',
  'My name is Jamie.', 'I’m from Canada.', 'my name is', 'i am', "i'm", 'call me', 'this is');
Object.assign(greeting.expect.phrases![0], { followingWords: 1 });
const directions = exchange('A1_03_A_2',
  'The library is just past the bakery. Go straight, then turn left. Which way do you turn?',
  'I turn left.', 'I turn right.', 'left');
const coffee = exchange('A1_04_A_1', 'Hi there! What would you like to drink?',
  'I’d like a latte, please.', 'I’d like an espresso, please.', 'latte');
const size = exchange('A1_04_A_2', 'Sure. What size would you like?',
  'Small, please.', 'Large, please.', 'small');
const price = exchange('A1_05_A_2', 'It’s two dollars. Did you hear the price?',
  'Two dollars.', 'Three dollars.', 'two dollars', '2 dollars', 'two bucks', '$2');
const dinner = exchange('A2_12_A_1', 'Can you come to dinner on Friday?',
  'I’m sorry, I can’t come on Friday.', 'Yes, Friday works.', 'friday');
dinner.expect = { minSeconds: 0.65, phrases: [
  { label: 'Politely decline Friday', any: ['cannot', 'can not', 'can’t', "can't", 'unavailable', 'busy', 'does not work', "doesn't work"] },
  { label: 'Mention the day', any: ['friday'] },
] };
const saturday = exchange('A2_12_A_2', 'When would work for you?',
  'Could we have dinner on Saturday?', 'Can we keep Friday?', 'saturday');
const route = exchange('B1_05_A_3', 'How would you handle the situation? One suggestion is to show the route.',
  'We could show the route to the meeting room.', 'We should cancel the meeting.', 'show the route', 'show route', 'guide the visitor', 'walk them there');
route.expect.structures = [{ label: 'Make a suggestion', any: ['we could', 'we should', 'i suggest', "let's", 'why not', 'how about'] }];

export const ISLANDS: readonly Island[] = [
  {
    title: 'The First Light', finish: 'One light answers another.',
    palette: ['#152746', '#496480', '#244761', '#DDBB8B', '#768A72', '#FFD299'],
    terraces: [
      place('start', 'Arrival steps', [0, 3.4, 0], [2.5, 2.1], 'quay'),
      place('keeper', 'Lily’s house', [0, 0, 0], [2.8, 2.7], 'house'),
      place('landing', 'Far quay', [5.65, 0, 0], [2.3, 2.6], 'quay'),
      place('light', 'Harbor light', [5.65, -3.2, 1.05], [2.6, 2.9], 'tower'),
    ],
    passages: [way('start', 'keeper'), way('landing', 'light', 'keeper')],
    mechanisms: [{ id: 'ferry', kind: 'ferry', controls: ['keeper', 'landing'],
      stops: [dock([1.96, 0, 0], 'keeper'), dock([3.96, 0, 0], 'landing')] }],
    stations: [{ at: 'keeper', speaker: 'Lily', level: 'A1', turns: [greeting] }],
  },
  {
    title: 'The Compass Court', finish: 'The library can be found again.',
    palette: ['#2E3C57', '#7D717B', '#42556D', '#E4B291', '#8C9380', '#FFD59A'],
    terraces: [
      place('start', 'West court', [-3.4, 0, 0], [2.5, 2.8], 'quay'),
      place('bakery', 'Bakery', [0, 3.65, 0], [2.7, 2.8], 'house'),
      place('library', 'Library stairs', [3.5, 0, 0], [2.6, 2.4], 'house'),
      place('light', 'Reading lantern', [3.5, -3.3, 1.1], [2.4, 2.6], 'tower'),
    ],
    passages: [way('library', 'light', 'bakery')],
    mechanisms: [{ id: 'compass', kind: 'bridge', controls: ['start', 'bakery', 'library'],
      stops: [pivot([0, 0, 0], 0.7, 'start', 'bakery'), pivot([0, 0, 0], -0.65, 'library', 'bakery')] }],
    stations: [{ at: 'bakery', speaker: 'Maya', level: 'A1', turns: [directions] }],
  },
  {
    title: 'The Upper Café', finish: 'The night watch has a warm cup.',
    palette: ['#43415D', '#87747D', '#4A5671', '#E1BE9E', '#8F8E72', '#FFE0A6'],
    terraces: [
      place('start', 'Lower landing', [0, 3.5, 0], [2.6, 2.5], 'quay'),
      place('cafe', 'Upper café', [0, 0, 2.4], [3.0, 2.8], 'house'),
      place('balcony', 'Delivery balcony', [4.6, 0, 2.4], [2.4, 2.4], 'garden'),
      place('light', 'Watch tower', [4.6, -3.3, 3.5], [2.5, 2.55], 'tower'),
    ],
    passages: [way('cafe', 'balcony', 'cafe'), way('balcony', 'light')],
    mechanisms: [{ id: 'lift', kind: 'lift', controls: ['start', 'cafe'],
      stops: [dock([0, 1.86, 0], 'start'), dock([0, 1.86, 2.4], 'cafe')] }],
    stations: [{ at: 'cafe', speaker: 'Lily', level: 'A1', clue: 'The watchkeeper ordered a small latte.', turns: [coffee, size] }],
  },
  {
    title: 'The Tidal Market', finish: 'The ferries can follow the market light.',
    palette: ['#173E49', '#557E7E', '#2B5F65', '#DEC49B', '#87A277', '#FFDB92'],
    terraces: [
      place('start', 'South pier', [-1.8, 3.2, 0], [2.5, 2.6], 'quay'),
      place('market', 'Water market', [-3.25, -0.65, 0], [3.1, 2.8], 'market'),
      place('jetty', 'East pier', [3.8, 1.0, 0], [2.6, 2.55], 'quay'),
      place('light', 'Tide light', [3.8, -2.4, 1.25], [2.6, 2.7], 'tower'),
    ],
    passages: [way('jetty', 'light', 'market')],
    mechanisms: [{ id: 'tide', kind: 'ferry', controls: ['start', 'market', 'jetty'],
      stops: [dock([-1.8, 1.65, 0], 'start'), dock([-1.35, -0.65, 0], 'market'), dock([2.18, 1, 0], 'jetty')] }],
    stations: [{ at: 'market', speaker: 'Sam', level: 'A1', turns: [price] }],
  },
  {
    title: 'The Rain Garden', finish: 'There will be a supper under the lanterns.',
    palette: ['#243F56', '#608884', '#326264', '#D5BE9C', '#74967B', '#F9CE95'],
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
    stations: [{ at: 'host', speaker: 'Tom', level: 'A2', clue: 'Friday is full. Saturday is free.', turns: [dinner, saturday] }],
  },
  {
    title: 'The Last Light', finish: 'Across the islands, every light replies.',
    palette: ['#191F3D', '#625D81', '#303C61', '#D4C2AE', '#8B8A89', '#FFDE9F'],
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
      { at: 'watch', speaker: 'Sam', level: 'A1', turns: [price] },
      { at: 'chart', speaker: 'Tom', level: 'B1', clue: 'A visitor is looking for the meeting room.', turns: [route] },
    ],
  },
];

export interface IslandState { at: string; stops: Record<string, number>; seals: string[] }
export interface VoyageSave { version: 1; islands: Record<number, IslandState>; lit: number[]; last: number }
export const VOYAGE_KEY = 'eqg_voyage_v1';
export function newIsland(): IslandState { return { at: 'start', stops: {}, seals: [] }; }
export function canLight(island: Island, state: IslandState): boolean {
  return state.at === 'light' && island.stations.every((station) => state.seals.includes(station.at));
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
export function voyageReply(station: Station, turn: number, reply: VoiceSample): boolean {
  const item = station.turns[turn];
  if (item === greeting && /^\s*(?:i am|i['’]m)\s+(?:from|here|ready)\b/i.test(reply.text) &&
    !/\b(?:my name is|call me)\b/i.test(reply.text)) return false;
  return Boolean(item && judge(station.level, reply, item.expect, {}).pass);
}
export function readVoyage(raw: string | null): VoyageSave {
  const result: VoyageSave = { version: 1, islands: {}, lit: [], last: 0 };
  try {
    const parsed = JSON.parse(raw ?? 'null') as Partial<VoyageSave> | null;
    if (!parsed || parsed.version !== 1) return result;
    ISLANDS.forEach((island, index) => {
      const value = parsed.islands?.[index];
      if (!value || ![...island.terraces, ...island.mechanisms].some(({ id }) => id === value.at)) return;
      const stops = Object.fromEntries(island.mechanisms.map(({ id, stops }) => {
        const stop = value.stops?.[id];
        return [id, Number.isInteger(stop) && stop >= 0 && stop < stops.length ? stop : 0];
      }));
      const seals = island.stations.filter(({ at }) => Array.isArray(value.seals) && value.seals.includes(at)).map(({ at }) => at);
      result.islands[index] = { at: value.at, stops, seals };
      if (Array.isArray(parsed.lit) && parsed.lit.includes(index) && canLight(island, result.islands[index])) result.lit.push(index);
    });
    const last = parsed.last;
    if (typeof last === 'number' && Number.isInteger(last) && last >= 0 && last < ISLANDS.length) result.last = last;
  } catch { /* Resume from a new voyage if the saved data cannot be read. */ }
  return result;
}
