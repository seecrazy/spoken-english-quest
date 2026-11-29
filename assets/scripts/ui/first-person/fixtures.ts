import { ART } from './forms';
import { SolidMesh } from './meshes';
import { notebook } from './people';

const U = ART.unit;
const ink = '#3B514B', brass = '#CBAB75', wood = '#977051', finish = '#D8BF91';

export function pickupTray(): SolidMesh {
  const mesh = new SolidMesh();
  mesh.bevel([0, -0.017, 0], [U * 1.45, 0.034, U * 1.04], '#80604B', ART.join);
  mesh.bevel([0, 0.003, 0], [U * 1.25, 0.015, U * 0.83], finish, 0.005);
  for (const side of [-1, 1]) {
    mesh.box([0, 0.011, side * U * 0.47], [U * 1.32, 0.030, U * 0.090], wood);
    mesh.box([side * U * 0.672, 0.011, 0], [U * 0.097, 0.03, U * 0.916], wood);
  }
  return mesh;
}

export function interactionFixture(id: string, theme: string, builtIn: boolean, trim: string, surface: string): SolidMesh {
  const mesh = new SolidMesh();
  if (id === 'pickup' || id === 'bag' || id === 'deliver') {
    if (!builtIn) {
      for (const side of [-1, 1]) mesh.bevel([side * U * 0.71, ART.counter * 0.45, 0], [U * 0.22, ART.counter * 0.9, U * 1.3], trim);
      mesh.box([0, U * 0.42, 0], [U * 1.35, U * 0.21, U * 1.14], surface);
      mesh.bevel([0, ART.counter - 0.05, 0], [U * 1.8, 0.10, U * 1.44], finish);
    }
    if (id === 'deliver') {
      mesh.bevel([0, ART.counter + 0.068, 0.01], [U * 1.35, U * 0.42, U * 1.04], surface, ART.join);
      mesh.bevel([0, ART.counter + 0.13, 0.01], [U * 1.5, 0.048, U * 1.14], trim, ART.join);
      mesh.box([0, ART.counter + 0.159, 0.012], [U * 0.85, 0.014, 0.039], ink);
      mesh.box([0, ART.counter + 0.084, U * 0.57], [U * 0.61, 0.061, 0.021], brass);
    } else {
      mesh.bevel([0, ART.counter + 0.024, 0.18], [U * 1.18, 0.047, 0.09], trim, ART.join);
      mesh.box([0, ART.counter + 0.051, 0.18], [U * 0.67, 0.011, 0.046], '#A2CA8A');
    }
    return mesh;
  }
  const board = (id === 'brief' && ['airport', 'campus', 'mall', 'street', 'music'].includes(theme)) ||
    ['board', 'landmark', 'detour'].includes(id);
  if (board) {
    const center = U * 3.84, height = U * 1.76, width = U * 2.54;
    for (const side of [-1, 1]) {
      const x = side * width * 0.38;
      mesh.bevel([x, (center + 0.17) / 2, 0.005], [U * 0.20, center + 0.17, U * 0.21], trim, ART.join);
      mesh.bevel([x, 0.032, 0.034], [U * 0.64, 0.064, U * 1.12], trim, ART.join);
    }
    mesh.bevel([0, center, 0.02], [width, height, U * 0.24], surface);
    mesh.bevel([0, center, 0.064], [width - U * 0.23, height - U * 0.23, 0.048], finish, ART.join);
    mesh.box([0, center + 0.105, 0.094], [width * 0.66, 0.051, 0.012], ink);
    mesh.box([0, center + 0.013, 0.094], [width * 0.66, 0.019, 0.012], '#8C7B62');
    mesh.box([-width * 0.10, center - 0.061, 0.094], [width * 0.46, 0.019, 0.012], '#8C7B62');
    if (id === 'board') mesh.bevel([0, center - height * 0.48, 0.106], [width * 0.95, 0.037, 0.109], trim, ART.join);
    return mesh;
  }
  if (!builtIn) {
    mesh.bevel([0, U * 0.14, 0], [U * 1.49, U * 0.28, U * 1.37], trim);
    mesh.loft([0, 0, 0], [[U * 0.17, U * 0.83, U * 0.71], [U * 0.38, U * 0.75, U * 0.65],
      [ART.counter, U * 1.34, U * 0.97]], surface, 'block');
    mesh.bevel([0, ART.counter - 0.022, 0], [U * 1.70, 0.075, U * 1.23], finish);
  }
  notebook(mesh, 0, ART.counter + 0.031, 0.028, 1.46);
  return mesh;
}

export function doorway(trim: string, finishColor: string): { frame: SolidMesh; door: SolidMesh; hingeX: number } {
  const frame = new SolidMesh(), door = new SolidMesh();
  const width = U * 3.13, height = U * 6.29, timber = U * 0.24;
  for (const side of [-1, 1]) frame.bevel([side * (width + timber) / 2, height / 2, 0], [timber, height, U * 0.72], trim, ART.join);
  frame.bevel([0, height + timber / 2, 0], [width + timber * 2, timber, U * 0.72], trim, ART.join);
  frame.bevel([0, 0.023, 0.008], [width, 0.046, U * 0.71], wood, 0.009);
  const slab = width - 0.034, center = slab / 2;
  door.bevel([center, height / 2 + 0.018, 0], [slab, height - 0.071, U * 0.27], finishColor, ART.join);
  door.bevel([center, height * 0.72, U * 0.14], [slab * 0.60, height * 0.33, U * 0.15], trim, ART.join);
  door.box([center, height * 0.72, U * 0.216], [slab * 0.52, height * 0.29, 0.034], '#8BABA6');
  const lock = slab * 0.82, handleY = height * 0.45;
  door.bevel([lock, handleY, U * 0.18], [0.067, 0.153, 0.038], ink, 0.009);
  door.box([lock, handleY, U * 0.28], [0.039, 0.044, 0.071], brass);
  door.bevel([lock - 0.061, handleY, U * 0.36], [0.158, 0.032, 0.038], brass, 0.006);
  for (const y of [height * 0.26, height * 0.77]) {
    door.cylinder([-0.004, y, U * 0.14], [0.032, 0.104, 0.032], brass);
  }
  return { frame, door, hingeX: -slab / 2 };
}
