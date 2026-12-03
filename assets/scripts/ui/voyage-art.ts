import { Graphics } from 'cc';
import type { Node } from 'cc';
import { needsWork } from '../domain/voyage';
import type { Island, IslandState, IslandWork, Mechanism, Point, Terrace } from '../domain/voyage';
import { color, frame } from './draw';

type Pixel = readonly [x: number, y: number];
type Projection = (point: Point) => Pixel;
export interface ShiftArt { id: string; old: number; next: number; fraction: number }
export interface RevealArt { seal: string; fraction: number }
export interface Hit { id: string; point: Pixel; radius: number; kind: 'land' | 'control' | 'actor' | 'brief' | 'work' }
export interface WorkMarker {
  id: string;
  at: string;
  kind: IslandWork['kind'] | 'brief';
  state?: 'send' | 'review' | 'done';
}
type DrawItem = { depth: number; draw(): void };

const baseProjection: Projection = ([x, z, y]) => [(x - z) * 61, (x + z) * 38 - y * 93];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const between = (a: Point, b: Point, t: number): Point => [
  mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t),
];
const tintCache = new Map<string, string>();
function shade(hex: string, offset: number): string {
  const key = hex + offset;
  const cached = tintCache.get(key);
  if (cached) return cached;
  const value = Number.parseInt(hex.slice(1), 16);
  const shift = (n: number) => Math.max(0, Math.min(255, n + offset)).toString(16).padStart(2, '0');
  const result = '#' + shift(value >> 16) + shift(value >> 8 & 255) + shift(value & 255);
  tintCache.set(key, result);
  return result;
}
function interpolateColor(a: string, b: string, t: number): string {
  const rgb = (hex: string) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const first = rgb(a), second = rgb(b);
  return '#' + first.map((value, index) => Math.round(mix(value, second[index], t)).toString(16).padStart(2, '0')).join('');
}

class CanvasPen {
  readonly pen: Graphics;
  constructor(parent: Node, name: string, readonly w: number, readonly h: number) {
    this.pen = frame(parent, name, 0, 0, w, h).addComponent(Graphics);
  }
  poly(tint: string, ...points: Pixel[]): void {
    const g = this.pen;
    g.fillColor = color(tint);
    g.moveTo(points[0][0] - this.w / 2, this.h / 2 - points[0][1]);
    for (const [x, y] of points.slice(1)) g.lineTo(x - this.w / 2, this.h / 2 - y);
    g.close();
    g.fill();
  }
  line(tint: string, width: number, ...points: Pixel[]): void {
    const g = this.pen;
    g.strokeColor = color(tint);
    g.lineWidth = width;
    g.moveTo(points[0][0] - this.w / 2, this.h / 2 - points[0][1]);
    for (const [x, y] of points.slice(1)) g.lineTo(x - this.w / 2, this.h / 2 - y);
    g.stroke();
  }
  oval(x: number, y: number, rx: number, ry: number, tint: string): void {
    const g = this.pen;
    g.fillColor = color(tint);
    g.ellipse(x - this.w / 2, this.h / 2 - y, rx, ry);
    g.fill();
  }

}

export class IslandArt {
  readonly root: Node;
  readonly hit: Hit[] = [];
  readonly project: Projection;
  private readonly art: CanvasPen;
  private readonly scale: number;
  private readonly lookup = new Map<string, Terrace>();
  private readonly width: number;
  private readonly height: number;
  private readonly accent: string;

  constructor(parent: Node, readonly island: Island, top: number, height: number, width = 750) {
    this.width = width;
    this.height = height;
    this.accent = island.palette[5];
    this.root = frame(parent, 'Island canvas', 0, top, width, height);
    this.art = new CanvasPen(this.root, 'Terraces, paths and characters', width, height);
    const bounds = island.terraces.flatMap(({ id, at: [x, z, y], size: [w, d], style }, index) => {
      this.lookup.set(id, island.terraces[index]);
      return [baseProjection([x - w / 2, z + d / 2, y]), baseProjection([x + w / 2, z - d / 2, y]),
        baseProjection([x, z, y + (style === 'tower' ? 3.0 : style === 'house' ? 1.72 : 0.8)]),
        baseProjection([x, z, y - 1.7])];
    });
    const xs = bounds.map(([x]) => x), ys = bounds.map(([, y]) => y);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    this.scale = Math.min((width - 56) / (xmax - xmin), (height - 147) / (ymax - ymin), 1.16);
    this.project = (point) => {
      const [x, y] = baseProjection(point);
      return [width / 2 + (x - (xmin + xmax) / 2) * this.scale,
        height * 0.55 + (y - (ymin + ymax) / 2) * this.scale];
    };
  }

  point(id: string, state: IslandState): Point {
    const place = this.lookup.get(id);
    if (place) return place.at;
    const mechanism = this.island.mechanisms.find((item) => item.id === id)!;
    return mechanism.stops[state.stops[id] ?? 0].at;
  }

