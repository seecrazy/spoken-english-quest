import { TILE_METRES as M } from '../../domain/mission/first-person';
import type { Box, WalkingGrid } from '../../domain/mission/maps';
import { ART } from './forms';
import type { Point3 } from './forms';
import { SolidMesh } from './meshes';

export type Footing = 'wood' | 'metal' | 'grass' | 'stone';
interface Venue {
  wall: string; trim: string; floor: string; furnishing: string; haze: string; footing: Footing; open?: boolean;
}
export const venues: Record<string, Venue> = {
  cafe: { wall: '#DFBE99', trim: '#396A58', floor: '#B78A64', furnishing: '#48725C', haze: '#7D9C9C', footing: 'wood' },
  restaurant: { wall: '#D8A27C', trim: '#5C2F31', floor: '#A86951', furnishing: '#8B453C', haze: '#A48B7F', footing: 'wood' },
  hotel: { wall: '#E2CAA3', trim: '#5F5263', floor: '#CAB498', furnishing: '#594D63', haze: '#9B8A93', footing: 'stone' },
  airport: { wall: '#9FBFC7', trim: '#294858', floor: '#96AEB6', furnishing: '#416674', haze: '#8DAAB6', footing: 'metal' },
  clinic: { wall: '#DCE5CB', trim: '#446A67', floor: '#ABBCA8', furnishing: '#5B8D80', haze: '#A0BBB4', footing: 'stone' },
  shop: { wall: '#D4DDB3', trim: '#3B6061', floor: '#9DAF9A', furnishing: '#3A626C', haze: '#93ABA5', footing: 'stone' },
  market: { wall: '#D3AA89', trim: '#426351', floor: '#A39679', furnishing: '#936448', haze: '#A9BAB1', footing: 'grass', open: true },
  street: { wall: '#C69573', trim: '#526C5B', floor: '#B0A38C', furnishing: '#8E674E', haze: '#A6BFBB', footing: 'grass', open: true },
  mall: { wall: '#A4ABB5', trim: '#42496B', floor: '#C8CAC4', furnishing: '#425775', haze: '#97ABBF', footing: 'stone' },
  campus: { wall: '#DBCC9B', trim: '#355C54', floor: '#B29167', furnishing: '#8F684B', haze: '#A5ACA0', footing: 'wood' },
  home: { wall: '#DFB8A1', trim: '#6E4E5E', floor: '#AF8265', furnishing: '#95645D', haze: '#AE9DA9', footing: 'wood' },
  meeting: { wall: '#CCD0AC', trim: '#3D5950', floor: '#998572', furnishing: '#805F46', haze: '#99A69A', footing: 'wood' },
  office: { wall: '#BDCDC4', trim: '#3F5962', floor: '#849C9C', furnishing: '#566D7B', haze: '#99AFB1', footing: 'metal' },
  music: { wall: '#C7A5A9', trim: '#473951', floor: '#AA858E', furnishing: '#674659', haze: '#AA95AF', footing: 'wood' },
};

const U = ART.unit;
const paper = '#E5D1AB', wood = '#8D654D', brass = '#BD9868', metal = '#364744';
const glass = '#8BA8A5', soil = '#574936', lamp = '#F7DEA4';

function espressoMachine(mesh: SolidMesh, x: number, y: number, z: number): void {
  mesh.bevel([x, y + 0.036, z], [U * 2.4, 0.072, U * 1.43], metal);
  mesh.bevel([x, y + 0.151, z - 0.12], [U * 2.34, 0.225, U * 0.73], '#677773');
  mesh.bevel([x, y + 0.298, z - 0.012], [U * 2.56, 0.11, U * 1.35], '#D7AB7B');
  mesh.bevel([x, y + 0.306, z + 0.186], [U * 2.15, 0.059, 0.054], '#987B61', ART.join);
  for (const side of [-1, 1]) {
    const group = x + side * 0.193;
    mesh.cylinder([group, y + 0.227, z + 0.095], [0.134, 0.073, 0.134], metal);
    mesh.span([group, y + 0.221, z + 0.122], [group + side * 0.032, y + 0.215, z + 0.273],
      [[0, 0.036, 0.037], [1, 0.047, 0.046]], '#6A493A', 8);
  }
}

