import { TILE_METRES as M } from '../../domain/mission/first-person';
import type { Box, WalkingGrid } from '../../domain/mission/maps';
import { ART } from './forms';
import type { Point3 } from './forms';
import { SolidMesh } from './meshes';

import { mixColor, venues } from '../venue-design';
import type { Venue } from '../venue-design';
export { venues };
export type { Footing } from '../venue-design';

const morning = { sky: '#9CBFC2', glow: '#F9D9AA', ridge: '#8FACA4', foothill: '#718F83', sun: '#FFEAC1', roofs: ['#A78168', '#C09E7F', '#8D9C87'] };
const dusk = { sky: '#A6A6B9', glow: '#F1C0A1', ridge: '#9996A7', foothill: '#767F91', sun: '#FFE3BF', roofs: ['#937E83', '#B79B8D', '#818D9A'] };
const clear = { sky: '#A0BCCA', glow: '#D7DDC8', ridge: '#91AEB7', foothill: '#718F99', sun: '#FFF0CB', roofs: ['#8C9D9C', '#ADB2A0', '#7899A7'] };

export function buildHorizon(grid: WalkingGrid, theme: string, venue: Venue): SolidMesh {
  const light = ['hotel', 'restaurant', 'music', 'meeting'].includes(theme) ? dusk
    : ['airport', 'clinic', 'office', 'campus', 'mall'].includes(theme) ? clear : morning;
  const mesh = new SolidMesh();
  const middle = (grid.cols - 1) * M / 2;
  // Subdivide the sky so vertex fog follows the viewing distance across the panorama.
  for (let strip = -10; strip < 10; strip++) {
    const left = middle + strip * 6, right = left + 6;
    mesh.panel(left, right, -10, 2.6, -15.2, light.glow);
    mesh.panel(left, right, 2.6, 9.2, -15.2, light.glow, light.sky);
    mesh.panel(left, right, 9.2, 15.8, -15.2, light.sky, venue.haze);
    mesh.panel(left, right, 15.8, 24, -15.2, venue.haze);
  }
  mesh.ball([middle - 5.2, 6.95, -14.6], [2.65, 2.65, 0.23], light.sun);
  const ridges = [
    { z: -12, color: light.ridge, heights: [4.9, 5.8, 6.3, 3.7, 5.4, 6.8, 3.75, 4.7, 4.9] },
    { z: -8.6, color: light.foothill, heights: [2.3, 3.4, 2.5, 3.8, 2.9, 1.8, 2.55, 3.85, 2.3] },
  ];
  for (const { z, color, heights } of ridges) {
    const height = (index: number) => {
      const fraction = ((index + 48) % 48) / 6;
      const start = Math.floor(fraction);
      const t = fraction - start;
      return heights[start] + (heights[start + 1] - heights[start]) * t * t * (3 - 2 * t);
    };
    for (let sample = -48; sample < 48; sample++) {
      mesh.panel(middle + sample * 1.3, middle + (sample + 1) * 1.3, -10, height(sample), z, color, color, -10, height(sample + 1));
    }
  }
  mesh.box([middle, -0.34, -3.55], [grid.cols * M + 12, 0.34, 8], light.foothill);
  for (let n = -8; n <= 8; n++) {
    const x = middle + n * 2.05, z = -4.7 - Math.abs(n % 3) * 0.86;
    const height = 1.65 + (Math.abs(n * 13 + 3) % 5) * 0.47;
    const width = 1.43 + Math.abs(n % 3) * 0.12;
    const walls = light.roofs[Math.abs(n + 8) % light.roofs.length];
    const roof = light.roofs[Math.abs(n + 9) % light.roofs.length];
    mesh.bevel([x, height / 2, z], [width, height, 1.37], walls);
    mesh.bevel([x - 0.2, height + 0.32, z - 0.09], [width * 0.65, 0.66, 1.05], walls);
    mesh.box([x - 0.2, height + 0.65, z - 0.09], [width * 0.70, 0.10, 1.12], roof);
    mesh.box([x, height - 0.03, z], [width + 0.14, 0.11, 1.49], roof);
    for (const offset of [-0.32, 0.30]) mesh.box([x + offset, height - 0.55, z + 0.69],
      [0.21, 0.44, 0.025], light.glow);
  }
  return mesh;
}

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

