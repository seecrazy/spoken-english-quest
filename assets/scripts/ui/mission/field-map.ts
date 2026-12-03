import { Graphics, Node, UITransform, Vec3 } from 'cc';
import type { EventTouch } from 'cc';
import { fieldPlan } from '../../domain/mission/field';
import type { FieldPlan, FieldSpot, FieldTarget } from '../../domain/mission/field';
import { route } from '../../domain/mission/maps';
import type { Tile } from '../../domain/mission/maps';
import { tileProgress } from '../../domain/mission/performance';
import { card, color, frame, text } from '../draw';
import { placeCafeSprite, placeWorldSprite } from '../scene-art';
import { CELL, MapActor } from './map-view';
import { paintPlan } from './plan-surface';
import { venueDesign } from '../venue-design';

const WIDTH = 12 * CELL;
const HEIGHT = 9 * CELL;
const fixtures: Record<string, string> = {
  airport: 'info', campus: 'bookshelf', clinic: 'cabinet', hotel: 'info', mall: 'info',
  restaurant: 'fruit', shop: 'shelf', street: 'info',
};
const wallFixtures: Record<string, string> = {
  airport: 'departures', cafe: 'awning', campus: 'bookshelf', clinic: 'cabinet', home: 'door',
  hotel: 'door', mall: 'elevator', restaurant: 'awning', street: 'awning',
};

export class FieldMap {
  readonly plan: FieldPlan;
  private readonly root: Node;
  private readonly player: MapActor;
  private readonly host: MapActor;
  private readonly ink: Graphics;
  private readonly plant: Node;
  private readonly theme: string;
  private readonly layers: { node: Node; floor: number }[];
  private readonly playerLayer: { node: Node; floor: number };
  private readonly canMove: () => boolean;
  private readonly reached: (spot: FieldTarget) => void;
  private readonly reduced: boolean;
  private position: Tile;
  private steps: Tile[] = [];
  private destination?: FieldSpot;
  private stride = 0;
  private firstStep = true;
  private time = 0;