  draw(state: IslandState, hero: Point, time: number, shift?: ShiftArt, lit = false, activeHost?: string, reveal?: RevealArt,
    markers: readonly WorkMarker[] = [], carrying = false): void {
    this.art.pen.clear();
    this.hit.length = 0;
    const pieces: DrawItem[] = [];
    const [, mist, , stone] = this.island.palette;
    const fixed = this.island.terraces;
    this.water(time);
    for (const { ends: [a, b], seal } of this.island.passages) {
      const from = this.lookup.get(a)!, to = this.lookup.get(b)!;
      const open = !seal || state.seals.includes(seal);
      if (open) {
        const fraction = reveal && seal === reveal.seal ? reveal.fraction : 1;
        if (fraction > 0.07) {
          const end = between(from.at, to.at, fraction);
          const depth = (from.at[0] + from.at[1] + end[0] + end[1]) / 2;
          pieces.push({ depth, draw: () => this.pathBetween(from.at, end, from.size, fraction < 1 ? [0.2, 0.2] : to.size, stone) });
        }
      }
      else {
        const [sx, sy] = this.project(between(from.at, to.at, 0.51));
        this.art.oval(sx, sy + 9, 24 * this.scale, 8 * this.scale, '#2D223858');
        this.art.line(shade(mist, 14), 2, [sx - 9, sy - 2], [sx, sy - 9], [sx + 9, sy - 2], [sx, sy + 6], [sx - 9, sy - 2]);
      }
    }
    for (const item of this.island.mechanisms) {
      const start = item.stops[shift?.id === item.id ? shift.old : state.stops[item.id] ?? 0];
      const end = item.stops[shift?.id === item.id ? shift.next : state.stops[item.id] ?? 0];
      const t = shift?.id === item.id ? shift.fraction : 1;
      const at = between(start.at, end.at, t);
      const moving = t < 1;
      if (!moving || item.kind === 'bridge') {
        const links = new Set([...start.links, ...end.links]);
        for (const id of links) {
          const land = this.lookup.get(id)!;
          const extension = mix(Number(start.links.includes(id)), Number(end.links.includes(id)), t);
          if (extension > 0.08) {
            const target = between(at, land.at, extension);
            const depth = (at[0] + at[1] + target[0] + target[1]) / 2;
            pieces.push({ depth, draw: () => this.pathBetween(at, target, [1.06, 1.06], land.size, shade(stone, -6)) });
          }
        }
      }
      if (item.kind === 'lift') this.liftFrame(item, at);
      const angle = mix(start.angle ?? 0, end.angle ?? 0, t);
      pieces.push({ depth: at[0] + at[1], draw: () => this.carrier(item, at, angle) });
      if (!moving) {
        this.addHit(item.id, this.project(at), 36, 'land');
        const [x, y] = this.project(at);
        this.addHit(item.id, [x, y - 45 * this.scale], 36, 'control');
      }
    }
    for (const terrace of fixed) {
      const at = terrace.at;
      const host = this.island.stations.find((station) => station.at === terrace.id);
      const sealed = state.seals.includes(terrace.id);
      const open = terrace.id === 'light' && this.island.stations.every((station) => state.seals.includes(station.at) && !needsWork(station, state));
      pieces.push({ depth: at[0] + at[1], draw: () => this.terrace(terrace, lit, open, time) });
      this.addHit(terrace.id, this.project(at), Math.max(40, (terrace.size[0] + terrace.size[1]) * 9 * this.scale), 'land');
      if (host) {
        const npcAt: Point = [at[0] - 0.62, at[1] - 0.14, at[2]];
        pieces.push({ depth: npcAt[0] + npcAt[1] + 0.8, draw: () => this.person(npcAt, false, time, sealed, activeHost === host.at) });
        const [x, y] = this.project(npcAt);
        this.addHit(terrace.id, [x, y - 39 * this.scale], 40, 'actor');
      }
    }
    pieces.push({ depth: hero[0] + hero[1] + 0.92, draw: () => {
      this.person(hero, true, time);
      if (carrying) {
        const [x, y] = this.project(hero);
        this.workGlyph(x + 13 * this.scale, y - 27 * this.scale, 'carry', this.accent, 0.63 * this.scale);
      }
    } });
    pieces.sort((a, b) => a.depth - b.depth).forEach(({ draw }) => draw());
    for (const target of this.hit) if (target.kind === 'control') {
      const item = this.island.mechanisms.find(({ id }) => id === target.id)!;
      this.knob(item, target.point, state.at === item.id || item.controls.includes(state.at), time);
    }
    for (const marker of markers) this.workMarker(marker, state.at === marker.at, time);
    if (reveal && reveal.fraction < 1) {
      const [x, y] = this.project(this.point(reveal.seal, state));
      for (let spark = 0; spark < 8; spark++) {
        const angle = spark * Math.PI / 4;
        const spread = 23 + reveal.fraction * 66;
        this.art.oval(x + Math.cos(angle) * spread, y + Math.sin(angle) * spread * 0.51 - 12,
          3.1 * (1 - reveal.fraction) + 0.2, 2.4 * (1 - reveal.fraction) + 0.2, this.accent);
      }
    }
  }

