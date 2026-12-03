import { Node } from 'cc';
import { card, frame, text } from './draw';
import { placeArt } from './scene-art';
import { mixColor } from './venue-design';
import type { Venue } from './venue-design';

export function stageColors(venue: Venue) {
  const background = mixColor('#17182B', venue.trim, 0.31);
  const panel = mixColor('#241D32', venue.trim, 0.39);
  return {
    background, panel, glass: panel + 'EF', edge: mixColor(venue.accent, venue.trim, 0.53) + '8C',
    paper: '#FFF5E8', muted: '#E5D8D6', ink: '#302940',
    accent: mixColor('#FFF0C7', venue.accent, 0.55), alert: '#FFC0AD',
  };
}
export type StageColors = ReturnType<typeof stageColors>;

export function stageButton(parent: Node, label: string, x: number, y: number, w: number, h: number, colors: StageColors,
  action?: () => void, primary = false): Node {
  const control = frame(parent, label, x, y, w, h);
  card(control, 0, 3, w, h - 6, primary ? colors.accent : colors.glass, Math.min((h - 6) / 2, 24), colors.edge);
  text(control, label, 9, 3, w - 18, h - 6, h >= 90 ? 28 : 24,
    primary ? colors.ink : action ? colors.paper : colors.muted, primary, true);
  if (action) control.on(Node.EventType.TOUCH_END, action);
  return control;
}

export function stagePostcard(parent: Node, theme: string, x: number, y: number, size: number, colors: StageColors): void {
  const mount = card(parent, x, y, size + 16, size + 16, colors.glass, 10, colors.edge);
  mount.name = 'Venue postcard';
  placeArt(mount, theme, 8, 8, size);
}
