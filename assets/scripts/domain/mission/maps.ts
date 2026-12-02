export interface Tile { x: number; y: number }
export interface Box extends Tile { w: number; h: number }
export type Target = 'menu' | 'counter' | 'pickup' | 'friend' | 'board' | 'support' | 'comms' | 'lead'
  | 'guide' | 'landmark' | 'detour' | 'roadworks' | 'destination' | 'shelf' | 'vendor' | 'bag';
export type CoffeeId = 'cafe' | 'airport';
export type NavigationId = 'street' | 'mall';
export type ShoppingId = 'store' | 'market';
export type MissionId = CoffeeId | NavigationId | ShoppingId | 'meeting';
export const isImmersiveMission = (id: MissionId): boolean => id === 'cafe' || id === 'street' || id === 'meeting';

export interface Hotspot extends Tile {
  id: Target;
  label: string;
  actor?: string;
}
export interface WalkingGrid {
  cols: number;
  rows: number;
  blocks: readonly Box[];
  spots: readonly Tile[];
}
export interface MapSpec extends WalkingGrid {
  id: MissionId;
  title: string;
  variant: string;
  start: Tile;
  face?: Tile;
  spots: readonly Hotspot[];
}

const room = { cols: 12, rows: 13 };
export const MAPS: Record<MissionId, MapSpec> = {
  cafe: {
    ...room, id: 'cafe', title: 'Neighborhood Cafe', variant: 'A1_04_A', start: { x: 7, y: 10 }, face: { x: 4, y: 4 },
    blocks: [
      { x: 1, y: 1, w: 10, h: 3 }, { x: 1, y: 4, w: 10, h: 1 },
      { x: 2, y: 6, w: 2, h: 2 }, { x: 8, y: 6, w: 2, h: 2 },
      { x: 1, y: 9, w: 4, h: 1 }, { x: 7, y: 9, w: 4, h: 1 },
    ],
    spots: [
      { id: 'menu', label: 'Menu', x: 2, y: 4 }, { id: 'counter', label: 'Counter', actor: 'Lily', x: 5, y: 4 },
      { id: 'pickup', label: 'Pickup', x: 9, y: 4 }, { id: 'friend', label: 'Avery', actor: 'Avery', x: 9, y: 11 },
    ],
  },
  airport: {
    ...room, id: 'airport', title: 'Airport Coffee Bar', variant: 'A1_04_B', start: { x: 9, y: 10 },
    blocks: [
      { x: 1, y: 1, w: 8, h: 3 }, { x: 1, y: 4, w: 8, h: 1 },
      { x: 3, y: 7, w: 3, h: 1 }, { x: 7, y: 8, w: 3, h: 1 },
    ],
    spots: [
      { id: 'menu', label: 'Menu', x: 4, y: 4 }, { id: 'counter', label: 'Counter', actor: 'Morgan', x: 2, y: 4 },
      { id: 'pickup', label: 'Pickup', x: 8, y: 4 }, { id: 'friend', label: 'Alex', actor: 'Alex', x: 2, y: 11 },
    ],
  },
  meeting: {
    ...room, id: 'meeting', title: 'Launch Planning Room', variant: 'B2_01_A', start: { x: 5, y: 11 }, face: { x: 6, y: 1 },
    blocks: [
      { x: 4, y: 4, w: 4, h: 4 }, { x: 4, y: 1, w: 4, h: 1 },
      { x: 1, y: 3, w: 1, h: 2 }, { x: 10, y: 4, w: 1, h: 2 },
    ],
    spots: [
      { id: 'board', label: 'Whiteboard', x: 6, y: 1 },
      { id: 'support', label: 'Support', actor: 'Priya', x: 2, y: 5 },
      { id: 'comms', label: 'Comms', actor: 'Avery', x: 9, y: 6 },
      { id: 'lead', label: 'Project Lead', actor: 'Jordan', x: 7, y: 9 },
    ],
  },
  street: {
    ...room, id: 'street', title: 'Find the Library', variant: 'A1_03_A', start: { x: 6, y: 11 }, face: { x: 5, y: 8 },
    blocks: [
      { x: 1, y: 2, w: 3, h: 2 }, { x: 8, y: 2, w: 3, h: 2 },
      { x: 1, y: 7, w: 3, h: 2 }, { x: 8, y: 7, w: 3, h: 2 },
    ],
    spots: [
      { id: 'guide', label: 'Ask Maya', actor: 'Maya', x: 6, y: 8 },
      { id: 'landmark', label: 'Bakery', x: 3, y: 6 },
      { id: 'detour', label: 'Flower Shop', x: 9, y: 6 },
      { id: 'destination', label: 'Library', x: 2, y: 1 },
    ],
  },
  mall: {
    ...room, id: 'mall', title: 'Find the Mall Exit', variant: 'A1_03_B', start: { x: 3, y: 11 },
    blocks: [
      { x: 1, y: 2, w: 3, h: 2 }, { x: 8, y: 2, w: 3, h: 2 },
      { x: 2, y: 5, w: 2, h: 3 }, { x: 5, y: 5, w: 2, h: 3 },
    ],
    spots: [
      { id: 'guide', label: 'Info Desk', actor: 'Sam', x: 5, y: 9 },
      { id: 'landmark', label: 'Elevator', x: 9, y: 5 },
      { id: 'detour', label: 'Cinema', x: 2, y: 4 },
      { id: 'destination', label: 'Mall Exit', x: 9, y: 1 },
    ],
  },
  store: {
    ...room, id: 'store', title: 'Buy Water', variant: 'A1_05_A', start: { x: 5, y: 11 },
    blocks: [
      { x: 2, y: 2, w: 7, h: 2 }, { x: 2, y: 5, w: 2, h: 3 },
      { x: 6, y: 6, w: 2, h: 3 }, { x: 9, y: 8, w: 2, h: 1 },
    ],
    spots: [
      { id: 'shelf', label: 'Drinks', x: 4, y: 4 },
      { id: 'vendor', label: 'Checkout', actor: 'Sam', x: 9, y: 7 },
      { id: 'bag', label: 'Pickup', x: 9, y: 10 },
    ],
  },
  market: {
    ...room, id: 'market', title: 'Buy Apples', variant: 'A1_05_B', start: { x: 9, y: 11 },
    blocks: [
      { x: 1, y: 2, w: 4, h: 2 }, { x: 7, y: 2, w: 4, h: 2 },
      { x: 6, y: 7, w: 3, h: 2 }, { x: 2, y: 8, w: 2, h: 2 },
    ],
    spots: [
      { id: 'shelf', label: 'Fruit Display', x: 8, y: 4 },
      { id: 'vendor', label: 'Fruit Vendor', actor: 'Maya', x: 4, y: 4 },
      { id: 'bag', label: 'Pickup', x: 2, y: 6 },
    ],
  },
};