function tableService(mesh: SolidMesh, x: number, y: number, z: number, spread: number, cafe: boolean): void {
  for (const side of [-1, 1]) {
    const px = x + side * spread, pz = z + side * 0.15;
    mesh.rim([px, y + 0.014, pz], 0.257, 0.18, 0.020, '#EEE0BF', 12);
    mesh.cylinder([px, y + 0.007, pz], [0.225, 0.014, 0.225], '#D1BA99');
    if (cafe) {
      mesh.loft([px, y + 0.021, pz], [[0, 0.102, 0.102], [0.09, 0.154, 0.154]], side < 0 ? '#D3B28B' : '#709188');
      mesh.rim([px, y + 0.119, pz], 0.155, 0.126, 0.016, '#E6D6AE', 10);
      mesh.cylinder([px, y + 0.108, pz], [0.126, 0.011, 0.126], '#644837');
      mesh.box([px + 0.139, y + 0.013, pz + 0.04], [0.028, 0.021, 0.205], '#C7A471');
    } else {
      mesh.box([px + side * 0.17, y + 0.011, pz], [0.055, 0.022, 0.221], '#B19A7C');
      mesh.cylinder([px + side * 0.16, y + 0.055, pz - 0.17], [0.11, 0.104, 0.11], glass);
    }
  }
  mesh.bevel([x, y + 0.032, z - 0.115], [0.21, 0.064, 0.17], cafe ? '#6F8270' : '#A5745C', ART.join);
  mesh.box([x, y + 0.068, z - 0.115], [0.16, 0.012, 0.123], paper, 10);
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
    if (d > M) {
      const facade = x + side * (w / 2 + 0.037);
      const windowWidth = Math.min(d * 0.54, M * 1.15);
      mesh.bevel([facade, 1.36, z], [0.115, 1.04, windowWidth], venue.trim, ART.join);
      mesh.box([facade + side * 0.068, 1.36, z], [0.029, 0.88, windowWidth - 0.15], index % 2 ? '#819F9D' : '#A7B6AA');
      mesh.box([facade + side * 0.09, 1.36, z], [0.032, 0.88, 0.049], venue.trim);
      mesh.bevel([facade + side * 0.057, 0.838, z], [0.224, 0.087, windowWidth + 0.14], paper, ART.join);
      mesh.box([facade + side * 0.047, 2.033, z], [0.124, 0.15, windowWidth + 0.18], index % 2 ? '#426656' : '#81523F');
    }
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
    if (theme === 'restaurant' || theme === 'cafe') {
      tableService(mesh, x, y, z, w * 0.23, theme === 'cafe');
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

function windowArcade(mesh: SolidMesh, x: number, z: number, width: number, count: number, venue: Venue): void {
  const sill = 1.12, spring = 2.14, lintel = 2.88;
  const bay = width / count, radius = bay * 0.40;
  for (let index = 0; index <= count; index++) {
    const edge = x - width / 2 + index * bay;
    mesh.bevel([edge, (sill + lintel) / 2, z], [bay - 2 * radius, lintel - sill, ART.wall + 0.05], venue.trim, ART.join);
    if (index === count) break;
    const middle = edge + bay / 2;
    const segments = 12;
    for (let segment = 0; segment < segments; segment++) {
      const start = Math.PI * (1 - segment / segments);
      const end = Math.PI * (1 - (segment + 1) / segments);
      const left = middle + radius * Math.cos(start), right = middle + radius * Math.cos(end);
      const a = spring + 0.57 * Math.sin(start), b = spring + 0.57 * Math.sin(end);
      mesh.panel(left, right, a, lintel, z + ART.wall / 2, venue.wall, venue.wall, b);
      mesh.panel(left, right, a - 0.012, a + 0.081, z + ART.wall / 2 + 0.016, venue.trim, venue.trim, b - 0.012, b + 0.081);
    }
  }
  mesh.bevel([x, sill, z + 0.042], [width + 0.14, 0.105, ART.wall + 0.21], paper, ART.join);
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
      const tint = (Math.round(begin / M * 11) + row * 7 + 400) % 11 / 80;
      const color = venue.open && (x < M * 1.5 || x > (grid.cols - 2.5) * M)
        ? mixColor('#7D9A82', venue.trim, tint) : mixColor(venue.floor, row % 3 === 2 ? venue.haze : venue.wall, tint);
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
  mesh.box([x, 0.57, north], [w, 1.14, wall], venue.wall);
  mesh.box([x, (height + 2.88) / 2, north], [w, height - 2.88, wall], venue.wall);
  windowArcade(mesh, x, north, w, Math.max(2, Math.floor(grid.cols / 2.5)), venue);
  mesh.box([x, height + 0.022, z], [w, wall, d], mixColor(venue.wall, '#AEA1B8', 0.19));
  for (let bay = 1; bay < grid.rows; bay += 3) {
    mesh.bevel([x, height - U * 0.23, bay * M], [w, U * 0.47, U * 0.46], venue.trim);
  }
}

type RoomUse = 'service' | 'dining' | 'waiting' | 'work' | 'display';
const roomUse: Record<string, RoomUse> = {
  cafe: 'service', restaurant: 'dining', hotel: 'waiting', airport: 'waiting', clinic: 'waiting',
  shop: 'display', mall: 'display', campus: 'work', home: 'dining', meeting: 'work', office: 'work', music: 'display',
};

function wallBay(mesh: SolidMesh, x: number, z: number, facing: number, use: RoomUse, venue: Venue): void {
  const face = x + facing * 0.11;
  mesh.box([x, 0.66, z], [0.19, 1.32, 2.18], venue.trim);
  for (const edge of [-1, 1]) {
    mesh.box([face, 0.66, z + edge * 1.02], [0.12, 1.32, 0.08], wood);
  }
  mesh.bevel([face, 1.28, z], [0.22, 0.10, 2.18], wood, ART.join);
  if (use === 'waiting' || use === 'dining') {
    const seat = x + facing * 0.23;
    mesh.bevel([seat, 0.28, z], [0.57, 0.49, 1.78], venue.trim, ART.join);
    mesh.bevel([seat, 0.49, z], [0.64, 0.13, 1.86], use === 'waiting' ? '#7C9996' : '#A77263', ART.join);
    for (const dz of [-0.41, 0.41]) {
      mesh.bevel([x + facing * 0.08, 0.77, z + dz], [0.18, 0.46, 0.78], venue.furnishing, ART.join);
    }
    mesh.bevel([face, 1.79, z], [0.12, 0.59, 1.32], venue.trim, ART.join);
    mesh.box([face + facing * 0.065, 1.79, z], [0.026, 0.45, 1.17], '#B7C9BF');
    return;
  }

  for (const height of [0.52, 0.87, 1.20]) {
    mesh.bevel([face, height, z], [0.37, 0.049, 1.89], wood, ART.join);
    for (const [index, dz] of [-0.63, -0.31, 0.07, 0.53].entries()) {
      const shade = ['#BC9B73', '#758A85', '#D6BD97', '#9F6C5F'][index];
      const depth = 0.128 + index % 2 * 0.046;
      if (use === 'service') {
        mesh.cylinder([face + facing * 0.091, height + 0.11, z + dz], [depth, 0.175, depth], shade);
        mesh.cylinder([face + facing * 0.091, height + 0.207, z + dz], [depth + 0.021, 0.035, depth + 0.021], metal);
      } else {
        const tall = 0.175 + index % 3 * 0.040;
        mesh.bevel([face + facing * 0.083, height + 0.03 + tall / 2, z + dz], [depth, tall, use === 'work' ? 0.137 : 0.22], shade, ART.join);
      }
    }
  }
}

function indoorDressing(mesh: SolidMesh, grid: WalkingGrid, theme: string, venue: Venue): void {
  const use = roomUse[theme];
  const x = (grid.cols - 1) * M / 2, z = (grid.rows - 1) * M / 2;
  const fromWall = U + 0.13, farWall = (grid.cols - 1.28) * M - 0.13;
  for (const [edge, dir] of [[fromWall, 1], [farWall, -1]]) {
    for (let row = 2.4; row < grid.rows - 1.9; row += 3.1) wallBay(mesh, edge, row * M, dir, use, venue);
  }

  const aisleWidth = (use === 'waiting' ? 2.36 : 1.87) * M;
  const inset = mixColor(venue.floor, venue.trim, use === 'waiting' || use === 'display' ? 0.24 : 0.36);
  const lane = (grid.rows - 3.8) * M;
  mesh.box([x, 0.004, z], [aisleWidth, 0.007, lane], inset);
  for (const side of [-1, 1]) {
    mesh.box([x + side * (aisleWidth / 2 - 0.09), 0.009, z], [0.035, 0.006, lane - 0.11], venue.accent);
  }

  if (theme === 'meeting' || theme === 'office') {
    const desk = grid.blocks.reduce((largest, block) => block.w * block.h > largest.w * largest.h ? block : largest);
    const wx = (desk.x + (desk.w - 1) / 2) * M, wz = (desk.y + (desk.h - 1) / 2) * M;
    const height = U * 2.24;
    mesh.bevel([wx + 0.61, height + 0.04, wz - 0.24], [0.50, 0.065, 0.30], venue.trim, ART.join);
    mesh.bevel([wx + 0.61, height + 0.28, wz - 0.33], [0.54, 0.39, 0.073], metal, ART.join);
    mesh.box([wx + 0.61, height + 0.28, wz - 0.286], [0.465, 0.30, 0.018], glass);
    for (const side of [-1, 1]) {
      mesh.bevel([wx + side * 0.95, height + 0.03, wz + 0.33], [0.31, 0.058, 0.24], paper, ART.join);
    }
  }
  const headerZ = M * (grid.rows <= 9 ? 2.8 : 4.6);
  for (const side of [-1, 1]) {
    mesh.box([x + side * 0.68, 2.85, headerZ], [0.044, ART.ceiling - 2.72, 0.04], metal);
  }
  mesh.bevel([x, 2.57, headerZ], [1.89, 0.32, 0.15], venue.trim, ART.join);
  for (const side of [-1, 1]) {
    mesh.box([x + side * 0.43, 2.57, headerZ + 0.081], [0.67, 0.15, 0.019], use === 'waiting' ? '#A7C2B7' : '#C9A87A');
    mesh.box([x + side * 0.53, 2.57, headerZ + 0.093], [0.31, 0.027, 0.014], venue.trim);
  }

  if (theme === 'cafe' || theme === 'restaurant') {
    const rear = U + 0.39;
    for (const side of [-1, 1]) {
      const bx = x + side * M * 2.39;
      mesh.bevel([bx, 1.18, rear - 0.09], [2.45, 0.93, 0.17], venue.trim, ART.join);
      for (const shelf of [1.02, 1.35]) {
        mesh.bevel([bx, shelf, rear], [2.54, 0.052, 0.40], wood, ART.join);
        for (let stock = 0; stock < 6; stock++) {
          const px = bx + (stock - 2.5) * 0.33;
          const height = 0.13 + stock % 3 * 0.035;
          mesh.bevel([px, shelf + height / 2 + 0.026, rear + 0.033], [0.23, height, 0.233],
            ['#C4A480', '#E0C9A0', '#819891'][stock % 3], ART.join);
        }
      }
    }
  }
}

function outdoorDressing(mesh: SolidMesh, grid: WalkingGrid, theme: string, venue: Venue): void {
  const middle = (grid.cols - 1) * M / 2, depth = (grid.rows - 3) * M;
  for (const edge of [-1, 1]) {
    const x = middle + edge * 1.64 * M, z = (grid.rows - 1) * M / 2;
    mesh.box([x, 0.015, z], [0.36, 0.026, depth], '#AFA58B');
    mesh.box([x + edge * 0.21, 0.025, z], [0.086, 0.042, depth], '#C9BA9C');
    const border = edge < 0 ? 0.33 : grid.cols - 1.33;
    for (const at of [2.2, grid.rows - 2.15]) {
      const bx = border * M, bz = at * M;
      if (theme === 'market') {
        mesh.bevel([bx, 0.265, bz], [0.71, 0.53, 0.89], wood, ART.join);
        mesh.rim([bx, 0.53, bz], 0.61, 0.52, 0.07, '#A78A60', 8);
      } else {
        mesh.loft([bx, 0, bz], [[0, 0.49, 0.49], [0.08, 0.49, 0.49], [0.61, 0.39, 0.39]], venue.trim, 'block');
        mesh.bevel([bx, 0.63, bz], [0.47, 0.09, 0.43], '#9E9480', ART.join);
      }
    }
  }
  if (theme === 'street') {
    for (let i = -2; i <= 2; i++) mesh.box([middle + i * 0.58, 0.005, (grid.rows - 2.55) * M], [0.26, 0.008, 1.21], '#DBCAA5');
  } else {
    for (const block of grid.blocks.filter(({ y }) => y < 5)) {
      const x = (block.x + (block.w - 1) / 2) * M, z = (block.y + (block.h - 1) / 2) * M;
      const width = block.w * M - 0.24, depth = Math.min(block.h * M, 1.41);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        mesh.box([x + a * (width / 2 - 0.16), 1.39, z + b * (depth / 2 - 0.11)], [0.073, 2.78, 0.073], venue.trim);
      }
      mesh.bevel([x, 2.76, z], [width, 0.15, depth + 0.27], '#AC7258', ART.join);
      for (let stripe = 0; stripe < 5; stripe++) {
        mesh.box([x + ((stripe + 0.5) / 5 - 0.5) * width, 2.749, z + (depth + 0.27) / 2], [width * 0.09, 0.10, 0.025], '#DDC090');
      }
    }
  }
}

export function buildScenery(grid: WalkingGrid, theme: string, venue: Venue): SolidMesh {
  const mesh = new SolidMesh({ x: grid.cols, y: grid.rows });
  const w = grid.cols * M, d = grid.rows * M, midX = (w - M) / 2, midZ = (d - M) / 2;
  mesh.box([midX, -0.157, midZ], [w + U * 2, 0.195, d + U * 2], venue.trim);
  floorSlabs(mesh, grid, venue);
  if (venue.open) {
    masonry(mesh, midX, U * 0.8, w, ART.wall * 1.5, 3, '#778576');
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
  if (venue.open) outdoorDressing(mesh, grid, theme, venue);
  else indoorDressing(mesh, grid, theme, venue);
  return mesh;
}

function vault(mesh: SolidMesh, x: number, z: number, width: number, floor: number, rise: number, venue: Venue): void {
  const p = (angle: number): Point3 => [x + Math.cos(angle) * width / 2, floor + Math.sin(angle) * rise, z];
  for (let segment = 0; segment < 12; segment++) {
    mesh.span(p(segment * Math.PI / 12), p((segment + 1) * Math.PI / 12),
      [[0, 0.117, 0.15], [1, 0.117, 0.15]], venue.furnishing, 6);
  }
  for (const side of [-1, 1]) {
    const edge = x + side * width / 2;
    mesh.bevel([edge, (floor + 0.12) / 2, z], [0.22, floor - 0.12, 0.31], venue.wall);
    mesh.bevel([edge, floor - 0.03, z], [0.31, 0.13, 0.39], venue.accent, ART.join);
  }
}

function mosaic(mesh: SolidMesh, x: number, z: number, venue: Venue): void {
  mesh.cylinder([x, 0.015, z], [1.76, 0.009, 1.76], mixColor(venue.trim, venue.floor, 0.55));
  mesh.rim([x, 0.023, z], 1.70, 1.61, 0.005, venue.accent, 16);
  mesh.rim([x, 0.022, z], 1.44, 1.40, 0.005, mixColor(venue.accent, venue.wall, 0.5), 16);
  for (let j = 0; j < 8; j++) {
    const yaw = j * Math.PI / 4;
    mesh.box([x + Math.cos(yaw) * 0.45, 0.026, z + Math.sin(yaw) * 0.45], [0.61, 0.004, 0.036], venue.accent, -j * 45);
  }
  mesh.cylinder([x, 0.027, z], [0.23, 0.004, 0.23], venue.wall, 45);
}

function hangingShade(mesh: SolidMesh, x: number, y: number, z: number, venue: Venue, width: number): void {
  mesh.span([x, y + 0.51, z], [x, y, z], [[0, 0.032, 0.032], [1, 0.029, 0.029]], venue.trim, 6);
  mesh.loft([x, y - 0.20, z], [[0, width * 0.80, width * 0.56], [0.065, width, width * 0.68],
    [0.27, width * 0.50, width * 0.33]], venue.furnishing, 'ellipse', 10);
  mesh.rim([x, y - 0.13, z], width * 0.93, width * 0.78, 0.024, venue.accent, 12);
  mesh.ball([x, y - 0.17, z], [width * 0.43, 0.12, width * 0.35], venue.lamp);
}

function wallRelief(mesh: SolidMesh, x: number, z: number, venue: Venue, y = 2.69): void {
  mesh.bevel([x, y, z], [2.22, 0.53, 0.105], venue.trim, ART.join);
  mesh.box([x, y, z + 0.055], [2.09, 0.39, 0.017], mixColor(venue.wall, venue.haze, 0.46));
  for (const [index, size] of [0.17, 0.23, 0.14, 0.20, 0.22].entries()) {
    const px = x + (index - 2) * 0.35;
    mesh.box([px, y - 0.172 + size / 2, z + 0.068], [0.32, size, 0.028], index % 2 ? venue.furnishing : venue.trim);
    mesh.box([px, y - 0.12 + size, z + 0.074], [0.36, 0.032, 0.029], venue.accent);
  }
  mesh.ball([x - 0.67, y + 0.105, z + 0.076], [0.135, 0.135, 0.022], venue.lamp);
}

function streetRoofline(mesh: SolidMesh, x: number, z: number, height: number, venue: Venue): void {
  mesh.bevel([x, height * 0.50, z], [1.74, height, 1.53], venue.wall);
  mesh.bevel([x, height - 0.075, z], [1.91, 0.15, 1.66], venue.trim, ART.join);
  mesh.loft([x, height, z], [[0, 1.93, 1.70], [0.13, 1.94, 1.72], [0.92, 0.37, 0.37]], venue.furnishing, 'block');
  for (const side of [-1, 1]) {
    mesh.box([x + side * 0.58, height - 0.66, z + 0.769], [0.20, 0.53, 0.031], venue.accent);
    mesh.box([x + side * 0.58, height - 0.66, z + 0.792], [0.101, 0.43, 0.019], venue.lamp);
  }
  mesh.cylinder([x, height + 0.99, z], [0.055, 0.25, 0.055], venue.accent);
}

export function buildVenueLandmarks(grid: WalkingGrid, venue: Venue): SolidMesh {
  const mesh = new SolidMesh({ x: grid.cols, y: grid.rows });
  const x = (grid.cols - 1) * M / 2;
  const z = (grid.rows - 1) * M / 2;
  mosaic(mesh, x, (grid.rows - 2.57) * M, venue);
  if (venue.open) {
    streetRoofline(mesh, x + 2.5 * M, -3.45, 4.62, venue);
    streetRoofline(mesh, x - 3.1 * M, -3.35, 3.35, venue);
    for (const row of [2.1, grid.rows - 4.4]) {
      const span = grid.cols * M - 1.5;
      const band = row * M;
      for (let link = 0; link <= 12; link++) {
        const t = link / 12, height = 3.84 - 0.71 * Math.sin(Math.PI * t);
        const start: Point3 = [x + (t - 0.5) * span, height, band];
        if (link < 12) {
          const end = (link + 1) / 12;
          mesh.span(start, [x + (end - 0.5) * span, 3.84 - 0.71 * Math.sin(Math.PI * end), band],
            [[0, 0.021, 0.021], [1, 0.021, 0.021]], venue.trim, 5);
        }
        if (link % 2) mesh.ball([start[0], height - 0.10, band], [0.104, 0.165, 0.105], venue.lamp);
      }
    }
    return mesh;
  }

  if (venue.landmark === 'oriel' || venue.landmark === 'hearth') {
    const lane = grid.cols * M - 2.72;
    for (const row of [1.85, grid.rows - 3.3]) vault(mesh, x, row * M, lane, 2.43, 0.91, venue);
    wallRelief(mesh, x, 0.61, venue, 3.20);
    if (venue.landmark === 'hearth') {
      mesh.bevel([x, 0.78, 0.67], [1.54, 1.56, 0.58], venue.furnishing);
      mesh.bevel([x, 1.44, 0.73], [1.69, 0.12, 0.70], venue.accent);
      mesh.box([x, 0.62, 0.978], [0.84, 0.80, 0.024], '#5C4658');
      for (const offset of [-0.27, 0.07, 0.29]) mesh.ball([x + offset, 0.39, 1.003], [0.23, 0.19 + offset * 0.14, 0.12], venue.lamp);
    }
  } else if (venue.landmark === 'gate') {
    const width = grid.cols * M - 2.92;
    for (const row of [1.83, grid.rows / 2, grid.rows - 2.3]) {
      const pz = row * M;
      mesh.bevel([x, 3.28, pz], [width, 0.28, 0.54], venue.trim, ART.join);
      mesh.box([x, 3.124, pz], [width - 0.52, 0.025, 0.15], venue.lamp);
      for (const fraction of [-0.5, 0.5]) {
        mesh.bevel([x + width * fraction, 1.68, pz], [0.27, 3.3, 0.75], venue.wall, ART.join);
        mesh.box([x + width * fraction, 1.64, pz + 0.381], [0.075, 2.8, 0.009], venue.accent);
      }
    }
  } else if (venue.landmark === 'pergola') {
    for (const pos of [-0.29, 0, 0.29]) hangingShade(mesh, x + grid.cols * M * pos, 2.78 + Math.abs(pos) * 0.46, z - 1.3, venue, 0.97);
    for (const side of [-1, 1]) wallRelief(mesh, x + side * M * 2.42, 0.58, venue, 2.66);
  } else if (venue.landmark === 'gallery') {
    for (const side of [-1, 1]) {
      wallRelief(mesh, x + side * M * 2.73, 0.57, venue, 2.54);
      hangingShade(mesh, x + side * M * 1.65, 2.92, z * 0.64, venue, 0.78);
      mesh.bevel([x + side * M * 3.8, 0.11, 0.87], [2.23, 0.23, 0.75], venue.furnishing);
    }
  } else if (venue.landmark === 'stage') {
    for (const offset of [-1.5, -0.75, 0, 0.75, 1.5]) {
      mesh.loft([x + offset * 1.53, 0.10, 0.76], [[0, 0.62, 0.39], [2.76, 0.84, 0.49]], venue.furnishing, 'ellipse', 10);
      mesh.box([x + offset * 1.53, 2.63, 0.99], [0.58, 0.051, 0.029], venue.accent);
    }
    for (const n of [-1, 0, 1]) hangingShade(mesh, x + n * 1.83, 2.91, z - 1.31, venue, 0.82);
  }
  return mesh;
}
