import { Graphics } from 'cc';
import type { Node } from 'cc';
import type { Island, IslandState, Mechanism, Point, Terrace } from '../domain/voyage';
import { color, frame } from './draw';

type Pixel = readonly [x: number, y: number];
type Projection = (point: Point) => Pixel;
export interface ShiftArt { id: string; old: number; next: number; fraction: number }
export interface RevealArt { seal: string; fraction: number }
export interface Hit { id: string; point: Pixel; radius: number; kind: 'land' | 'control' | 'actor' }
type DrawItem = { depth: number; draw(): void };

const baseProjection: Projection = ([x, z, y]) => [(x - z) * 65, (x + z) * 34 - y * 78];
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
  rect(x: number, y: number, w: number, h: number, tint: string): void {
    const g = this.pen;
    g.fillColor = color(tint);
    g.rect(x - this.w / 2, this.h / 2 - y - h, w, h);
    g.fill();
  }
}

export class IslandArt {
  readonly root: Node;
  readonly hit: Hit[] = [];
  readonly project: Projection;
  private readonly art: CanvasPen;
  private readonly background: CanvasPen;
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
    this.background = new CanvasPen(this.root, 'Sky and tidal water', width, height);
    this.art = new CanvasPen(this.root, 'Terraces, paths and characters', width, height);
    const bounds = island.terraces.flatMap(({ id, at: [x, z, y], size: [w, d], style }, index) => {
      this.lookup.set(id, island.terraces[index]);
      return [baseProjection([x - w / 2, z + d / 2, y]), baseProjection([x + w / 2, z - d / 2, y]),
        baseProjection([x, z, y + (style === 'tower' ? 2.65 : style === 'house' ? 1.48 : 0.8)]),
        baseProjection([x, z, y - 1.35])];
    });
    const xs = bounds.map(([x]) => x), ys = bounds.map(([, y]) => y);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    this.scale = Math.min((width - 82) / (xmax - xmin), (height - 147) / (ymax - ymin), 1.16);
    this.project = (point) => {
      const [x, y] = baseProjection(point);
      return [width / 2 + (x - (xmin + xmax) / 2) * this.scale,
        height * 0.51 + (y - (ymin + ymax) / 2) * this.scale];
    };
    this.paintOcean();
  }

  point(id: string, state: IslandState): Point {
    const place = this.lookup.get(id);
    if (place) return place.at;
    const mechanism = this.island.mechanisms.find((item) => item.id === id)!;
    return mechanism.stops[state.stops[id] ?? 0].at;
  }

  draw(state: IslandState, hero: Point, time: number, shift?: ShiftArt, lit = false, activeHost?: string, reveal?: RevealArt): void {
    this.art.pen.clear();
    this.hit.length = 0;
    const pieces: DrawItem[] = [];
    const [, mist, water, stone] = this.island.palette;
    const fixed = this.island.terraces;
    for (let n = 0; n < 18; n++) {
      const x = (52 + n * 159) % this.width;
      const y = this.height * 0.53 + (n * 47) % (this.height * 0.42);
      const wave = Math.sin(n + time * 0.64);
      this.art.line(shade(water, 9 + (n % 3) * 5), 1.2, [x - 19 - wave * 7, y], [x + 15, y]);
    }
    for (const terrace of fixed) {
      const [x, z, y] = terrace.at;
      const [sx, sy] = this.project([x, z + 0.2, Math.min(-0.92, y - 1.1)]);
      const [w, d] = terrace.size;
      this.art.oval(sx + 10, sy + 18, (w + d) * 27 * this.scale, (w + d) * 7 * this.scale, shade(water, -10));
      this.art.oval(sx - 7, sy + 12, (w + d) * 29 * this.scale, (w + d) * 8.5 * this.scale, shade(water, 5));
      for (const strip of [1, 2, 3, 4]) {
        const span = (38 - strip * 6) * this.scale;
        const ripple = Math.sin(time + strip + x) * 5;
        this.art.line(shade(water, 15 - strip), 1.3, [sx - span + ripple, sy + 16 + strip * 8],
          [sx + span + ripple, sy + 16 + strip * 8]);
      }
    }
    for (const { ends: [a, b], seal } of this.island.passages) {
      const from = this.lookup.get(a)!, to = this.lookup.get(b)!;
      const open = !seal || state.seals.includes(seal);
      if (open) {
        const fraction = reveal && seal === reveal.seal ? reveal.fraction : 1;
        if (fraction > 0.07) this.pathBetween(from.at, between(from.at, to.at, fraction), from.size,
          fraction < 1 ? [0.2, 0.2] : to.size, stone);
      }
      else {
        const [sx, sy] = this.project(between(from.at, to.at, 0.51));
        this.art.oval(sx, sy + 9, 24 * this.scale, 8 * this.scale, shade(water, -8));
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
          if (extension > 0.08) this.pathBetween(at, between(at, land.at, extension), [1.06, 1.06], land.size, shade(stone, -16));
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
      const open = terrace.id === 'light' && this.island.stations.every(({ at }) => state.seals.includes(at));
      pieces.push({ depth: at[0] + at[1], draw: () => this.terrace(terrace, lit, open, time) });
      this.addHit(terrace.id, this.project(at), Math.max(40, (terrace.size[0] + terrace.size[1]) * 9 * this.scale), 'land');
      if (host) {
        const npcAt: Point = [at[0] - 0.62, at[1] - 0.14, at[2]];
        pieces.push({ depth: npcAt[0] + npcAt[1] + 0.8, draw: () => this.person(npcAt, false, time, sealed, activeHost === host.at) });
        const [x, y] = this.project(npcAt);
        this.addHit(terrace.id, [x, y - 39 * this.scale], 40, 'actor');
      }
    }
    pieces.push({ depth: hero[0] + hero[1] + 0.92, draw: () => this.person(hero, true, time) });
    pieces.sort((a, b) => a.depth - b.depth).forEach(({ draw }) => draw());
    for (const target of this.hit) if (target.kind === 'control') {
      const item = this.island.mechanisms.find(({ id }) => id === target.id)!;
      this.knob(item, target.point, state.at === item.id || item.controls.includes(state.at), time);
    }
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

  private addHit(id: string, point: Pixel, radius: number, kind: Hit['kind']): void {
    this.hit.push({ id, point, radius, kind });
  }

  private paintOcean(): void {
    const [sky, mist, water, , , sun] = this.island.palette;
    const art = this.background;
    const height = this.height;
    for (let i = 0; i < 88; i++) {
      const t = i / 87;
      const tint = t < 0.50 ? interpolateColor(sky, mist, t * 2)
        : interpolateColor(shade(mist, -8), water, (t - 0.5) * 2);
      art.rect(0, i * height / 88, this.width, height / 88 + 1, tint);
    }
    const moon: Pixel = [this.width * 0.76, height * 0.18];
    const size = this.width * 0.075;
    art.oval(moon[0], moon[1], size * 1.32, size * 1.32, interpolateColor(sky, mist, 0.52));
    art.oval(moon[0], moon[1], size, size, shade(sun, -5));
    art.line(shade(sun, -37), 1.25, [moon[0] - size * 0.75, moon[1] + size * 0.35], [moon[0] + size * 0.82, moon[1] + size * 0.35]);
    for (let n = 0; n < 32; n++) {
      const x = (18 + n * 127) % this.width, y = 13 + (n * 41) % (height * 0.34);
      if (Math.hypot(x - moon[0], y - moon[1]) < size * 1.4) continue;
      art.oval(x, y, n % 6 === 0 ? 2.5 : 1.15, n % 6 === 0 ? 2.5 : 1.15, interpolateColor(sky, sun, n % 6 === 0 ? 0.75 : 0.44));
    }
    for (let band = 0; band < 3; band++) {
      const y = height * (0.31 + band * 0.075);
      const points: Pixel[] = [[0, y + 22]];
      for (let x = 0; x <= this.width + 13; x += 13) {
        points.push([x, y - Math.pow(Math.sin(x / (54 + band * 22) + band), 2) * height * 0.081
          - Math.sin(x / 113 + 1.4 * band) * height * 0.037]);
      }
      points.push([this.width, y + height * 0.10], [0, y + height * 0.10]);
      art.poly(interpolateColor(mist, water, 0.1 + band * 0.23), ...points);
    }
    for (let i = 0; i < 7; i++) {
      const x = 42 + (i * 137) % this.width;
      const y = height * (0.28 + (i * 19 % 17) / 115);
      art.line(interpolateColor(sky, mist, 0.7), 1.2, [x - 29, y], [x + 22, y]);
      art.line(interpolateColor(sky, mist, 0.67), 1.1, [x - 14, y + 7], [x + 40, y + 7]);
    }
    for (let i = 0; i < 14; i++) {
      const x = (109 + i * 149) % this.width;
      const y = height * (0.44 + i * 0.037);
      const span = 28 + (i * 17) % 59;
      art.line(interpolateColor(mist, water, 0.68 + i * 0.009), 1.25, [x - span, y], [x + span, y]);
      art.line(interpolateColor(mist, water, 0.76), 1, [x - span * 0.2, y + 7], [x + span * 0.58, y + 7]);
    }
  }

  private surface(x: number, z: number, y: number, w: number, d: number): [Point, Point, Point, Point] {
    return [[x - w / 2, z - d / 2, y], [x + w / 2, z - d / 2, y],
      [x + w / 2, z + d / 2, y], [x - w / 2, z + d / 2, y]];
  }

  private box([x, z, y]: Point, w: number, d: number, h: number, top: string, walls = top): void {
    const floor = this.surface(x, z, y, w, d).map(this.project);
    const roof = this.surface(x, z, y + h, w, d).map(this.project);
    this.art.poly(shade(walls, -33), roof[1], floor[1], floor[2], roof[2]);
    this.art.poly(shade(walls, -58), roof[2], floor[2], floor[3], roof[3]);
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

  private terrace(terrace: Terrace, lit: boolean, open: boolean, time: number): void {
    const { at: [x, z, y], size: [w, d], style, id } = terrace;
    const [, , water, stone, leaf] = this.island.palette;
    const dark = shade(stone, -51);
    const floor = this.surface(x, z, y - 0.18, w, d);
    const shore = this.surface(x, z, y - (y > 0.8 ? 0.97 : 1.08), w * 0.69, d * 0.71);
    const points = floor.map(this.project), lower = shore.map(this.project);
    this.art.poly(shade(stone, -68), points[1], lower[1], lower[2], points[2]);
    this.art.poly(shade(stone, -92), points[2], lower[2], lower[3], points[3]);
    this.art.poly(shade(stone, -76), points[2], lower[2], lower[3], this.project(between(floor[3], shore[3], 0.67)));
    this.art.poly(shade(stone, -45), points[1], this.project(between(floor[1], shore[1], 0.45)),
      this.project(between(floor[2], shore[2], 0.33)), points[2]);
    this.box([x, z, y - 0.23], w + 0.10, d + 0.10, 0.23, stone);
    this.box([x, z, y - 0.042], w, d, 0.042, shade(stone, 12));
    const skirting = this.surface(x, z, y + 0.001, w - 0.21, d - 0.21).map(this.project);
    this.art.line(shade(stone, -20), 1.5, ...skirting, skirting[0]);
    for (const offset of [-0.78, -0.23, 0.32, 0.87]) {
      this.art.line(shade(stone, -12), 1, this.project([x - w / 2 + 0.14, z + offset, y + 0.002]),
        this.project([x + w / 2 - 0.14, z + offset, y + 0.002]));
    }
    this.art.oval(...this.project([x + 0.38, z - d * 0.26, y]), 26 * this.scale, 10 * this.scale, shade(stone, -17));
    if (style === 'tower') this.tower([x + 0.32, z - d * 0.30, y], lit, open, time);
    if (style === 'house') this.house([x + 0.36, z - d * 0.28, y], id);
    if (style === 'market') this.market([x + 0.28, z - d * 0.25, y]);
    if (style === 'garden') {
      this.box([x + 0.20, z - 0.51, y], 0.91, 0.62, 0.13, shade(water, 17), dark);
      this.box([x + 0.20, z - 0.51, y + 0.12], 0.80, 0.51, 0.021, shade(water, 43));
      const [px, py] = this.project([x + 0.27, z - 0.6, y + 0.14]);
      this.art.oval(px, py, 7 * this.scale, 2.7 * this.scale, shade(water, 70));
      this.tree([x + w * 0.29, z - d * 0.27, y], 1.15, leaf);
      this.tree([x + w * 0.40, z + d * 0.21, y], 0.58, shade(leaf, -8));
    } else if (style !== 'tower') {
      this.tree([x + w * 0.38, z - d * 0.33, y], style === 'quay' ? 0.65 : 0.9, leaf);
    }
    for (const side of [-1, 1]) {
      const bx = x + side * (w / 2 - 0.18);
      this.box([bx, z + d / 2 - 0.18, y], 0.11, 0.11, 0.21, shade(stone, 13), shade(stone, -19));
    }
    if (id === 'start') {
      const [px, py] = this.project([x, z + 0.68, y]);
      this.art.line(shade(water, 20), 3, [px - 9, py + 3], [px, py - 3], [px + 9, py + 3]);
    }
  }

  private house([x, z, y]: Point, id: string): void {
    const [, , , stone, leaf, glow] = this.island.palette;
    const bricks = id === 'bakery' ? '#C48B70' : shade(stone, -1);
    this.box([x, z, y], 1.41, 1.14, 0.13, shade(stone, 18));
    this.box([x, z, y + 0.13], 1.22, 1.03, 0.91, shade(bricks, 10), bricks);
    this.box([x, z, y + 0.96], 1.39, 1.16, 0.14, shade(leaf, 28), shade(leaf, -5));
    this.box([x - 0.27, z - 0.17, y + 1.10], 0.50, 0.46, 0.15, shade(stone, 11), bricks);
    this.box([x - 0.37, z - 0.28, y + 1.25], 0.12, 0.12, 0.23, '#DFAC8C', '#AE7861');
    const [a, b] = this.project([x - 0.17, z + 0.53, y + 0.43]);
    this.arch(a, b, 13, 43, '#533B3C');
    const [c, d] = this.project([x + 0.35, z + 0.53, y + 0.61]);
    this.arch(c, d, 10, 22, glow);
    this.art.line(shade(bricks, -27), 2, [c - 6 * this.scale, d + 3 * this.scale], [c + 7 * this.scale, d + 10 * this.scale]);
    const [ex, ey] = this.project([x + 0.62, z - 0.13, y + 0.66]);
    this.art.poly(shade(glow, -4), [ex, ey], [ex + 11 * this.scale, ey - 6 * this.scale],
      [ex + 11 * this.scale, ey + 11 * this.scale], [ex, ey + 16 * this.scale]);
  }

  private arch(x: number, y: number, w: number, h: number, tint: string): void {
    w *= this.scale;
    h *= this.scale;
    const points: Pixel[] = [[x - w / 2, y + h / 2], [x - w / 2, y - h * 0.26]];
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI + i * Math.PI / 10;
      points.push([x + Math.cos(angle) * w / 2, y + Math.sin(angle) * h * 0.32 - h * 0.26]);
    }
    this.art.poly(tint, ...points, [x + w / 2, y + h / 2 + w * 0.42]);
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

  private tower([x, z, y]: Point, lit: boolean, open: boolean, time: number): void {
    const [, , , stone, leaf, glow] = this.island.palette;
    this.box([x, z, y], 1.45, 1.24, 0.18, shade(stone, 19));
    this.box([x, z, y + 0.18], 1.02, 0.91, 1.53, shade(stone, 6));
    this.box([x, z, y + 1.64], 1.28, 1.145, 0.18, shade(stone, 20));
    this.box([x, z, y + 1.82], 0.93, 0.83, 0.58, lit ? glow : shade(leaf, 21), lit ? shade(glow, 21) : shade(leaf, -4));
    this.box([x, z, y + 2.40], 1.11, 1.0, 0.11, shade(leaf, 19));
    this.box([x, z, y + 2.51], 0.54, 0.50, 0.16, shade(stone, 20));
    const [dx, dy] = this.project([x, z + 0.47, y + 0.47]);
    this.arch(dx, dy, 20, 45, open ? shade(glow, -24) : '#514A54');
    const [cx, cy] = this.project([x, z + 0.43, y + 2.13]);
    if (lit) {
      const width = 63 + Math.sin(time * 1.3) * 12;
      this.art.poly('#FBE0A64D', [cx - width, cy - 27], [cx + width, cy - 31],
        [cx + width * 0.70, cy + 27], [cx - width * 0.73, cy + 28]);
      this.art.oval(cx, cy, 15 * this.scale, 15 * this.scale, '#FFF3C8');
    } else {
      this.art.oval(cx, cy, 6 * this.scale, 8 * this.scale, open ? glow : shade(leaf, -20));
    }
  }

  private tree([x, z, y]: Point, h: number, leaf: string): void {
    const [bx, by] = this.project([x, z, y]);
    const [tx, ty] = this.project([x + 0.05, z, y + h * 0.70]);
    this.art.oval(bx + 6, by + 3, h * 17 * this.scale, h * 7 * this.scale, '#392D551E');
    this.art.line('#786354', 3 * this.scale, [bx, by], [tx, ty]);
    const radius = 21 * h * this.scale;
    this.art.poly(shade(leaf, -22), [tx - radius * 0.71, ty + radius * 0.51], [tx - radius, ty - radius * 0.25],
      [tx, ty - radius * 1.15], [tx + radius * 0.80, ty - radius * 0.46], [tx + radius, ty + radius * 0.1], [tx, ty + radius]);
    this.art.poly(shade(leaf, 22), [tx - radius, ty - radius * 0.25], [tx, ty - radius * 1.15],
      [tx + radius * 0.80, ty - radius * 0.46], [tx - radius * 0.11, ty + radius * 0.14]);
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
    const [, , water, stone, , glow] = this.island.palette;
    if (item.kind === 'ferry') {
      const [px, py] = this.project([x, z, y - 0.45]);
      this.art.oval(px, py + 7, 48 * this.scale, 13 * this.scale, shade(water, -11));
      this.art.oval(px, py + 7, 44 * this.scale, 8 * this.scale, shade(water, 8));
      this.box([x, z, y - 0.36], 1.03, 0.70, 0.31, '#B28162', '#88544C');
      this.box([x, z, y - 0.09], 1.23, 0.84, 0.10, shade(stone, 16), '#AC755A');
      return;
    }
    this.box([x, z, y - 0.29], item.kind === 'lift' ? 1.25 : 1.12, 1.12, 0.29,
      shade(stone, 13), shade(stone, -13));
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
    this.art.oval(x, y, r + 3, r + 3, ready ? '#F7D097' : '#8B9895');
    this.art.oval(x, y, r, r, '#344855');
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