export const STREET_WORKS_NOTICE: Tile = { x: 5, y: 8 };
export const STREET_WITH_WORKS: MapSpec = {
  ...MAPS.street, blocks: [...MAPS.street.blocks, { ...STREET_WORKS_NOTICE, w: 1, h: 1 }],
  spots: [...MAPS.street.spots, { ...STREET_WORKS_NOTICE, id: 'roadworks', label: 'Roadworks notice' }],
};

const key = ({ x, y }: Tile) => `${x},${y}`;
export const sameTile = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;
export const distance = (a: Tile, b: Tile): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const adjacent = ({ x, y }: Tile): Tile[] => [
  { x, y: y + 1 }, { x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 },
];

export function walkable(map: WalkingGrid, at: Tile): boolean {
  return Number.isInteger(at.x) && Number.isInteger(at.y) &&
    at.x >= 1 && at.y >= 1 && at.x < map.cols - 1 && at.y < map.rows - 1 &&
    !map.blocks.some(({ x, y, w, h }) => at.x >= x && at.x < x + w && at.y >= y && at.y < y + h) &&
    !map.spots.some((spot) => sameTile(spot, at));
}

/** Breadth-first search provides a short route on a small room grid. */
export function route(map: WalkingGrid, start: Tile, end: Tile, interact = false): Tile[] | null {
  const goals = (interact ? adjacent(end) : [end]).filter((tile) => walkable(map, tile));
  if (!goals.length) return null;
  const queue = [start];
  const parent = new Map<string, Tile | null>([[key(start), null]]);
  for (let i = 0; i < queue.length; i++) {
    const tile = queue[i];
    if (goals.some((goal) => sameTile(goal, tile))) {
      const path: Tile[] = [];
      for (let current: Tile | null = tile; current; current = parent.get(key(current)) ?? null) {
        path.push(current);
      }
      return path.reverse().slice(1);
    }
    for (const next of adjacent(tile)) {
      if (walkable(map, next) && !parent.has(key(next))) {
        parent.set(key(next), tile);
        queue.push(next);
      }
    }
  }
  return null;
}
