import type { Fixture } from '../../domain/mission/world-props';
import { ART } from './forms';
import { SolidMesh } from './meshes';

const edge = ART.join;
const wood = '#A67C5C', paper = '#F0DBB6', ink = '#566261', metal = '#596C67', amber = '#DAB072';

export const propHitHeight: Record<Fixture, number> = {
  sign: 0.306, paper: 0.060, terminal: 0.106, bell: 0.106, lamp: 0.132,
  seat: 0.48, door: 1.06, shelf: 0.25, clock: 0.22, cup: 0.11,
  roadworks: 0.89,
};

export function propMesh(fixture: Fixture, trim: string, standHeight = 0): SolidMesh {
  const mesh = new SolidMesh();
  if (standHeight > 0.35) {
    mesh.bevel([0, -standHeight + 0.038, 0], [0.38, 0.076, 0.29], trim, edge);
    mesh.bevel([0, -standHeight / 2, 0], [0.09, standHeight, 0.11], trim, edge);
    mesh.bevel([0, -0.021, 0], [0.37, 0.042, 0.28], wood, edge);
  }
  switch (fixture) {
    case 'roadworks':
      for (const side of [-1, 1]) {
        mesh.bevel([side * 0.46, 0.058, 0], [0.21, 0.117, 0.48], metal, edge);
        mesh.bevel([side * 0.46, 0.42, 0], [0.09, 0.80, 0.11], '#A7613D', edge);
      }
      mesh.bevel([0, 0.66, 0], [1.14, 0.22, 0.11], '#C06A3E', edge);
      for (const x of [-0.44, -0.22, 0, 0.22, 0.44]) mesh.box([x, 0.66, 0.062], [0.095, 0.15, 0.014], '#F3D8A5');
      mesh.bevel([0, 0.978, -0.012], [0.59, 0.34, 0.082], trim, edge);
      mesh.box([0, 0.978, 0.037], [0.50, 0.27, 0.019], '#EDB552');
      for (const y of [0.93, 1.023]) mesh.box([0, y, 0.049], [0.31, 0.032, 0.012], '#513B30');
      break;
    case 'sign':
      for (const side of [-1, 1]) mesh.bevel([side * 0.22, 0.11, 0.01], [0.045, 0.22, 0.09], wood, edge);
      mesh.bevel([0, 0.29, 0], [0.57, 0.37, 0.075], trim, edge);
      mesh.bevel([0, 0.292, 0.039], [0.50, 0.31, 0.019], paper, 0.008);
      mesh.box([0, 0.373, 0.052], [0.38, 0.049, 0.014], ink);
      for (const [i, w] of [0.36, 0.28, 0.32].entries()) mesh.box([-(0.36 - w) / 2, 0.307 - i * 0.042, 0.053], [w, 0.014, 0.009], '#8B795C');
      break;
    case 'paper':
      mesh.bevel([0, 0.023, 0], [0.32, 0.044, 0.27], wood, edge, 8);
      mesh.bevel([0, 0.052, 0.006], [0.26, 0.023, 0.23], paper, 0.005, 8);
      mesh.box([0, 0.073, -0.088], [0.103, 0.021, 0.034], amber, 8);
      for (let i = 0; i < 3; i++) mesh.box([0.004, 0.065, -0.037 + i * 0.035], [0.17 - i * 0.025, 0.006, 0.012], ink, 8);
      break;
    case 'terminal':
      mesh.bevel([0, 0.054, 0], [0.24, 0.108, 0.29], metal, edge);
      mesh.bevel([0, 0.108, -0.019], [0.21, 0.028, 0.23], trim, edge);
      mesh.bevel([0, 0.124, -0.046], [0.166, 0.010, 0.103], '#97B7AA', 0.004);
      mesh.box([0, 0.125, 0.063], [0.135, 0.010, 0.032], '#DCC08C');
      break;
    case 'bell':
      mesh.cylinder([0, 0.021, 0], [0.235, 0.042, 0.235], wood);
      mesh.loft([0, 0, 0], [[0.032, 0.20, 0.20], [0.080, 0.189, 0.189], [0.113, 0.129, 0.129], [0.130, 0.069, 0.069]], amber, 'soft');
      break;
    case 'lamp':
      mesh.bevel([0, 0.046, 0], [0.25, 0.092, 0.18], trim, edge);
      mesh.bevel([0, 0.13, -0.005], [0.23, 0.131, 0.12], metal, edge);
      mesh.box([0, 0.132, 0.058], [0.165, 0.065, 0.018], '#708C79');
      break;
    case 'seat':
      for (const x of [-0.172, 0.172]) for (const z of [-0.154, 0.153])
        mesh.bevel([x, 0.21, z], [0.049, 0.42, 0.052], trim, 0.007);
      mesh.bevel([0, 0.43, 0.015], [0.44, 0.082, 0.45], wood, edge);
      for (const x of [-0.165, 0.165]) mesh.bevel([x, 0.625, -0.17], [0.049, 0.42, 0.056], trim, 0.007);
      mesh.bevel([0, 0.78, -0.17], [0.43, 0.14, 0.07], wood, edge);
      break;
    case 'shelf':
      mesh.bevel([0, 0.047, 0], [0.55, 0.094, 0.30], wood, edge);
      for (const x of [-0.212, 0.215]) mesh.bevel([x, 0.15, 0], [0.058, 0.24, 0.27], trim, edge);
      for (const [i, color] of ['#AE7959', '#859C83', '#D3AC71'].entries())
        mesh.bevel([-0.11 + i * 0.11, 0.19, 0.012], [0.087, 0.23 + i * 0.037, 0.185], color, 0.008, -5 + i * 4);
      break;
    case 'clock':
      mesh.bevel([0, 0.23, 0], [0.39, 0.40, 0.07], trim, 0.046);
      mesh.bevel([0, 0.23, 0.042], [0.323, 0.334, 0.021], paper, 0.038);
      mesh.box([0, 0.263, 0.055], [0.017, 0.107, 0.013], metal);
      mesh.box([0.042, 0.224, 0.056], [0.098, 0.016, 0.012], metal);
      break;
  }
  return mesh;
}