function casework(mesh: SolidMesh, x: number, z: number, w: number, d: number, theme: string, venue: Venue): void {
  const height = ART.counter, plinth = U * 0.26, top = U * 0.28;
  mesh.box([x, plinth / 2, z - 0.04], [w - 0.14, plinth, d - 0.13], metal);
  mesh.bevel([x, (height - top + plinth) / 2, z], [w - 0.09, height - top - plinth, d - 0.06], venue.furnishing);
  mesh.bevel([x, height - top / 2, z], [w + 0.054, top, d + 0.079], theme === 'office' ? wood : paper);
  const bays = Math.max(1, Math.round(w / (M * 1.3)));
  for (let i = 0; i < bays; i++) {
    const bodyWidth = (w - U * 0.38) / bays;
    const center = x - w / 2 + U * 0.19 + (i + 0.5) * bodyWidth;
    mesh.bevel([center, 0.51, z + d / 2 - U * 0.045], [bodyWidth - U * 0.08, U * 1.92, U * 0.16],
      venue.trim, ART.join);
  }
}

function table(mesh: SolidMesh, x: number, z: number, w: number, d: number, venue: Venue): number {
  const height = U * 2.24, top = U * 0.23, foot = U * 0.19;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const px = x + a * (w * 0.5 - U * 0.39), pz = z + b * (d * 0.5 - U * 0.45);
    mesh.loft([px, 0, pz], [[0, foot, foot], [height * 0.18, foot, foot],
      [height - top + 0.012, U * 0.32, U * 0.32]], venue.trim, 'block');
  }
  mesh.box([x, height - top - U * 0.12, z], [w - U * 0.49, U * 0.3, d - U * 0.55], venue.trim);
  mesh.bevel([x, height - top / 2, z], [w, top, d], wood);
  return height;
}

function chairs(mesh: SolidMesh, x: number, z: number, w: number, d: number, trim: string): void {
  for (const side of [-1, 1]) for (const column of [-1, 1]) {
    const sx = x + column * w * 0.22, sz = z + side * (d / 2 - 0.24);
    for (const dx of [-0.146, 0.146]) for (const dz of [-0.14, 0.14])
      mesh.box([sx + dx, 0.199, sz + dz], [0.049, 0.40, 0.052], trim);
    mesh.bevel([sx, 0.414, sz], [0.389, 0.068, 0.383], wood, ART.join);
    for (const dx of [-0.14, 0.14]) mesh.box([sx + dx, 0.61, sz + side * 0.16], [0.050, 0.38, 0.052], trim);
    mesh.bevel([sx, 0.772, sz + side * 0.16], [0.38, 0.104, 0.065], wood, ART.join);
  }
}

function cafeService(mesh: SolidMesh, x: number, z: number, w: number, venue: Venue): void {
  const tray = x + w * 0.22;
  mesh.bevel([tray, ART.counter + 0.019, z], [0.96, 0.038, 0.43], wood, ART.join);
  for (const step of [0, 1, 2]) {
    const cup = tray - 0.28 + step * 0.26;
    mesh.cylinder([cup, ART.counter + 0.076, z], [0.14, 0.11, 0.143], paper);
    mesh.rim([cup, ART.counter + 0.138, z], 0.151, 0.101, 0.024, '#D8C5A2', 10);
  }
  const grinder = x - w * 0.13;
  mesh.bevel([grinder, ART.counter + 0.119, z], [0.264, 0.238, 0.285], venue.trim, ART.join);
  mesh.loft([grinder, ART.counter + 0.227, z], [[0, 0.128, 0.128], [0.15, 0.229, 0.229], [0.17, 0.21, 0.21]], '#A4896F');
  mesh.cylinder([grinder, ART.counter + 0.409, z], [0.232, 0.026, 0.232], metal);
  mesh.bevel([grinder - 0.32, ART.counter + 0.075, z], [0.20, 0.15, 0.19], '#CAC1A2', ART.join);
}