  private workMarker(marker: WorkMarker, near: boolean, time: number): void {
    const { at: [east, south, height], size: [width, depth] } = this.lookup.get(marker.at)!;
    const s = this.scale;
    const [x, base] = this.project([east + width * 0.26, south + depth * 0.29, height]);
    const completion = marker.state;
    const tint = completion === 'review' ? '#CAC6EE' : completion ? '#BAEDCF' : this.accent;
    const y = base - 56 * s;
    this.art.oval(x, base + 2 * s, 15 * s, 5 * s, '#261D3B66');
    this.art.line('#352941', 4 * s, [x, base], [x, y + 12 * s]);
    if (near && !completion) this.art.oval(x, y, (22 + Math.sin(time * 2) * 2) * s, 22 * s, '#FFE6BA50');
    this.art.oval(x, y, 17 * s, 17 * s, tint);
    this.workGlyph(x, y, marker.kind, '#392B46', s);
    this.addHit(marker.id, [x, y], 33, marker.kind === 'brief' ? 'brief' : 'work');
  }

  private workGlyph(x: number, y: number, kind: WorkMarker['kind'], tint: string, s: number): void {
    const p = (dx: number, dy: number): Pixel => [x + dx * s, y + dy * s];
    if (kind === 'carry') {
      this.art.poly(tint, p(-9, -7), p(9, -7), p(9, 7), p(-9, 7));
      this.art.line('#E8C68D', 1.5 * s, p(-9, -2), p(9, -2));
    } else if (kind === 'sign') {
      this.art.poly(tint, p(-9, -4), p(1, -4), p(1, -8), p(9, 0), p(1, 8), p(1, 4), p(-9, 4));
    } else {
      this.art.line(tint, 2 * s, p(-6, 8), p(-6, -8), p(6, -8), p(6, 8), p(-6, 8));
      this.art.line(tint, 1.6 * s, p(-3, -3), p(3, -3));
      this.art.line(tint, 1.6 * s, p(-3, 1), p(3, 1));
    }
  }

  private addHit(id: string, point: Pixel, radius: number, kind: Hit['kind']): void {
    this.hit.push({ id, point, radius, kind });
  }

  private surface(x: number, z: number, y: number, w: number, d: number): [Point, Point, Point, Point] {
    return [[x - w / 2, z - d / 2, y], [x + w / 2, z - d / 2, y],
      [x + w / 2, z + d / 2, y], [x - w / 2, z + d / 2, y]];
  }

  private box([x, z, y]: Point, w: number, d: number, h: number, top: string, walls = top): void {
    const floor = this.surface(x, z, y, w, d).map(this.project);
    const roof = this.surface(x, z, y + h, w, d).map(this.project);
    this.art.poly(interpolateColor(walls, '#AF7869', 0.32), roof[1], floor[1], floor[2], roof[2]);
    this.art.poly(interpolateColor(walls, '#625575', 0.54), roof[2], floor[2], floor[3], roof[3]);
    this.art.poly(top, ...roof);
  }

