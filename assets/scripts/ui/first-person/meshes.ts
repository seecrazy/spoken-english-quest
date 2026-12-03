import { Color, Material, Mesh, MeshRenderer, Node, primitives, resources, Texture2D, utils } from 'cc';
import type { Asset } from 'cc';
import { TILE_METRES as M } from '../../domain/mission/first-person';
import type { Tile, WalkingGrid } from '../../domain/mission/maps';
import { ART, axisBetween, bevelBox, lip, profile } from './forms';
import type { Point3 as XYZ, Ring, Section } from './forms';
import type { Venue } from '../venue-design';

const cube = primitives.box({ width: 1, height: 1, length: 1 });
const round = primitives.sphere(0.5, { segments: 10 });
const column = primitives.cylinder(0.5, 0.5, 1, { radialSegments: 10, heightSegments: 1 });
const palette = new Map<string, Color>();
let visitorMaterial: Material | undefined;
let loadingVisitor: Promise<void> | undefined;

export function prepareFirstPersonMaterial(): Promise<void> {
  if (visitorMaterial) return Promise.resolve();
  if (!loadingVisitor) {
    loadingVisitor = new Promise<void>((resolve, reject) => {
      resources.load('first-person/visitor', Material, (error, material) => {
        loadingVisitor = undefined;
        if (error) { reject(new Error('Could not load the 3D materials. Try again or choose Overview in Settings.')); return; }
        visitorMaterial = material;
        resolve();
      });
    });
  }
  return loadingVisitor;
}

function tint(hex: string): Color {
  let value = palette.get(hex);
  if (!value) { value = new Color().fromHEX(hex); palette.set(hex, value); }
  return value;
}

export class SolidMesh {
  private readonly vertices: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uv: number[] = [];
  private readonly triangles: number[] = [];

  constructor(private readonly lightBounds?: Tile) {}

  box(at: XYZ, size: XYZ, color: string, yaw = 0): void { this.add(cube, at, size, color, yaw); }
  ball(at: XYZ, size: XYZ, color: string): void { this.add(round, at, size, color, 0); }
  cylinder(at: XYZ, size: XYZ, color: string, yaw = 0): void { this.add(column, at, size, color, yaw); }
  // A plane facing into the room, with independently colored lower and upper edges.
  panel(left: number, right: number, bottom: number, top: number, z: number,
    low: string, high = low, rightBottom = bottom, rightTop = top): void {
    const offset = this.vertices.length / 3;
    for (const [x, y, hex] of [[left, bottom, low], [right, rightBottom, low],
      [right, rightTop, high], [left, top, high]] as const) {
      const color = tint(hex);
      this.vertices.push(x, y, z);
      this.normals.push(0, 0, 1);
      this.colors.push(color.r / 255, color.g / 255, color.b / 255, 1);
      if (this.lightBounds) this.uv.push((x / M + 0.5) / this.lightBounds.x, (z / M + 0.5) / this.lightBounds.y);
    }
    this.triangles.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }
  bevel(at: XYZ, size: XYZ, color: string, edge = ART.edge, yaw = 0): void {
    this.add(bevelBox(size, edge), at, [1, 1, 1], color, yaw);
  }
  loft(at: XYZ, rings: readonly Ring[], color: string, section: Section = 'ellipse', sides = 12): void {
    this.add(profile(rings, section, sides), at, [1, 1, 1], color, 0);
  }
  span(from: XYZ, to: XYZ, rings: readonly Ring[], color: string, sides = 10): void {
    const { length, rotate } = axisBetween(from, to);
    if (!length) return;
    this.add(profile(rings, 'ellipse', sides), from, [1, length, 1], color, 0, rotate);
  }
  rim(at: XYZ, outer: number, inner: number, depth: number, color: string, sides = 12, openingOffset = 0): void {
    this.add(lip(outer, inner, depth, sides, openingOffset), at, [1, 1, 1], color, 0);
  }

  private add(source: primitives.IGeometry, at: XYZ, size: XYZ, hex: string, yaw: number, rotate?: (v: XYZ) => XYZ): void {
    const angle = yaw * Math.PI / 180;
    const sine = Math.sin(angle), cosine = Math.cos(angle);
    const offset = this.vertices.length / 3;
    const color = tint(hex);
    for (let i = 0; i < source.positions.length; i += 3) {
      let px = source.positions[i] * size[0], py = source.positions[i + 1] * size[1], pz = source.positions[i + 2] * size[2];
      if (rotate) [px, py, pz] = rotate([px, py, pz]);
      const x = at[0] + px * cosine + pz * sine, z = at[2] - px * sine + pz * cosine;
      this.vertices.push(x, at[1] + py, z);
      const n = source.normals!;
      let a = n[i] / size[0], b = n[i + 1] / size[1], c = n[i + 2] / size[2];
      const length = Math.hypot(a, b, c) || 1;
      if (rotate) [a, b, c] = rotate([a, b, c]);
      const nx = (a * cosine + c * sine) / length, ny = b / length, nz = (-a * sine + c * cosine) / length;
      this.normals.push(nx, ny, nz);
      const light = 0.79 + Math.max(0, ny * 0.61 - nx * 0.34 + nz * 0.23) * 0.23
        - Math.max(0, -ny) * 0.17;
      this.colors.push(color.r / 255 * light, color.g / 255 * light, color.b / 255 * light, 1);
      if (this.lightBounds) {
        this.uv.push((x / M + 0.5) / this.lightBounds.x, (z / M + 0.5) / this.lightBounds.y);
      }
    }
    for (const i of source.indices!) this.triangles.push(i + offset);
  }

