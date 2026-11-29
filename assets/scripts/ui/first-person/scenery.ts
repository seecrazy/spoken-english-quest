import { TILE_METRES as M } from '../../domain/mission/first-person';
import type { Box, WalkingGrid } from '../../domain/mission/maps';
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

const gold = '#D6A86A', glass = '#6B999A', paper = '#EBD5A4', wood = '#8D654B';
const light = '#F7D5A2', dark = '#293937', soil = '#625645';
const words: Record<string, string> = {
  cafe: 'WILLOW CAFE', airport: 'DEPARTURES', clinic: 'CLINIC', hotel: 'CHECK IN', mall: 'GALLERIA',
  shop: 'GENERAL STORE', restaurant: 'DINING ROOM', campus: 'CAMPUS', office: 'OFFICE',
  meeting: 'MEETING ROOM', home: 'WELCOME', music: 'STUDIO',
};
const glyph: Record<string, string> = {
  A: '25755', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755',
  I: '72227', K: '55655', L: '44447', M: '57755', N: '57775', O: '25552', P: '65644',
  R: '65655', S: '34617', T: '72222', U: '55557', W: '55775', ' ': '00000',
};

function wallSign(mesh: SolidMesh, name: string, x: number, y: number, z: number, trim: string): void {
  const px = Math.min(0.094, 1.12 / name.length);
  const width = (name.length * 4 + 5) * px;
  mesh.box([x, y, z], [width, px * 8.8, 0.15], trim);
  mesh.box([x, y - px * 3.72, z + 0.08], [width * 0.91, 0.016, 0.019], gold);
  for (let letter = 0; letter < name.length; letter++) {
    const codes = glyph[name[letter]] ?? glyph[' '];
    for (let row = 0; row < 5; row++) for (let column = 0; column < 3; column++) {
      if (Number(codes[row]) & (4 >> column)) {
        mesh.box([x + (letter * 4 + column - (name.length * 4 - 2) * 0.5) * px, y + (2 - row) * px, z + 0.091],
          [px * 0.94, px * 0.94, 0.027], light);
      }
    }
  }
}

