import type { Tile, WalkingGrid } from './maps';

export type FieldTarget = 'brief' | 'speak';
export type FieldStyle = 'counter' | 'hall' | 'office';
export interface FieldSpot extends Tile { id: FieldTarget }
export interface FieldPlan extends WalkingGrid {
  style: FieldStyle;
  start: Tile;
  spots: FieldSpot[];
  brief: string;
}

const counterNames: Record<string, string> = {
  cafe: 'Menu', restaurant: 'Menu', hotel: 'Booking desk', airport: 'Flight board', clinic: 'Reception', shop: 'Display',
};
const hallNames: Record<string, string> = {
  street: 'Local notice', campus: 'Noticeboard', music: 'Running order', mall: 'Directory',
};

export function fieldPlan(theme: string, variantId: string): FieldPlan {
  const style: FieldStyle = theme in counterNames ? 'counter' : theme in hallNames ? 'hall' : 'office';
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
    ],
    brief: counterNames[theme] ?? hallNames[theme] ?? 'Briefing',
  };
}
