import type { Tile, WalkingGrid } from './maps';

export type FieldTarget = 'brief' | 'speak' | 'deliver';
export type FieldStyle = 'counter' | 'hall' | 'office';
export interface FieldSpot extends Tile { id: FieldTarget }
export interface FieldPlan extends WalkingGrid {
  style: FieldStyle;
  start: Tile;
  spots: FieldSpot[];
  brief: string;
  deliver: string;
  completed: string;
}

const counterNames: Record<string, [string, string, string]> = {
  cafe: ['Menu', 'Collect order', 'Order collected'], restaurant: ['Menu', 'Confirm order', 'Order confirmed'],
  hotel: ['Booking desk', 'Collect record', 'Record collected'], airport: ['Flight board', 'Check travel plan', 'Travel plan confirmed'],
  clinic: ['Reception', 'Check visit details', 'Visit details confirmed'], shop: ['Display', 'Collect receipt', 'Receipt collected'],
};
const hallNames: Record<string, [string, string, string]> = {
  street: ['Local notice', 'Mark next stop', 'Next stop recorded'], campus: ['Noticeboard', 'Post your response', 'Response posted'],
  music: ['Running order', 'Update running order', 'Running order updated'],
  mall: ['Directory', 'Confirm meeting point', 'Meeting point confirmed'],
};

export function fieldPlan(theme: string, variantId: string): FieldPlan {
  const style: FieldStyle = theme in counterNames ? 'counter' : theme in hallNames ? 'hall' : 'office';
  const names = counterNames[theme] ?? hallNames[theme] ?? ['Briefing', 'File the outcome', 'Outcome filed'];
  const mirrored = variantId.endsWith('_B');
  const upper = variantId.endsWith('_C');
  const x = (column: number) => mirrored ? 11 - column : column;
  const blocks = style === 'counter' ? [{ x: 2, y: 3, w: 8, h: 1 }, { x: 2, y: 6, w: 2, h: 1 }]
    : style === 'hall' ? [{ x: 3, y: 3, w: 2, h: 2 }, { x: 7, y: 5, w: 2, h: 1 }]
    : [{ x: 4, y: 4, w: 4, h: 2 }, { x: 2, y: 2, w: 2, h: 1 }];
  return {
    style, cols: 12, rows: 9, start: { x: x(5), y: 7 },
    blocks: blocks.map((block) => mirrored ? { ...block, x: 12 - block.x - block.w } : block),
    spots: [
      { id: 'brief', x: x(2), y: upper ? 5 : 7 },
      { id: 'speak', x: x(style === 'counter' ? 6 : 8), y: style === 'counter' ? 4 : 2 },
      { id: 'deliver', x: x(10), y: upper ? 3 : 6 },
    ],
    brief: names[0], deliver: names[1], completed: names[2],
  };
}