function furniture(mesh: SolidMesh, block: Box, theme: string, venue: Venue, index: number): void {
  const x = (block.x + (block.w - 1) / 2) * M, z = (block.y + (block.h - 1) / 2) * M;
  const w = block.w * M - 0.17;
  const d = block.h === 1 && block.w > 5 && (theme === 'cafe' || theme === 'airport') ? 0.88 : block.h * M - 0.17;
  if ((theme === 'cafe' || theme === 'airport') && block.w > 5 && block.h > 1) {
    const back = z - d * 0.34;
    mesh.box([x, 0.52, back], [w, 1.04, 0.58], venue.furnishing);
    mesh.box([x, 1.07, back], [w + 0.08, 0.13, 0.67], paper);
    for (let i = 0; i < block.w; i++) {
      const part = x - w * 0.48 + (i + 0.5) * w * 0.96 / block.w;
      mesh.box([part, 0.52, back + 0.31], [0.65, 0.66, 0.084], venue.trim);
      mesh.box([part, 0.71, back + 0.37], [0.25, 0.035, 0.044], gold);
      mesh.cylinder([part, 1.22, back + 0.012], [0.17, 0.17, 0.17],
        ['#CE9F71', '#9AA695', '#E8C293'][i % 3]);
    }
    return;
  }
  if (venue.open && theme === 'street') {
    mesh.box([x, 1.37, z], [w, 2.74, d], venue.wall);
    mesh.box([x, 2.77, z], [w + 0.18, 0.14, d + 0.14], venue.trim);
    mesh.box([x, 0.1, z], [w + 0.12, 0.2, d + 0.12], soil);
    for (const side of [-1, 1]) {
      mesh.box([x + side * w * 0.5, 1.38, z], [0.045, 1.4, d * 0.68], wood);
      mesh.box([x + side * (w * 0.5 + 0.03), 1.47, z], [0.05, 0.8, d * 0.48], glass);
      mesh.box([x + side * (w * 0.5 + 0.14), 2.21, z], [0.4, 0.11, d * 0.8], index % 2 ? '#857591' : '#AB634B');
    }
    return;
  }
  if (theme === 'shop' || theme === 'clinic' || theme === 'campus') {
    const tall = theme === 'shop' ? 1.42 : 1.08;
    mesh.box([x, tall * 0.5, z], [w * 0.88, tall, d * 0.77], venue.furnishing);
    for (let shelf = 0; shelf < 3; shelf++) {
      mesh.box([x, 0.25 + shelf * 0.4, z], [w, 0.085, d], wood);
      for (let i = 0; i < Math.min(10, block.w * 3); i++) {
        const b = x - w * 0.44 + (i + 0.4) * w * 0.9 / Math.min(10, block.w * 3);
        const tint = [paper, '#8CA995', '#AB715D', '#759DA9', '#B18A53'][(i + shelf) % 5];
        mesh.box([b, 0.405 + shelf * 0.4, z + d * 0.43], [0.11, 0.22 + (i % 3) * 0.055, 0.16], tint);
      }
    }
    return;
  }
  const table = ['cafe', 'restaurant', 'home', 'office', 'meeting'].includes(theme) && block.w <= 4
    && (block.h > 1 || theme === 'cafe');
  const height = table ? 0.77 : 1.02;
  if (!table) {
    mesh.box([x, 0.55, z], [w - 0.05, 0.91, d - 0.09], venue.furnishing);
    mesh.box([x, 0.13, z], [w, 0.23, d], dark);
    for (let i = 0; i < block.w * 4; i++) {
      const edge = x - w * 0.47 + (i + 0.5) * w * 0.94 / (block.w * 4);
      mesh.box([edge, 0.59, z + d * 0.48], [0.024, 0.59, 0.065], venue.trim);
    }
    mesh.box([x, 0.96, z], [w + 0.09, 0.047, d + 0.09], gold);
  } else {
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      mesh.box([x + a * w * 0.39, 0.34, z + b * d * 0.37], [0.11, 0.68, 0.11], venue.trim);
    }
  }
  mesh.box([x, height, z], [w + 0.1, 0.12, d + 0.1], table ? wood : paper);
  if (theme === 'cafe' && block.w > 4) {
    const bar = x - w * 0.23;
    mesh.box([bar, 1.28, z], [0.97, 0.42, 0.48], '#D5AF81');
    mesh.box([bar, 1.27, z + 0.25], [0.91, 0.32, 0.046], '#386360');
    mesh.box([bar, 1.48, z], [1.04, 0.065, 0.55], '#F6DAAC');
    for (const delta of [-0.23, 0.23]) {
      mesh.cylinder([bar + delta, 1.12, z + 0.39], [0.13, 0.15, 0.13], '#F3DEB8');
      mesh.box([bar + delta, 1.32, z + 0.293], [0.17, 0.035, 0.025], gold);
    }
  } else if (theme === 'market') {
    for (let i = 0; i < 7; i++) {
      const a = x - w / 3 + i * w / 11;
      mesh.ball([a, 1.21, z + (i % 2 ? 0.17 : -0.04)], [0.2, 0.2, 0.2], i % 2 ? '#B35C4C' : '#9DA951');
    }
  } else {
    mesh.box([x - w * 0.18, height + 0.074, z + 0.18], [0.4, 0.025, 0.26], '#F6DEA2', 12);
    mesh.box([x - w * 0.18, height + 0.093, z + 0.15], [0.34, 0.015, 0.23], '#E7CA9F', -8);
    if (theme !== 'airport') planter(mesh, x + w * 0.26, height + 0.08, z - d * 0.24, 0.65);
  }
}

export function planter(mesh: SolidMesh, x: number, floor: number, z: number, size = 1): void {
  mesh.cylinder([x, floor + size * 0.18, z], [size * 0.44, size * 0.36, size * 0.44], '#98654F');
  mesh.cylinder([x, floor + size * 0.34, z], [size * 0.49, size * 0.05, size * 0.49], '#C18A63');
  for (let leaf = 0; leaf < 5; leaf++) {
    const angle = leaf * 2.4;
    mesh.ball([x + Math.cos(angle) * size * 0.17, floor + size * (0.53 + leaf * 0.035),
      z + Math.sin(angle) * size * 0.17], [size * 0.35, size * 0.37, size * 0.35], ['#56865B', '#83A067', '#42694D'][leaf % 3]);
  }
}

