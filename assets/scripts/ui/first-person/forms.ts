import { TILE_METRES } from '../../domain/mission/first-person';

export type Point3 = readonly [number, number, number];
export type Ring = readonly [height: number, width: number, depth: number, frontOffset?: number];

const unit = TILE_METRES / 4;
const height = 1.65;
export const ART = {
  unit,
  edge: unit / 12,
  join: unit / 24,
  wall: unit / 2,
  ceiling: unit * 11,
  counter: unit * 3,
  person: {
    head: height / 4, height, referenceHead: 0.44, chin: 0.012, noseBase: 0.130, brow: 0.248, hairline: 0.366,
    eye: 0.060, ankle: 0.135, knee: 0.456, hip: 0.782, waist: 0.884, shoulder: 1.164,
  },
} as const;

export type Section = 'ellipse' | 'soft' | 'block';
interface Geometry {
  positions: number[];
  normals: number[];
  indices: number[];
}
type ColorlessShape = (point: Point3) => Point3;

const difference = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point3, b: Point3): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function normal(v: Point3): Point3 {
  const length = Math.hypot(...v);
  return length ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0];
}
const blend = (a: Point3, b: Point3): Point3 => normal([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const corners = [[-0.68, 1], [0.68, 1], [1, 0.68], [1, -0.68], [0.68, -1], [-0.68, -1], [-1, -0.68], [-1, 0.68]];

function ring([y, width, depth, offset = 0]: Ring, section: Section, sides: number): Point3[] {
  const plan = section === 'block' ? corners : Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides;
    return [Math.sin(angle), Math.cos(angle)];
  });
  return plan.map(([x, z]) => [x * width / 2, y, z * depth / 2 + offset]);
}

function surface(layers: Point3[][], smooth: boolean, closed = false, continuous = false): Geometry {
  const data: Geometry = { positions: [], normals: [], indices: [] };
  const vertex = (point: Point3, n: Point3): number => {
    const index = data.positions.length / 3;
    data.positions.push(...point);
    data.normals.push(...n);
    return index;
  };
  const count = layers[0].length;
  const bands = closed ? layers.length : layers.length - 1;
  const bandNormals = Array.from({ length: bands }, (_, band) => {
    const lower = layers[band], upper = layers[(band + 1) % layers.length];
    return lower.map((p, i) => normal(cross(difference(lower[(i + 1) % count], p), difference(upper[i], p))));
  });
  function edgeNormal(band: number, edge: number): Point3 {
    const faces = bandNormals[band];
    return smooth ? blend(faces[(edge + count - 1) % count], faces[edge]) : faces[edge];
  }
  for (let band = 0; band < bands; band++) {
    const lower = layers[band], upper = layers[(band + 1) % layers.length];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const left = edgeNormal(band, i), right = smooth ? edgeNormal(band, j) : left;
      const before = continuous && band > 0, after = continuous && band < bands - 1;
      const a = vertex(lower[i], before ? blend(left, edgeNormal(band - 1, i)) : left);
      const b = vertex(lower[j], before ? blend(right, edgeNormal(band - 1, j)) : right);
      const c = vertex(upper[j], after ? blend(right, edgeNormal(band + 1, j)) : right);
      const d = vertex(upper[i], after ? blend(left, edgeNormal(band + 1, i)) : left);
      data.indices.push(a, b, c, a, c, d);
    }
  }
  if (!closed) {
    for (const top of [false, true]) {
      const edge = layers[top ? layers.length - 1 : 0];
      const start = vertex(edge[0], [0, top ? 1 : -1, 0]);
      for (const point of edge.slice(1)) vertex(point, [0, top ? 1 : -1, 0]);
      for (let i = 1; i < count - 1; i++) {
        if (top) data.indices.push(start, start + i, start + i + 1);
        else data.indices.push(start, start + i + 1, start + i);
      }
    }
  }
  return data;
}

export function profile(rings: readonly Ring[], section: Section, sides = 12): Geometry {
  return surface(rings.map((entry) => ring(entry, section, sides)), section !== 'block', false, section === 'soft');
}

export function bevelBox([w, h, d]: Point3, edge: number): Geometry {
  const r = Math.min(edge, w * 0.24, h * 0.24, d * 0.24);
  function layer(y: number, inset: number): Point3[] {
    const x = w / 2 - inset, z = d / 2 - inset, clip = r - inset * 0.68;
    return [[-x + clip, y, z], [x - clip, y, z], [x, y, z - clip], [x, y, -z + clip],
      [x - clip, y, -z], [-x + clip, y, -z], [-x, y, -z + clip], [-x, y, z - clip]];
  }
  return surface([layer(-h / 2, r), layer(-h / 2 + r, 0), layer(h / 2 - r, 0), layer(h / 2, r)], false);
}

export function lip(outer: number, inner: number, depth: number, sides: number, openingOffset = 0): Geometry {
  return surface([
    ring([-depth / 2, outer, outer], 'ellipse', sides),
    ring([depth / 2, outer, outer], 'ellipse', sides),
    ring([depth / 2, inner, inner, openingOffset], 'ellipse', sides),
    ring([-depth / 2, inner, inner, openingOffset], 'ellipse', sides),
  ], true, true);
}

export function axisBetween(from: Point3, to: Point3): { length: number; rotate: ColorlessShape } {
  const delta = difference(to, from);
  const y = normal(delta);
  const x = normal(cross(Math.abs(y[2]) > 0.93 ? [1, 0, 0] : [0, 0, -1], y));
  const z = cross(x, y);
  return {
    length: Math.hypot(...delta),
    rotate: ([a, b, c]) => [a * x[0] + b * y[0] + c * z[0], a * x[1] + b * y[1] + c * z[1], a * x[2] + b * y[2] + c * z[2]],
  };
}