function shelving(mesh: SolidMesh, x: number, z: number, w: number, d: number, theme: string, venue: Venue): void {
  const height = U * (theme === 'shop' ? 4.25 : 3.72), depth = Math.min(d, U * 2.2);
  mesh.bevel([x, U * 0.103, z], [w, U * 0.206, depth], venue.trim, ART.join);
  mesh.box([x, height / 2, z - depth / 2 + ART.join], [w - U * 0.12, height, U * 0.13], venue.trim);
  const sections = Math.max(1, Math.ceil(w / (M * 1.1)));
  for (let section = 0; section <= sections; section++) {
    const px = x + (section / sections - 0.5) * (w - U * 0.19);
    mesh.bevel([px, height / 2, z], [U * 0.21, height, depth], venue.furnishing, ART.join);
  }
  for (let i = 0; i < 4; i++) {
    const y = U * 0.21 + i * (height - U * 0.26) / 3;
    mesh.bevel([x, y, z], [w, U * 0.16, depth], wood, ART.join);
    if (i === 3) continue;
    for (let section = 0; section < sections; section++) {
      const middle = x + ((section + 0.5) / sections - 0.5) * w;
      const group = Math.min(0.66, w / sections * 0.7);
      mesh.bevel([middle - group * 0.23, y + 0.17, z - 0.048], [group * 0.4, 0.286, 0.238], i % 2 ? '#A8765B' : '#A9A781', ART.join);
      mesh.bevel([middle + group * 0.22, y + 0.20, z - 0.07], [group * 0.31, 0.345, 0.22], i % 2 ? '#D7C39E' : '#79978B', ART.join);
    }
  }
}

function masonry(mesh: SolidMesh, x: number, z: number, w: number, d: number, rows: number, color: string, side = false): void {
  const joints = U * 0.027;
  const run = side ? d : w, depth = side ? w : d;
  for (let row = 0; row < rows; row++) {
    for (let left = -run / 2 - row % 2 * M / 2; left < run / 2; left += M) {
      const start = Math.max(-run / 2, left), end = Math.min(run / 2, left + M);
      if (end - start <= joints) continue;
      const offset = (start + end) / 2, length = end - start - joints, y = (row + 0.5) * U;
      mesh.bevel(side ? [x, y, z + offset] : [x + offset, y, z],
        side ? [depth, U - joints, length] : [length, U - joints, depth], color, ART.join);
    }
  }
  mesh.bevel([x, rows * U + 0.074, z], [w + U * 0.22, 0.148, d + U * 0.28], paper);
}

function streetFront(mesh: SolidMesh, x: number, z: number, w: number, d: number, venue: Venue, index: number): void {
  const face = z + d / 2, height = U * 8;
  mesh.bevel([x, height / 2, z], [w, height, d], venue.wall);
  masonry(mesh, x, face + 0.014, w, U * 0.18, 2, '#A18770');
  for (const side of [-1, 1]) {
    masonry(mesh, x + side * w / 2, z - U * 0.18, U * 0.22, d - U * 0.48, 2, '#A18770', true);
    mesh.bevel([x + side * (w / 2 - U * 0.07), height / 2, face - U * 0.31],
      [U * 0.21, height, U * 0.24], venue.trim, ART.join);
  }
  mesh.bevel([x, height - U * 0.1, z], [w + U * 0.48, U * 0.37, d + U * 0.48], venue.trim);
  const count = Math.max(1, Math.floor(w / (M * 1.06)));
  for (let i = 0; i < count; i++) {
    const px = x + ((i + 0.5) / count - 0.5) * w;
    windowFrame(mesh, px, U * 3.0, face - 0.012, Math.min(w / count * 0.75, M), U * 3.2, venue.trim);
  }
  mesh.bevel([x, U * 6.92, face + U * 0.6], [w * 0.8, U * 0.37, U * 1.35], index % 2 ? '#5E7476' : '#8E5141');
  for (const side of [-1, 1]) mesh.span([x + side * w * 0.31, U * 5.85, face],
    [x + side * w * 0.31, U * 6.78, face + U * 1.08], [[0, 0.047, 0.05], [1, 0.047, 0.05]], metal, 6);
}