  private pathBetween(a: Point, b: Point, from: Terrace['size'], to: Terrace['size'], tone: string): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 0.085) return;
    const advance = (size: Terrace['size']) => 0.5 / Math.max(Math.abs(dx) / (length * size[0]), Math.abs(dz) / (length * size[1]));
    const begin = Math.min(0.37, advance(from) / length);
    const end = Math.max(0.63, 1 - advance(to) / length);
    const raised = Math.abs(a[2] - b[2]) > 0.1;
    const count = raised ? 9 : Math.max(3, Math.ceil(length * 3));
    const half = raised ? 0.42 : 0.36;
    const nx = -dz * half / length, nz = dx * half / length;
    const point = (p: Point, side: number, rise = 0): Pixel => this.project([p[0] + nx * side, p[1] + nz * side, p[2] + rise]);
    for (let step = 0; step < count; step++) {
      const f = mix(begin - 0.025, end + 0.025, step / count);
      const t = mix(begin - 0.025, end + 0.025, (step + 1) / count);
      const left = between(a, b, f), right = between(a, b, t);
      // Stair treads rise in stages across the full visible flight.
      const low: Point = [left[0], left[1], raised ? left[2] : a[2]];
      const high: Point = [right[0], right[1], low[2]];
      const near = dx >= dz ? 1 : -1;
      this.art.poly(shade(tone, -47), point(low, near), point(high, near), point(high, near, -0.15), point(low, near, -0.15));
      this.art.poly(shade(tone, step % 2 ? -6 : 1), point(low, -1), point(high, -1), point(high, 1), point(low, 1));
      this.art.line(shade(tone, -27), 1.25, point(low, -1), point(low, 1));
    }
    if (!raised) {
      const p = between(a, b, begin), q = between(a, b, end);
      for (const side of [-1, 1]) {
        this.art.line(shade(tone, -49), 2.4, point(p, side, 0.12), point(q, side, 0.12));
        for (const i of [0, 0.5, 1]) {
          const at = between(p, q, i);
          this.art.line(shade(tone, -49), 2.2, point(at, side), point(at, side, 0.12));
        }
      }
    }
  }

  private water(time: number): void {
    for (const { at: [x, z, y], size: [w, d], style } of this.island.terraces) {
      const base = y - (style === 'tower' ? 1.6 : y > 1 ? 1.04 : 1.32);
      const [sx, sy] = this.project([x + 0.18, z + 0.33, base]);
      const broad = (w + d) * this.scale;
      for (let layer = 0; layer < 4; layer++) {
        this.art.oval(sx + 14, sy + 15, broad * (19 + layer * 1.7), broad * (4.2 + layer * 0.68), '#13182F10');
      }
      for (let strand = 0; strand < 5; strand++) {
        const span = broad * (9 + (strand % 3) * 2.2);
        const drift = Math.sin(time * 0.51 + strand * 0.8 + x) * 11;
        this.art.line(strand === 2 ? '#F9D5B128' : '#B9D3E326', 1.25,
          [sx - span * 0.70 + drift, sy + 17 + strand * 9], [sx + span + drift, sy + 17 + strand * 9]);
      }
    }
    for (let n = 0; n < 12; n++) {
      const x = (25 + n * 167) % this.width;
      const y = this.height * 0.39 + (n * 71) % (this.height * 0.51);
      const wave = Math.sin(n + time * 0.68);
      this.art.line(n % 3 ? '#B7D0DA1B' : '#F3CEB429', 1.35, [x - 19 - wave * 7, y], [x + 14, y]);
    }
  }

  private trimmed([x, z, y]: Point, w: number, d: number, cut: number): Point[] {
    const l = x - w / 2, r = x + w / 2, b = z - d / 2, f = z + d / 2;
    return [[l + cut, b, y], [r - cut, b, y], [r, b + cut, y], [r, f - cut, y],
      [r - cut, f, y], [l + cut, f, y], [l, f - cut, y], [l, b + cut, y]];
  }

  private layered(top: readonly Point[], bottom: readonly Point[], color: string, shadows: readonly number[]): void {
    for (let i = 2; i < 6; i++) {
      this.art.poly(shade(color, shadows[i - 2]), this.project(top[i]), this.project(bottom[i]),
        this.project(bottom[i + 1]), this.project(top[i + 1]));
    }
  }

  private terrace(terrace: Terrace, lit: boolean, open: boolean, time: number): void {
    const { at: [x, z, y], size: [w, d], style, id } = terrace;
    const [, , water, stone, leaf] = this.island.palette;
    const cut = style === 'quay' ? 0.37 : 0.30;
    const deck = this.trimmed(terrace.at, w, d, cut);
    const rim = this.trimmed([x, z, y - 0.09], w + 0.13, d + 0.13, cut);
    const band = this.trimmed([x, z, y - 0.26], w + 0.03, d + 0.03, cut + 0.05);
    const depth = style === 'tower' ? 1.6 : y > 1 ? 1.04 : id === 'start' ? 0.97 : 1.32;
    const root = this.trimmed([x - 0.16, z + 0.04, y - depth], w * 0.68, d * 0.70, cut * 0.9)
      .map(([px, pz, py], i): Point => [px + (i % 3 - 1) * 0.08, pz - (i % 2) * 0.08, py + (i % 3) * 0.11]);
    const strata = band.map((p, i) => between(p, root[i], [0.53, 0.50, 0.42, 0.63, 0.44, 0.64, 0.40, 0.59][i]));
    this.layered(strata, root, stone, [-76, -90, -104, -85]);
    this.layered(band, strata, stone, [-55, -69, -83, -63]);
    this.layered(rim, band, stone, [-18, -29, -43, -31]);
    this.layered(deck, rim, stone, [7, 5, -13, -1]);
    this.art.poly(shade(stone, 22), ...deck.map(this.project));
    const inner = this.trimmed([x, z, y + 0.004], w - 0.21, d - 0.21, Math.max(0.16, cut - 0.06)).map(this.project);
    this.art.line(shade(stone, 1), 1.55, ...inner, inner[0]);
    const [a, b, c, d0] = this.surface(x, z, y + 0.008, w - 0.23, d - 0.23);
    for (let row = 1; row < 5; row++) {
      const t = row / 5;
      const left = between(a, d0, t), right = between(b, c, t);
      this.art.line(shade(stone, 11), 1.05, this.project(left), this.project(right));
      for (const block of [0.23, 0.66]) {
        const a0 = between(left, right, block + row % 2 * 0.12);
        const b0: Point = [a0[0], a0[1] - (d - 0.23) / 5, a0[2]];
        this.art.line(shade(stone, 11), 1, this.project(a0), this.project(b0));
      }
    }
    this.art.line(shade(stone, 31), 1.7, this.project(deck[7]), this.project(deck[0]), this.project(deck[1]), this.project(deck[2]));
    if (style === 'tower') {
      this.tower([x + 0.40, z - d * 0.25, y], terrace.name, lit, open, time);
      this.tree([x - w * 0.29, z - d * 0.22, y], 0.95, leaf);
    } else if (style === 'house') {
      this.house([x + 0.39, z - d * 0.24, y], id);
      this.tree([x + w * 0.34, z - d * 0.33, y], 0.83, leaf);
    } else if (style === 'market') {
      this.market([x + 0.36, z - d * 0.27, y]);
      this.tree([x + w * 0.36, z + d * 0.22, y], 0.64, leaf);
    } else if (style === 'garden') {
      this.box([x + 0.28, z - 0.59, y], 1.09, 0.73, 0.14, shade(stone, 11), stone);
      this.box([x + 0.28, z - 0.59, y + 0.13], 0.95, 0.59, 0.021, shade(water, 34));
      const [px, py] = this.project([x + 0.35, z - 0.6, y + 0.15]);
      this.art.oval(px, py, 12 * this.scale, 3.5 * this.scale, '#B2DAD7B2');
      this.tree([x + w * 0.32, z - d * 0.31, y], 1.19, leaf);
      this.tree([x + w * 0.41, z + d * 0.18, y], 0.70, shade(leaf, -8));
    } else {
      this.tree([x + w * 0.35, z - d * 0.31, y], id === 'start' ? 0.82 : 0.62, leaf);
      this.lantern([x - w * 0.30, z - d * 0.33, y], 0.50);
    }
    for (const side of [-1, 1]) {
      const bx = x + side * (w / 2 - cut + 0.02);
      this.box([bx, z + d / 2 - 0.13, y], 0.13, 0.13, 0.23, shade(stone, 31), shade(stone, 8));
    }
  }

  private lantern([x, z, y]: Point, height: number): void {
    const [, , , masonry, , gold] = this.island.palette;
    this.box([x, z, y], 0.12, 0.12, height * 0.83, shade(masonry, 16));
    this.box([x, z, y + height * 0.82], 0.153, 0.153, 0.13, '#FFE8AA', gold);
    this.box([x, z, y + height * 0.82 + 0.13], 0.18, 0.18, 0.05, shade(masonry, 18));
    const [px, py] = this.project([x, z, y + height * 0.82 + 0.068]);
    this.art.oval(px, py, 15 * this.scale, 15 * this.scale, '#FFDCA431');
    this.art.oval(px, py, 8 * this.scale, 8 * this.scale, '#FFE3A047');
  }

  private house([x, z, y]: Point, id: string): void {
    const [, , , stone, leaf, glow] = this.island.palette;
    const building = id === 'bakery' ? '#E7A88A' : id === 'chart' ? '#CAD4D7' : shade(stone, 15);
    const roof = id === 'bakery' || id === 'cafe' ? '#BC6B5B' : id === 'chart' ? '#5E7388' : '#76A29A';
    const hall = id === 'library' || id === 'chart';
    const width = hall ? 1.55 : 1.31;
    const depth = hall ? 1.16 : 1.07;
    this.box([x, z, y], width + 0.23, depth + 0.21, 0.12, shade(stone, 29));
    this.box([x, z, y + 0.12], width, depth, 1.02, building, building);
    this.box([x, z, y + 1.10], width + 0.11, depth + 0.12, 0.066, shade(building, 24), building);
    const front = z + depth / 2;
    if (hall) {
      const pillars = [-0.60, -0.25, 0.25, 0.60];
      for (const offset of pillars) {
        this.box([x + offset, front + 0.11, y + 0.12], 0.094, 0.10, 0.87, shade(stone, 31), shade(stone, 16));
        this.box([x + offset, front + 0.11, y + 0.98], 0.159, 0.139, 0.07, shade(stone, 27), stone);
      }
      this.box([x, front + 0.096, y + 1.04], width + 0.09, 0.28, 0.082, shade(stone, 30), stone);
    }
    this.arch([x - 0.16, front + 0.003, y + 0.14], 0.27, 0.71, '#514155', '#F3D9B9');
    this.arch([x + 0.35, front + 0.006, y + 0.58], 0.172, 0.29, glow, shade(building, 25));
    this.arch([x + width / 2 + 0.006, z - 0.11, y + 0.55], 0.20, 0.35, shade(glow, -8), shade(building, 12), true);
    const eaves = depth * 0.5 + 0.09;
    const ridge = y + (hall ? 1.46 : 1.63), lintel = y + 1.17;
    if (id === 'cafe') {
      for (const offset of [-0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48]) {
        this.box([x + offset, front + 0.16, y + 0.83], 0.156, 0.44, 0.067,
          Math.round(offset * 100) % 32 ? '#F4D5AC' : '#B9625B');
      }
    }
    const point = (localX: number, localZ: number, height: number) => this.project([x + localX, z + localZ, height]);
    const edge = width / 2 + 0.13;
    this.art.poly(shade(roof, -25), point(-edge, eaves, lintel), point(edge, eaves, lintel),
      point(edge, 0, ridge), point(-edge, 0, ridge));
    this.art.poly(shade(roof, 14), point(-edge, -eaves, lintel), point(edge, -eaves, lintel),
      point(edge, 0, ridge), point(-edge, 0, ridge));
    this.art.poly(shade(building, -15), point(edge, -eaves, lintel), point(edge, 0, ridge), point(edge, eaves, lintel));
    for (let seam = -3; seam <= 3; seam++) {
      const dx = seam * edge / 3.8;
      this.art.line(shade(roof, 5), 1.2, point(dx, eaves, lintel), point(dx, 0, ridge), point(dx, -eaves, lintel));
    }
    this.art.line(shade(roof, 33), 2, point(-edge, 0, ridge), point(edge, 0, ridge));
    if (!hall) this.box([x - 0.36, z - 0.19, y + 1.42], 0.14, 0.14, 0.30, shade(building, 18), building);
    if (id === 'keeper' || id === 'bakery') this.lantern([x - 0.56, front + 0.20, y], 0.42);
    if (id === 'chart') this.tree([x - 0.66, z - 0.64, y], 1.0, leaf);
  }

  private arch([x, z, y]: Point, w: number, h: number, window: string, rim: string, side = false): void {
    const outline = (wid: number, height: number, base: number) => {
      const pt = (along: number, up: number) => this.project(side ? [x, z + along, y + base + up] : [x + along, z, y + base + up]);
      const curve = Math.min(height * 0.51, wid * 0.64), spring = height - curve;
      const points: Pixel[] = [pt(-wid / 2, 0)];
      for (let i = 0; i <= 12; i++) {
        const angle = Math.PI - i * Math.PI / 12;
        points.push(pt(Math.cos(angle) * wid / 2, spring + Math.sin(angle) * curve));
      }
      points.push(pt(wid / 2, 0));
      return points;
    };
    this.art.poly(rim, ...outline(w + 0.085, h + 0.055, 0));
    this.art.poly(window, ...outline(w, h, 0));
  }

  private drum([x, z, y]: Point, rings: readonly (readonly [level: number, radius: number])[], tone: string, cap = tone, sides = 12): void {
    const rim = ([height, radius]: readonly [number, number], i: number): Pixel => {
      const angle = i * Math.PI * 2 / sides + Math.PI / 12;
      return this.project([x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, y + height]);
    };
    for (let layer = 1; layer < rings.length; layer++) {
      for (let slice = 0; slice < sides; slice++) {
        const angle = ((slice + 0.5) * Math.PI * 2 / sides) + Math.PI / 12;
        if (Math.cos(angle - Math.PI / 4) < 0) continue;
        const light = 9 - Math.sin(angle) * 47;
        this.art.poly(shade(tone, Math.round(light)), rim(rings[layer - 1], slice), rim(rings[layer - 1], slice + 1),
          rim(rings[layer], slice + 1), rim(rings[layer], slice));
      }
    }
    this.art.poly(cap, ...Array.from({ length: sides }, (_, index) => rim(rings[rings.length - 1], index)));
  }

  private market([x, z, y]: Point): void {
    const [, , , stone, leaf, glow] = this.island.palette;
    this.box([x, z, y], 1.48, 0.80, 0.48, shade(stone, 8));
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      this.box([x + side * 0.67, z + front * 0.37, y + 0.40], 0.06, 0.06, 0.74, shade(leaf, 19));
    }
    for (let stripe = -2; stripe <= 2; stripe++) {
      this.box([x + stripe * 0.33, z, y + 1.09], 0.325, 1.02, 0.072,
        stripe % 2 ? shade(stone, 14) : '#BD745F');
    }
    for (const offset of [-0.4, 0.09, 0.46]) {
      const [px, py] = this.project([x + offset, z + 0.18, y + 0.57]);
      this.art.oval(px, py, 7 * this.scale, 8 * this.scale, shade(leaf, 35));
      this.art.oval(px - 2, py - 4, 3 * this.scale, 3 * this.scale, glow);
    }
  }

  private tower([x, z, y]: Point, name: string, lit: boolean, open: boolean, time: number): void {
    const [, , , stone, leaf, glow] = this.island.palette;
    const observatory = name === 'Observatory';
    const library = name === 'Reading lantern';
    const top = observatory ? '#526A91' : library ? '#A36965' : shade(leaf, 12);
    const marble = shade(stone, 23);
    this.box([x, z, y], 1.48, 1.29, 0.13, shade(stone, 31), marble);
    this.box([x, z, y + 0.13], 1.22, 1.08, 0.11, shade(stone, 31), marble);
    this.drum([x, z, y + 0.24], [[0, 0.62], [0.15, 0.56], [1.42, 0.47]], marble, shade(marble, 8));
    this.drum([x, z, y + 1.65], [[0, 0.46], [0.10, 0.64], [0.18, 0.65]], marble, shade(stone, 20));
    this.drum([x, z, y + 1.84], [[0, 0.53], [0.48, 0.52]], lit ? glow : shade(top, -13), shade(top, 8));
    this.drum([x, z, y + 2.30], [[0, 0.63], [0.11, 0.63], [0.20, 0.51],
      [0.43, observatory ? 0.45 : 0.26], [0.58, observatory ? 0.29 : 0.09], [0.68, 0.075]], top, shade(top, 28));
    this.drum([x, z, y + 2.97], [[0, 0.066], [0.16, 0.025]], '#B89B6C', '#F4CF91');
    this.arch([x, z + 0.59, y + 0.24], 0.30, 0.69, open ? shade(glow, -25) : '#534458', shade(marble, 9));
    this.arch([x + 0.49, z + 0.19, y + 1.03], 0.12, 0.28, '#6B6571', shade(marble, 5), true);
    for (const [dx, dz, side] of [[0.17, 0.49, false], [0.48, 0.16, true]] as const) {
      this.arch([x + dx, z + dz, y + 1.87], 0.20, 0.37, lit ? '#FFF0B9' : '#B9C7C9', shade(top, 22), side);
    }
    const [cx, cy] = this.project([x, z + 0.48, y + 2.05]);
    if (lit) {
      const beam = 91 + Math.sin(time * 1.2) * 12;
      this.art.poly('#FFE4AE21', [cx, cy - 8], [cx - beam, cy - 42], [cx - beam - 9, cy + 8], [cx, cy + 11]);
      this.art.poly('#FFEAC93D', [cx, cy - 9], [cx + beam, cy - 28], [cx + beam + 15, cy + 14], [cx, cy + 10]);
      this.art.oval(cx, cy, 29 * this.scale, 26 * this.scale, '#FFE9A627');
      this.art.oval(cx, cy, 14 * this.scale, 14 * this.scale, '#FFDF8858');
      this.art.oval(cx, cy, 6 * this.scale, 6 * this.scale, '#FFF5CB');
    }
    if (open && !lit) this.lantern([x - 0.38, z + 0.67, y], 0.34);
  }

  private tree([x, z, y]: Point, h: number, leaf: string): void {
    const [bx, by] = this.project([x, z, y]);
    const [tx, ty] = this.project([x - 0.01, z, y + h * 0.55]);
    this.art.oval(bx + 11, by + 3, h * 21 * this.scale, h * 5.8 * this.scale, '#3729402F');
    this.art.line('#8C6A57', 2.8 * this.scale, [bx, by], [tx, ty]);
    const k = h * this.scale;
    const points: Pixel[] = [[tx, ty - 35 * k], [tx + 8 * k, ty - 25 * k], [tx + 13 * k, ty - 7 * k],
      [tx + 11 * k, ty + 9 * k], [tx, ty + 14 * k], [tx - 11 * k, ty + 10 * k], [tx - 12 * k, ty - 3 * k], [tx - 7 * k, ty - 23 * k]];
    this.art.poly(shade(leaf, -20), ...points);
    this.art.poly(shade(leaf, 17), points[0], points[1], points[2], [tx + 2 * k, ty + 10 * k], points[6], points[7]);
    this.art.poly(shade(leaf, 29), points[0], [tx + 2 * k, ty + 10 * k], points[6], points[7]);
  }

  private liftFrame(item: Mechanism, at: Point): void {
    const stone = this.island.palette[3];
    const [a, b] = item.stops;
    const from: Point = [at[0] - 0.59, at[1] - 0.38, a.at[2] - 0.56];
    const to: Point = [from[0], from[1], b.at[2] + 0.58];
    this.box(from, 0.13, 0.13, to[2] - from[2], shade(stone, -27), shade(stone, -48));
    this.box([at[0], from[1], to[2]], 1.35, 0.11, 0.09, shade(stone, -15));
    const second: Point = [at[0] + 0.58, from[1], to[2]];
    this.art.line(shade(stone, -55), 2.4, this.project(second), this.project([second[0], second[1], at[2] - 0.18]));
  }

  private carrier(item: Mechanism, [x, z, y]: Point, angle: number): void {
    const [, , , stone, , glow] = this.island.palette;
    if (item.kind === 'ferry') {
      const [px, py] = this.project([x, z, y - 0.45]);
      this.art.oval(px, py + 7, 47 * this.scale, 11 * this.scale, '#161C393B');
      this.art.oval(px, py + 10, 38 * this.scale, 8 * this.scale, '#E1EDF21D');
      const rail = this.trimmed([x, z, y], 1.34, 0.84, 0.25);
      const hull = this.trimmed([x, z, y - 0.25], 1.13, 0.65, 0.23);
      this.layered(rail, hull, '#5C827E', [8, -14, -30, -15]);
      this.art.poly('#C89572', ...rail.map(this.project));
      const inner = this.trimmed([x, z, y + 0.008], 1.21, 0.73, 0.22).map(this.project);
      this.art.line('#F4D7AE', 2.4, ...inner, inner[0]);
      for (const offset of [-0.32, 0.34]) {
        this.art.line('#70545B', 1.5, this.project([x + offset, z - 0.33, y]), this.project([x + offset, z + 0.33, y]));
      }
      this.lantern([x + 0.39, z - 0.16, y], 0.28);
      return;
    }
    if (item.kind === 'bridge') {
      this.drum([x, z, y - 0.42], [[0, 0.40], [0.19, 0.53], [0.39, 0.62]],
        shade(stone, -16), shade(stone, 24), 8);
      this.drum([x, z, y - 0.029], [[0, 0.51], [0.033, 0.51]], '#AF8C68', shade(stone, 20), 8);
    } else {
      this.box([x, z, y - 0.26], 1.28, 1.16, 0.25, shade(stone, 16), shade(stone, 3));
      this.lantern([x + 0.39, z - 0.28, y], 0.24);
    }
    const a: Point = [x - Math.cos(angle) * 0.41, z - Math.sin(angle) * 0.41, y + 0.02];
    const b: Point = [x + Math.cos(angle) * 0.41, z + Math.sin(angle) * 0.41, y + 0.02];
    this.art.line(shade(stone, -47), 5 * this.scale, this.project(a), this.project(b));
    this.art.line(glow, 2.1 * this.scale, this.project(a), this.project(b));
  }

  private knob(item: Mechanism, [x, y]: Pixel, ready: boolean, time: number): void {
    const [, , , , , glow] = this.island.palette;
    const r = this.scale * (ready ? 23 : 21);
    const point = (dx: number, dy: number): Pixel => [x + dx * r, y + dy * r];
    this.art.line('#3A414E', 1.6, point(0, 0.7), [x, y + 37 * this.scale]);
    this.art.oval(x, y + 3, r + 5, r + 5, '#1B17333D');
    if (ready) this.art.oval(x, y, r + 8, r + 8, '#FFD7A53C');
    this.art.oval(x, y, r + 3, r + 3, ready ? '#FFE2AC' : '#D7C7AF');
    this.art.oval(x, y, r, r, '#42334D');
    this.art.oval(x, y - r * 0.10, r * 0.80, r * 0.81, '#594661');
    if (item.kind === 'bridge') this.art.line(glow, 2.5, point(-0.57, 0.08), point(-0.33, -0.38),
      point(0.23, -0.49), point(0.60, -0.06), point(0.41, 0.30), point(0.14, 0.43));
    else if (item.kind === 'lift') this.art.line(glow, 2.5, point(-0.32, -0.23), point(0, -0.59), point(0.32, -0.23),
      point(0, -0.59), point(0, 0.51), point(-0.32, 0.18), point(0, 0.51), point(0.32, 0.18));
    else this.art.line(glow, 2.5, point(-0.33, -0.27), point(-0.63, 0), point(-0.33, 0.27),
      point(-0.63, 0), point(0.63, 0), point(0.33, -0.27), point(0.63, 0), point(0.33, 0.27));
    if (ready) this.art.oval(x, y + r + 8, 2.2 + 0.5 * Math.sin(time * 2), 2.2, glow);
  }

  private person(point: Point, player: boolean, time: number, sealed = false, speaking = false): void {
    const [x, y] = this.project(point);
    const k = this.scale;
    const drift = Math.sin(time * (speaking ? 8 : 2)) * 2.0 * k;
    const p = (a: number, b: number): Pixel => [x + a * k, y + b * k + drift];
    this.art.oval(x + 3 * k, y + 3 * k, 14 * k, 5 * k, '#40334159');
    this.art.poly(player ? '#B55E47' : '#516B71', p(-8, -27), p(6, -30), p(12, -6), p(3, 1), p(-5, -2), p(-11, -3));
    this.art.poly(player ? '#E9A66C' : '#83B2A7', p(-8, -27), p(1, -28), p(-3, -5), p(-10, -3));
    this.art.oval(...p(1, -36), 9 * k, 10 * k, player ? '#E9B48B' : '#B7846F');
    this.art.poly(player ? '#36525E' : '#514353', p(-9, -37), p(-8, -45), p(4, -49), p(11, -41), p(5, -36), p(1, -42));
    this.art.oval(...p(5, -36), 1.35 * k, 1.35 * k, '#372E3E');
    if (player) {
      this.art.line('#F8DA9D', 2.2 * k, p(-5, -24), p(5, -25));
      this.art.oval(...p(-11, -12), 3.3 * k, 4.1 * k, '#FFDF8D');
    } else if (!sealed) {
      const [px, py] = p(0, -59);
      this.art.poly(this.accent, [px - 7 * k, py], [px, py - 4.5 * k], [px + 7 * k, py], [px, py + 4.5 * k]);
    }
  }
}