  constructor(root: Node, theme: string, variant: string, character: string,
    reduced: boolean, canMove: () => boolean, reached: (spot: FieldTarget) => void) {
    this.plan = fieldPlan(theme, variant);
    this.theme = theme;
    this.position = this.plan.start;
    this.root = frame(root, 'Field map', 39, 204, WIDTH, HEIGHT);
    this.reduced = reduced;
    this.canMove = canMove;
    this.reached = reached;
    this.room();
    this.ink = frame(this.root, 'Walking route', 0, 0, WIDTH, HEIGHT).addComponent(Graphics);
    const depth = frame(this.root, 'Scene objects and characters', 0, 0, WIDTH, HEIGHT);
    this.layers = this.furnish(depth);
    const plantX = this.plan.start.x < 6 ? 543 : 73;
    this.plant = placeCafeSprite(depth, 'olive', plantX, 12, 42, 54);
    this.layers.push({ node: this.plant, floor: 62 });
    this.host = new MapActor(depth, character);
    const spot = this.plan.spots.find(({ id }) => id === 'speak')!;
    const host = this.plan.style === 'counter' ? { x: spot.x, y: spot.y - 1.1 }
      : { x: spot.x + (spot.x < 6 ? -0.3 : 0.3), y: spot.y };
    this.host.place(host, 0, false, 0, HEIGHT);
    this.layers.push({ node: this.host.node, floor: (host.y + 0.85) * CELL });
    this.player = new MapActor(depth, 'player');
    this.player.place(this.position, 0, false, 0, HEIGHT);
    this.playerLayer = { node: this.player.node, floor: (this.position.y + 0.85) * CELL };
    this.layers.push(this.playerLayer);
    this.sortDepth();

    for (const spot of this.plan.spots) {
      const label = spot.id === 'speak' ? character : this.plan.brief;
      const x = (spot.x + 0.5) * CELL;
      const y = (spot.y + 0.5) * CELL;
      const area = frame(this.root, `Field ${spot.id}`, x - 48, y - 33, 96, 64);
      const plate = spot.id === 'speak'
        ? card(this.root, x + (spot.x < 6 ? 32 : -128), y - 20, 96, 30, '#26223AEF', 12, '#D6AC859F')
        : card(area, 0, 34, 96, 30, '#26223AEF', 12, '#D6AC859F');
      const speaking = spot.id === 'speak';
      text(plate, label, 3, 2, 90, 26, 16, speaking ? '#FFF2AC' : '#D4DFCD', true, true);
      if (speaking) plate.setScale(1.14, 1, 1);
      const approach = (event: EventTouch) => {
        event.propagationStopped = true;
        this.walk(spot, spot);
      };
      area.on(Node.EventType.TOUCH_END, approach);
      if (spot.id === 'speak') plate.on(Node.EventType.TOUCH_END, approach);
    }
    this.root.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      const point = event.getUILocation();
      const local = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
      this.walk({ x: Math.floor((local.x + WIDTH / 2) / CELL), y: Math.floor((HEIGHT / 2 - local.y) / CELL) });
    });
  }

  private room(): void {
    const venue = venueDesign(this.theme);
    paintPlan(this.root, this.plan.cols, this.plan.rows, CELL, venue);
    const drawing = frame(this.root, 'Field surfaces', 0, 0, WIDTH, HEIGHT).addComponent(Graphics);
    const paint = (x: number, y: number, w: number, h: number, tint: string, radius = 0) => {
      drawing.fillColor = color(tint);
      if (radius) drawing.roundRect(x - WIDTH / 2, HEIGHT / 2 - y - h, w, h, radius);
      else drawing.rect(x - WIDTH / 2, HEIGHT / 2 - y - h, w, h);
      drawing.fill();
    };
    for (const block of this.plan.blocks) {
      const x = block.x * CELL + 3, y = block.y * CELL + 2;
      const w = block.w * CELL - 6, h = block.h * CELL - 5;
      paint(x, y + 7, w, h, '#2134374C', 10);
      paint(x + 4, y + h - 12, w - 8, 15, '#2A40436E', 8);
    }
    for (const spot of this.plan.spots.filter(({ id }) => id !== 'speak')) {
      const x = spot.x * CELL + 5, y = spot.y * CELL + 7;
      paint(x, y, CELL - 10, CELL - 15, venue.trim, 6);
      paint(x + 3, y + 3, CELL - 16, 22, venue.furnishing, 4);
      paint(x + 10, y + 8, 24, 16, venue.accent, 3);
      paint(x + 12, y + 11, 16, 2, venue.wall, 1);
    }
  }

  private furnish(parent: Node): { node: Node; floor: number }[] {
    const result: { node: Node; floor: number }[] = [];
    const put = (name: string, x: number, y: number, w: number, h: number, floor: number) => {
      result.push({ node: placeWorldSprite(parent, `props/${name}`, x, y, w, h), floor });
    };
    for (const block of this.plan.blocks) {
      const x = block.x * CELL, y = block.y * CELL;
      const width = block.w * CELL, floor = (block.y + block.h) * CELL;
      if (block.w > 5) {
        for (let j = 0; j < 3; j++) put('counter', x + j * width / 3 + 2, y - 32, width / 3 - 4, 91, floor);
        continue;
      }
      const defaultFixture = this.plan.style === 'hall' ? 'info' : 'table';
      const name = block.w > 2 ? 'table' : (fixtures[this.theme] ?? defaultFixture);
      put(name, x + 1, y - 10, width - 2, block.h * CELL + 18, floor);
    }
    const wallFixture = wallFixtures[this.theme];
    if (wallFixture) put(wallFixture, 252, 12, 166, 84, 96);
    const brief = this.plan.spots.find(({ id }) => id === 'brief')!;
    put('board', brief.x * CELL + 1, brief.y * CELL - 14, CELL - 2, 60, (brief.y + 0.8) * CELL);
    return result;
  }

  private sortDepth(): void {
    this.layers.sort((a, b) => a.floor - b.floor);
    for (const [index, layer] of this.layers.entries()) {
      if (layer.node.getSiblingIndex() !== index) layer.node.setSiblingIndex(index);
    }
  }

  private walk(tile: Tile, target?: FieldSpot): void {
    if (!this.canMove()) return;
    const next = this.stride > 0 ? this.steps[0] : undefined;
    const path = route(this.plan, next ?? this.position, tile, Boolean(target));
    if (!path) return;
    this.steps = next ? [next, ...path] : path;
    if (!next) this.firstStep = true;
    this.destination = target;
    this.ink.clear();
    this.ink.fillColor = color('#FFECB3C8');
    for (const step of this.steps) {
      this.ink.ellipse((step.x + 0.5) * CELL - WIDTH / 2, HEIGHT / 2 - (step.y + 0.6) * CELL, 3.5, 3);
      this.ink.fill();
    }
    if (!this.steps.length) this.arrive();
  }

  update(dt: number, speaking = false, listening = false): void {
    const elapsed = Math.min(dt, 0.06);
    this.time += elapsed;
    if (!this.reduced) this.plant.angle = Math.sin(this.time * 1.7) * 1.7;
    this.host.speaking(speaking, this.time, this.reduced);
    this.player.speaking(listening, this.time, this.reduced);
    const step = this.steps[0];
    if (!step) return;
    const progress = Math.min(1, this.stride + elapsed / 0.13);
    this.stride = progress;
    const from = this.position;
    const placed = tileProgress(progress, this.firstStep, this.steps.length === 1);
    this.player.place({ x: from.x + (step.x - from.x) * placed, y: from.y + (step.y - from.y) * placed },
      this.time, !this.reduced && progress < 1, step.x - from.x, HEIGHT);
    this.playerLayer.floor = (from.y + (step.y - from.y) * placed + 0.85) * CELL;
    this.sortDepth();
    if (progress < 1) return;
    this.position = step;
    this.steps.shift();
    this.firstStep = false;
    this.stride = 0;
    if (!this.steps.length) this.arrive();
  }

  private arrive(): void {
    this.ink.clear();
    const target = this.destination;
    this.destination = undefined;
    if (!target) return;
    this.player.look(target.x - this.position.x);
    if (target.id === 'speak') this.host.look(this.position.x - target.x);
    this.reached(target.id);
  }
}