function furniture(mesh: SolidMesh, block: Box, theme: string, venue: Venue, index: number): void {
  const x = (block.x + (block.w - 1) / 2) * M, z = (block.y + (block.h - 1) / 2) * M;
  const w = block.w * M - U * 0.48, d = block.h * M - U * 0.48;
  if (theme === 'street') {
    streetFront(mesh, x, z, w, d, venue, index);
    return;
  }
  if ((theme === 'cafe' || theme === 'airport') && block.w > 5) {
    const back = block.h > 1;
    const counterZ = back ? z - d * 0.32 : z;
    casework(mesh, x, counterZ, w, U * (back ? 2.1 : 2.54), theme, venue);
    if (theme === 'cafe' && !back) espressoMachine(mesh, x - w * 0.26, ART.counter, counterZ + 0.01);
    if (theme === 'cafe' && back) cafeService(mesh, x, counterZ, w, venue);
    return;
  }
  if (theme === 'shop' || theme === 'clinic' || theme === 'campus') {
    if (block.w < 6) shelving(mesh, x, z, w, d, theme, venue);
    else casework(mesh, x, z, w, U * 2.6, theme, venue);
    return;
  }
  if (['cafe', 'restaurant', 'home', 'office', 'meeting', 'music'].includes(theme) && block.w <= 4) {
    const furnished = d > 2 && theme !== 'home' && theme !== 'music';
    const y = table(mesh, x, z, w, furnished ? d * 0.58 : d, venue);
    if (furnished) chairs(mesh, x, z, w, d, venue.trim);
    if (theme === 'restaurant') {
      for (const side of [-1, 1]) {
        mesh.rim([x + side * w * 0.23, y + 0.012, z], 0.244, 0.172, 0.017, '#E8DABC', 14);
        mesh.cylinder([x + side * w * 0.23, y + 0.005, z], [0.223, 0.01, 0.223], '#CDBFA3');
      }
    } else if (theme !== 'music') {
      mesh.bevel([x - w * 0.18, y + 0.026, z], [0.30, 0.052, 0.225], '#B38F63', ART.join, 12);
      mesh.box([x - w * 0.18, y + 0.054, z], [0.252, 0.009, 0.184], paper, 12);
    }
    return;
  }
  casework(mesh, x, z, w, Math.min(d, U * 3.1), theme, venue);
  if (theme === 'market') {
    for (const side of [-1, 1]) {
      mesh.bevel([x + side * w * 0.24, ART.counter + 0.082, z], [w * 0.37, 0.164, U * 1.22], wood, ART.join);
      for (let i = 0; i < 3; i++) mesh.loft([x + side * w * 0.24 + (i - 1) * 0.192, ART.counter + 0.15, z],
        [[0, 0.134, 0.138], [0.032, 0.172, 0.163], [0.129, 0.161, 0.162], [0.168, 0.083, 0.087]],
        side < 0 ? '#A65C48' : '#8D9957', 'ellipse', 8);
    }
  }
}

export function planter(mesh: SolidMesh, x: number, floor: number, z: number, scale = 1): void {
  const P = (dx: number, dy: number, dz: number): Point3 => [x + dx * scale, floor + dy * scale, z + dz * scale];
  const D = (value: number): number => value * scale;
  mesh.loft(P(0, 0, 0), [[0, D(0.305), D(0.305)], [D(0.029), D(0.345), D(0.345)],
    [D(0.318), D(0.462), D(0.462)]], '#A27258');
  mesh.rim(P(0, 0.337, 0), D(0.487), D(0.411), D(0.059), '#BC8A66');
  mesh.cylinder(P(0, 0.319, 0), [D(0.419), D(0.015), D(0.419)], soil);
  mesh.span(P(0, 0.31, 0), P(0.031, 0.96, -0.032), [[0, D(0.055), D(0.055)], [1, D(0.022), D(0.024)]], '#626F4A', 8);
  const greens = ['#527858', '#71915D', '#45684D'];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
    const y = 0.430 + i * 0.066;
    const base = P(dx * 0.145, y + 0.116, dz * 0.145);
    mesh.span(P(0.012, y, -0.012), base, [[0, D(0.026), D(0.025)], [1, D(0.011), D(0.011)]], '#61714B', 6);
    mesh.span(base, P(dx * (0.382 - i * 0.02), y + 0.205, dz * (0.382 - i * 0.02)),
      [[0, D(0.025), D(0.019)], [0.39, D(0.152 - i * 0.005), D(0.050)],
        [0.73, D(0.106 - i * 0.004), D(0.037)], [1, D(0.008), D(0.008)]], greens[i % greens.length], 8);
  }
}

