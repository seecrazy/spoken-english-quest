import { Graphics } from 'cc';
import type { Node } from 'cc';
import { color, frame } from '../draw';
import { mixColor } from '../venue-design';
import type { Venue } from '../venue-design';

export function paintPlan(parent: Node, cols: number, rows: number, cell: number, venue: Venue): void {
  const width = cols * cell, height = rows * cell;
  const g = frame(parent, 'Illustrated plan surfaces', 0, 0, width, height).addComponent(Graphics);
  const x = (v: number) => v - width / 2;
  const y = (v: number) => height / 2 - v;
  const paint = (left: number, top: number, w: number, h: number, tint: string, radius = 0) => {
    g.fillColor = color(tint);
    if (radius) g.roundRect(x(left), y(top + h), w, h, radius);
    else g.rect(x(left), y(top + h), w, h);
    g.fill();
  };
  const copper = mixColor(venue.accent, '#EAD0B7', 0.43);
  const wall = mixColor(venue.trim, '#40384F', 0.36);
  paint(1, 21, width - 2, height - 17, '#171B376B', 25);
  paint(0, 8, width, height - 13, '#382A44', 22);
  paint(0, 0, width, height - 14, wall, 22);
  paint(4, 4, width - 8, height - 23, copper, 20);
  paint(7, 7, width - 14, height - 29, mixColor(venue.wall, venue.trim, 0.36), 17);
  paint(14, 14, width - 28, height - 42, wall, 14);
  paint(cell - 5, cell - 5, width - cell * 2 + 10, height - cell * 2 + 10, venue.accent, 4);
  const course = venue.footing === 'wood' ? 3 : 1;
  for (let row = course; row < course * (rows - 1); row++) {
    const gap = cell / course;
    const inset = course === 1 ? 0 : row % 3 * cell * 0.31;
    for (let left = cell - inset; left < width - cell; left += cell) {
      const start = Math.max(cell, left), end = Math.min(left + cell, width - cell);
      const tone = ((Math.round(left) + 13 * row) % 17) / 115;
      paint(start, row * gap, end - start - 0.7, gap - 0.8,
        mixColor(venue.floor, row % 3 ? venue.wall : venue.trim, tone));
      if (end - start > 32) paint(start + 7, row * gap + 4, (end - start) * 0.43, 0.8, '#FFF5DE6B');
    }
  }
  for (const window of [1.25, cols / 2 - 0.5, cols - 2.65]) {
    const left = window * cell, top = 46;
    paint(left, 19, 79, 29, wall, 7);
    paint(left + 5, 24, 69, 19, mixColor(venue.key, venue.haze, 0.33), 5);
    paint(left + 38, 24, 3, 19, venue.trim);
    paint(left + 1, top, 77, 3, copper);
    const reach = Math.min(height - cell, top + 4.9 * cell);
    g.fillColor = color(venue.key + (venue.open ? '19' : '33'));
    g.moveTo(x(left + 5), y(cell));
    g.lineTo(x(left + 60), y(cell));
    const drift = window < cols / 2 ? 105 : -100;
    g.lineTo(x(left + drift + 69), y(reach));
    g.lineTo(x(left + drift + 16), y(reach));
    g.close();
    g.fill();
  }
  for (const side of [0, 1]) {
    paint(side ? width - 32 : 23, cell * 1.21, 8, height - cell * 2.5, copper, 4);
    for (let i = 1; i < rows - 1; i += 2) {
      const cy = (i + 0.5) * cell;
      paint(side ? width - 42 : 20, cy - 7, 21, 18, venue.furnishing, 6);
      paint(side ? width - 39 : 23, cy - 9, 15, 10, venue.accent, 4);
    }
  }
}
