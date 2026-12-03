import type { Node } from 'cc';
import type { ScenarioBrief } from '../domain/scenario';
import { text } from './draw';

export function scenarioCopy(root: Node, brief: ScenarioBrief, x: number, y: number, width: number,
  paper: string, accent: string): number {
  text(root, 'Situation', x, y, width, 30, 21, accent, true);
  text(root, brief.situation, x, y + 35, width, 126, 29, paper);
  text(root, 'Your task', x, y + 166, width, 30, 21, accent, true);
  text(root, brief.task, x, y + 201, width, 112, 29, paper);
  if (!brief.reference) return y + 323;
  text(root, brief.reference.label, x, y + 317, width, 30, 21, accent, true);
  text(root, brief.reference.detail, x, y + 349, width, 72, 27, paper);
  return y + 431;
}