function courtyardTree(mesh: SolidMesh, x: number, z: number): void {
  const point = (u: number, v: number, w: number): Point3 => [x + u, v, z + w];
  const bark = '#776452';
  mesh.span(point(0, 0, 0), point(0.09, 2.5, -0.055), [[0, 0.275, 0.267], [0.18, 0.208, 0.197],
    [0.57, 0.145, 0.135], [1, 0.065, 0.068]], bark, 9);
  const greens = ['#4C7059', '#6D8963', '#829966'];
  for (let limb = 0; limb < 5; limb++) {
    const angle = limb * 2.4, a = Math.cos(angle), b = Math.sin(angle);
    const reach = 0.74 - limb * 0.083, y = 1.22 + limb * 0.23;
    const fork = point(a * reach * 0.48, y + 0.46, b * reach * 0.48);
    const end = point(a * reach, y + 0.76, b * reach);
    mesh.span(point(0.028, y, -0.01), fork, [[0, 0.104, 0.10], [1, 0.061, 0.058]], bark, 8);
    mesh.span(fork, end, [[0, 0.064, 0.061], [1, 0.022, 0.024]], bark, 8);
    for (let spray = -1; spray <= 1; spray++) {
      const tip = point(a * (reach + 0.32) - b * spray * 0.35, y + 0.99 + spray * 0.095,
        b * (reach + 0.32) + a * spray * 0.35);
      mesh.span(spray ? fork : end, tip, [[0, 0.16, 0.089], [0.39, 0.58, 0.25],
        [0.72, 0.45, 0.19], [1, 0.055, 0.044]], greens[(limb + spray + 1) % 3], 8);
    }
  }
}

function windowFrame(mesh: SolidMesh, x: number, y: number, z: number, width: number, height: number, color: string): void {
  const frame = U * 0.15;
  mesh.bevel([x, y, z + 0.028], [width, height, U * 0.38], color, ART.join);
  mesh.box([x, y, z + U * 0.304], [width - frame * 2, height - frame * 2, U * 0.11], glass);
  mesh.box([x, y, z + U * 0.40], [frame, height - frame, U * 0.16], color);
  mesh.bevel([x, y - height / 2, z + U * 0.22], [width + U * 0.13, frame, U * 0.54], paper, ART.join);
}

function floorSlabs(mesh: SolidMesh, grid: WalkingGrid, venue: Venue): void {
  const woodFloor = venue.footing === 'wood';
  const width = (woodFloor ? 3 : 1) * M, band = M / (woodFloor ? 3 : 1);
  const border = -M / 2, end = (grid.cols - 0.5) * M;
  for (let row = 0; row < (woodFloor ? 3 : 1) * grid.rows; row++) {
    const shift = woodFloor ? row % 3 * M : 0;
    for (let left = border - shift; left < end - 0.001; left += width) {
      const begin = Math.max(border, left), finish = Math.min(end, left + width);
      const x = (begin + finish) / 2, z = border + (row + 0.5) * band;
      const color = venue.open && (x < M * 1.5 || x > (grid.cols - 2.5) * M) ? '#7C8E69' : venue.floor;
      mesh.box([x, -0.031, z], [finish - begin - 0.009, 0.062, band - 0.009], color);
    }
  }
}