export function buildScenery(grid: WalkingGrid, theme: string, venue: Venue): SolidMesh {
  const mesh = new SolidMesh({ x: grid.cols, y: grid.rows });
  const w = grid.cols * M, l = grid.rows * M, midX = (w - M) * 0.5, midZ = (l - M) * 0.5;
  const north = M * 0.27, south = l - M * 1.22, west = M * 0.27, east = w - M * 1.22;
  const ceiling = 3.82;
  mesh.box([midX, -0.16, midZ], [w + 1, 0.29, l + 1], venue.trim);
  for (let z = 0; z < grid.rows; z++) {
    for (let x = 0; x < grid.cols; x++) {
      const woodFloor = venue.footing === 'wood';
      const floor = venue.open && (x < 2 || x > grid.cols - 3) ? '#788F65' : venue.floor;
      if (woodFloor) {
        for (let plank = 0; plank < 3; plank++) {
          const band = z * M + (plank - 1) * M / 3;
          mesh.box([x * M, -0.034 + (plank % 2) * .002, band], [M - 0.013, 0.066, M / 3 - 0.018],
            (z + x * 3 + plank) % 6 ? floor : '#B5845E');
        }
      } else {
        mesh.box([x * M, -0.033, z * M], [M - 0.018, 0.068, M - 0.018], floor);
      }
    }
  }
  mesh.box([midX, 0.075, north], [w, 0.15, 0.2], venue.trim);
  if (venue.open) {
    mesh.box([midX, 0.67, north], [w, 1.34, 0.28], venue.trim);
    for (let n = 0; n < 10; n++) {
      const x = n * 1.82 - 1;
      const h = 1.4 + (n * 7 % 5) * 0.77;
      mesh.box([x, h / 2, -6 - (n % 3)], [1.58, h, 1.1], n % 2 === 0 ? '#809993' : '#8EA7A8');
      mesh.box([x, h + 0.09, -6 - (n % 3)], [1.67, 0.15, 1.25], '#A6B1A2');
    }
    for (const x of [west + 0.08, east - 0.08]) for (let z = 1; z < grid.rows - 1; z += 3) {
      planter(mesh, x, 0, z * M, 0.85);
    }
  } else {
    for (const x of [west, east]) {
      mesh.box([x, ceiling * 0.5, midZ], [0.2, ceiling, l], venue.wall);
      mesh.box([x, 0.085, midZ], [0.24, 0.17, l], venue.trim);
      mesh.box([x, 1.01, midZ], [0.24, 0.12, l], venue.trim);
      for (let r = 1; r < grid.rows; r += 3) {
        mesh.box([x, 1.97, r * M], [0.31, 3.9, 0.15], venue.trim);
      }
    }
    mesh.box([midX, ceiling / 2, south], [w, ceiling, 0.22], venue.wall);
    mesh.box([midX, 1.0, north], [w, 2.0, 0.22], venue.wall);
    mesh.box([midX, 1.09, north + 0.11], [w, 0.13, 0.15], venue.trim);
    mesh.box([midX, 3.34, north], [w, 0.98, 0.21], venue.wall);
    if (words[theme]) wallSign(mesh, words[theme], midX, 3.34, north + 0.14, venue.trim);
    for (let i = 1; i < grid.cols - 1; i++) {
      const x = i * M;
      mesh.box([x, 2.39, north + 0.09], [0.105, 1.16, 0.23], venue.trim);
      mesh.box([x + 0.41, 2.38, north - 0.12], [1.15, 0.96, 0.095], i % 3 ? '#86AFAC' : '#7E9CAD');
      mesh.box([x + 0.41, 2.68, north - 0.063], [1.12, 0.28, 0.026], '#A3C2BA');
      mesh.box([x + 0.41, 2.15, north + 0.015], [1.15, 0.05, 0.09], '#ACC7B8');
    }
    for (const x of [west, east]) for (let z = 3; z < grid.rows - 2; z += 3) {
      const inset = x === west ? 1 : -1;
      mesh.box([x + inset * 0.125, 1.96, z * M], [0.11, 0.78, 0.79], venue.trim);
      mesh.box([x + inset * 0.19, 1.96, z * M], [0.026, 0.68, 0.67], gold);
      mesh.box([x + inset * 0.211, 2.014, z * M], [0.032, 0.52, 0.52], z % 2 ? '#75908A' : '#AA7A62');
      mesh.box([x + inset * 0.229, 1.85, z * M], [0.017, 0.078, 0.45], paper);
    }
    mesh.box([midX, ceiling + 0.02, midZ], [w, 0.14, l], '#D9C8A2');
    for (let r = 1; r < grid.rows; r += 2) {
      mesh.box([midX, ceiling - 0.11, r * M], [w, 0.15, 0.11], venue.trim);
    }
  }
  for (const x of [2.7, grid.cols - 3.7]) for (const z of [2.8, grid.rows - 4.1]) {
    const wx = x * M, wz = z * M;
    if (venue.open) mesh.cylinder([wx, 1.58, wz], [0.075, 3.1, 0.075], venue.trim);
    else mesh.cylinder([wx, 3.49, wz], [0.035, 0.52, 0.035], '#584930');
    mesh.cylinder([wx, 3.1, wz], [0.72, 0.23, 0.72], venue.trim);
    mesh.cylinder([wx, 2.97, wz], [0.62, 0.045, 0.62], light);
    mesh.cylinder([wx, 2.93, wz], [0.18, 0.05, 0.18], '#FFF2C6');
  }
  grid.blocks.forEach((box, index) => furniture(mesh, box, theme, venue, index));
  planter(mesh, (grid.cols - 1.5) * M, 0, 4.6 * M, 1.03);
  return mesh;
}