export function propIndicator(fixture: 'lamp' | 'bell'): SolidMesh {
  const mesh = new SolidMesh();
  if (fixture === 'bell') mesh.cylinder([0, 0.141, 0], [0.062, 0.033, 0.062], '#F1CE8C');
  else mesh.bevel([0, 0.131, 0.068], [0.16, 0.061, 0.01], '#C9E5A0', 0.004);
  return mesh;
}

export function decisionBoardMesh(): SolidMesh {
  const mesh = new SolidMesh();
  for (const side of [-1, 1]) {
    mesh.bevel([side * 0.83, 0.54, -0.067], [0.084, 1.08, 0.13], metal, edge);
    mesh.box([side * 0.83, 0.074, 0.025], [0.22, 0.14, 0.37], metal);
  }
  mesh.bevel([0, 1.53, 0], [1.94, 1.11, 0.14], '#314C48', edge);
  mesh.bevel([0, 1.53, 0.079], [1.80, 0.98, 0.042], '#D9D5BC', edge);
  mesh.box([0, 1.78, 0.102], [1.57, 0.021, 0.019], metal);
  mesh.bevel([0, 1.011, 0.14], [1.84, 0.064, 0.18], wood, edge);
  for (const x of [-0.53, 0, 0.53]) mesh.bevel([x, 1.89, 0.113], [0.32, 0.14, 0.031], '#617A70', edge);
  for (const x of [-0.62, -0.21, 0.21, 0.62]) mesh.bevel([x, 1.16, 0.113], [0.25, 0.10, 0.031], '#687369', edge);
  return mesh;
}

export function boardMarker(shade: string, width: number): SolidMesh {
  const mesh = new SolidMesh();
  mesh.bevel([0, 0, 0], [width, 0.082, 0.041], shade, edge);
  return mesh;
}