function indoor(mesh: SolidMesh, grid: WalkingGrid, venue: Venue, x: number, z: number, w: number, d: number): void {
  const height = ART.ceiling, wall = ART.wall;
  const north = U, south = (grid.rows - 1.28) * M, west = U, east = (grid.cols - 1.28) * M;
  for (const side of [west, east]) {
    mesh.box([side, height / 2, z], [wall, height, d], venue.wall);
    mesh.box([side, U * 0.28, z], [wall + U * 0.16, U * 0.56, d], venue.trim);
    for (let bay = 1; bay < grid.rows; bay += 3) {
      mesh.bevel([side, height / 2, bay * M], [U * 0.84, height, U * 0.85], venue.trim);
    }
  }
  mesh.box([x, height / 2, south], [w, height, wall], venue.wall);
  mesh.box([x, U * 2.15, north], [w, U * 4.3, wall], venue.wall);
  mesh.box([x, height - U * 1.5, north], [w, U * 3, wall], venue.wall);
  mesh.box([x, U * 4.3, north + U * 0.16], [w, U * 0.37, U * 0.69], venue.trim);
  const bays = Math.floor(grid.cols / 2);
  for (let bay = 0; bay < bays; bay++) {
    const bx = x + (bay - (bays - 1) / 2) * M * 1.76;
    windowFrame(mesh, bx, U * 6.08, north - 0.135, M * 1.64, U * 3.55, venue.trim);
    if (bay) mesh.box([bx - M * 0.88, U * 6.08, north - 0.006], [M * 0.135, U * 3.55, wall], venue.trim);
  }
  const bayBoundary = (bays - 1) * M * 0.88 + M * 0.82;
  for (const side of [-1, 1]) {
    const end = w / 2 - bayBoundary;
    mesh.box([x + side * (bayBoundary + end / 2), U * 6.08, north], [end + 0.012, U * 3.55, wall], venue.wall);
  }
  mesh.box([x, height + 0.022, z], [w, wall, d], '#D3C8AA');
  for (let bay = 1; bay < grid.rows; bay += 3) {
    mesh.bevel([x, height - U * 0.23, bay * M], [w, U * 0.47, U * 0.46], venue.trim);
  }
}

export function buildScenery(grid: WalkingGrid, theme: string, venue: Venue): SolidMesh {
  const mesh = new SolidMesh({ x: grid.cols, y: grid.rows });
  const w = grid.cols * M, d = grid.rows * M, midX = (w - M) / 2, midZ = (d - M) / 2;
  mesh.box([midX, -0.157, midZ], [w + U * 2, 0.195, d + U * 2], venue.trim);
  floorSlabs(mesh, grid, venue);
  if (venue.open) {
    mesh.box([midX, -0.10, -5.65], [w + U * 2, 0.20, 9.98], '#819375');
    masonry(mesh, midX, U * 0.8, w, ART.wall * 1.5, 3, '#778576');
    for (let n = 0; n < 8; n++) {
      const x = n * M * 1.83 - M, z = -5 - (n % 3), h = U * (5 + (n * 7 % 5) * 3);
      mesh.bevel([x, h / 2, z], [M * 1.45, h, M], n % 2 ? '#91A6A3' : '#809791');
      mesh.box([x, h - U * 0.17, z], [M * 1.52, U * 0.37, M * 1.08], '#A2ACA0');
    }
    for (const x of [U, (grid.cols - 1.23) * M]) {
      for (let z = 1; z < grid.rows - 1; z += 4) planter(mesh, x, 0, z * M, 1.35);
    }
    for (const x of [M * 1.7, midX, w - M * 2.1]) courtyardTree(mesh, x, -1.23);
  } else {
    indoor(mesh, grid, venue, midX, midZ, w, d);
    planter(mesh, (grid.cols - 1.49) * M, 0, 4.6 * M, 1.03);
  }
  const lights = venue.open ? [0.28, grid.cols - 1.27] : [2.7, grid.cols - 3.7];
  for (const x of lights) for (const z of [2.8, grid.rows - 4.1]) {
    const wx = x * M, wz = z * M;
    if (venue.open) {
      mesh.loft([wx, 0, wz], [[0, U * 0.4, U * 0.4], [U * 0.55, U * 0.36, U * 0.36],
        [U * 0.58, U * 0.19, U * 0.19], [U * 9.4, U * 0.14, U * 0.14]], venue.trim);
    } else {
      mesh.cylinder([wx, ART.ceiling - U * 0.72, wz], [0.048, U * 1.58, 0.048], brass);
    }
    mesh.loft([wx, U * 8.83, wz], [[0, U * 1.87, U * 1.87], [U * 0.13, U * 1.87, U * 1.87],
      [U * 0.70, U * 1.08, U * 1.08], [U * 0.87, U * 0.67, U * 0.67]], venue.trim);
    mesh.rim([wx, U * 8.8, wz], U * 1.89, U * 1.65, U * 0.13, brass);
    mesh.cylinder([wx, U * 8.84, wz], [U * 1.67, U * 0.1, U * 1.67], lamp);
  }
  grid.blocks.forEach((box, index) => furniture(mesh, box, theme, venue, index));
  return mesh;
}