  build(): Mesh {
    return utils.createMesh({
      positions: this.vertices, normals: this.normals, colors: this.colors,
      indices: this.triangles, ...(this.uv.length ? { uvs: this.uv } : {}),
    }, undefined, { calculateBounds: true });
  }
}

export class RoomMaterials {
  private readonly owned: Asset[] = [];
  readonly neutral = this.material(false);
  readonly character: Material;
  readonly scenery: Material;

  constructor(grid: WalkingGrid, venue: Venue) {
    if (!visitorMaterial) throw new Error('Missing 3D material.');
    this.character = visitorMaterial;
    const map = new Texture2D('Baked room lightmap');
    const size = 96;
    const pixels = new Uint8Array(size * size * 4);
    const windowTint = tint(venue.key), lampTint = tint(venue.lamp);
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const x = (col + 0.5) * grid.cols / size - 0.5;
        const z = (row + 0.5) * grid.rows / size - 0.5;
        const width = (grid.cols - 1) / 2;
        const skylight = Math.exp(-((x - width + z * 0.30) ** 2 * 0.16 + (z - 0.8) ** 2 * 0.026));
        const windowBars = 0.54 + 0.46 * Math.cos((x + z * 0.27) * Math.PI * 0.8) ** 2;
        const window = skylight * windowBars;
        const lamp = Math.max(Math.exp(-((x - 2.7) ** 2 + (z - 3.5) ** 2) * 0.17),
          Math.exp(-((x - (grid.cols - 3.4)) ** 2 + (z - (grid.rows - 3.8)) ** 2) * 0.14));
        let shade = 0;
        for (const block of grid.blocks) {
          const dx = Math.max(block.x - x - 0.24, 0, x - (block.x + block.w - 0.76));
          const dz = Math.max(block.y - z - 0.24, 0, z - (block.y + block.h - 0.76));
          shade = Math.max(shade, Math.exp(-(dx * dx + dz * dz) * 4.4) * 19);
        }
        const base = (venue.open ? 214 : 190) - shade + ((row * 17 + col * 37) % 7 - 3);
        const index = (row * size + col) * 4;
        pixels[index] = Math.min(255, base + 34 * window * windowTint.r / 255 + 28 * lamp * lampTint.r / 255);
        pixels[index + 1] = Math.min(255, base + 34 * window * windowTint.g / 255 + 28 * lamp * lampTint.g / 255);
        pixels[index + 2] = Math.min(255, base + 34 * window * windowTint.b / 255 + 28 * lamp * lampTint.b / 255 + 10);
        pixels[index + 3] = 255;
      }
    }
    map.reset({ width: size, height: size });
    map.uploadData(pixels);
    this.owned.push(map);
    this.scenery = this.material(true);
    this.scenery.setProperty('mainTexture', map);
  }

  panorama(parent: Node, centre: number, image: Texture2D): void {
    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    const columns = 16, rows = 6;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= columns; col++) {
        positions.push(centre - 36 + col * 72 / columns, -5 + row * 24 / rows, -10.5);
        uvs.push(col / columns, 0.49 - row / rows * 0.43);
        if (row && col) {
          const index = row * (columns + 1) + col;
          const previous = index - columns - 1;
          indices.push(previous - 1, previous, index, previous - 1, index, index - 1);
        }
      }
    }
    const mesh = utils.createMesh({
      positions, uvs, indices,
    }, undefined, { calculateBounds: true });
    const material = new Material();
    material.initialize({ effectName: 'builtin-unlit', defines: { USE_TEXTURE: true } });
    material.setProperty('mainTexture', image);
    this.owned.push(mesh, material);
    this.model(parent, 'Painted coast beyond the windows', mesh, material);
  }

  private material(texture: boolean): Material {
    const material = new Material();
    material.initialize({
      effectName: 'builtin-unlit',
      defines: { USE_VERTEX_COLOR: true, ...(texture ? { USE_TEXTURE: true } : {}) },
    });
    this.owned.push(material);
    return material;
  }

  shareMesh(shape: SolidMesh): Mesh {
    const mesh = shape.build();
    this.owned.push(mesh);
    return mesh;
  }

  model(parent: Node, name: string, mesh: SolidMesh | Mesh, material = this.neutral): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    const renderer = node.addComponent(MeshRenderer);
    renderer.mesh = mesh instanceof Mesh ? mesh : this.shareMesh(mesh);
    renderer.setSharedMaterial(material, 0);
    return node;
  }

  dispose(): void {
    for (const asset of this.owned.reverse()) asset.destroy();
  }
}
