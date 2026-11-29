import { Graphics, Node, UITransform, Vec3 } from 'cc';
import type { EventTouch, Label } from 'cc';
import { fieldPlan } from '../../domain/mission/field';
import type { FieldPlan, FieldSpot, FieldTarget } from '../../domain/mission/field';
import { route } from '../../domain/mission/maps';
import type { Tile } from '../../domain/mission/maps';
import { tileProgress } from '../../domain/mission/performance';
import { card, color, frame, text } from '../draw';
import { placeCafeSprite, placeWorldSprite } from '../scene-art';
import { CELL, MapActor } from './map-view';

const WIDTH = 12 * CELL;
const HEIGHT = 9 * CELL;
const schemes = {
  counter: { border: '#233E38', base: '#AD794E', tile: '#BA895C', line: '#DBAE7B', table: '#306354', rim: '#E1BF8A' },
  hall: { border: '#253E50', base: '#657E83', tile: '#879C96', line: '#ACC0B2', table: '#386275', rim: '#C3D4B5' },
  office: { border: '#253D42', base: '#797761', tile: '#989174', line: '#B5A688', table: '#4C6056', rim: '#D3B481' },
};
type Scheme = typeof schemes.office;
const venueColors: Record<string, Partial<Scheme>> = {
  airport: { border: '#284353', base: '#708687', tile: '#8DA19C', line: '#AFC2AF' },
  cafe: { border: '#2A4338', base: '#AA784F', tile: '#C29063', line: '#DEB583' },
  campus: { border: '#324344', base: '#987F54', tile: '#B59B6C', line: '#D2B689' },
  clinic: { border: '#294950', base: '#779593', tile: '#97B0A8', line: '#B6C9BB' },
  home: { border: '#493D48', base: '#86634E', tile: '#AA8364', line: '#D4A981' },
  hotel: { border: '#3A364D', base: '#82706B', tile: '#9D8479', line: '#BC9E88' },
  mall: { border: '#354864', base: '#84949E', tile: '#A2B3BE', line: '#C0D0D2' },
  meeting: { border: '#253D3C', base: '#7A7861', tile: '#978E70', line: '#ADA484' },
  music: { border: '#3D3349', base: '#796176', tile: '#95778A', line: '#AE8C9A' },
  office: { border: '#263C48', base: '#6C7B80', tile: '#879496', line: '#A9B5A9' },
  restaurant: { border: '#4C3836', base: '#A36C51', tile: '#BE8B6C', line: '#DEB288' },
  shop: { border: '#2D4D47', base: '#718776', tile: '#90A087', line: '#ACB89A' },
  street: { border: '#344A47', base: '#727E72', tile: '#939A82', line: '#AEB29B' },
};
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
  private readonly markers = new Map<FieldTarget, Label>();
  private readonly lamp: Node;
  private readonly ticket: Node;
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
  private goal: FieldTarget = 'brief';
  private filedAt?: number;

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

    const objective = this.plan.spots.find((spot) => spot.id === 'deliver')!;
    this.lamp = card(this.root, (objective.x + 0.68) * CELL, (objective.y - 0.02) * CELL, 13, 13, '#CDEA99', 6, '#F1FFD7');
    this.lamp.active = false;
    this.ticket = frame(this.root, 'Filed outcome', (objective.x + 0.1) * CELL, (objective.y - 0.07) * CELL, 44, 44);
    const slip = card(this.ticket, 5, 6, 30, 31, '#FFF0C1', 6, '#B28A55');
    placeWorldSprite(this.ticket, this.plan.style === 'counter' ? 'props/parcel' : 'props/clipboard', 1, 1, 43, 42,
      () => { slip.active = false; });
    this.ticket.active = false;

    for (const spot of this.plan.spots) {
      const label = spot.id === 'speak' ? character : spot.id === 'brief' ? this.plan.brief : this.plan.deliver;
      const x = (spot.x + 0.5) * CELL;
      const y = (spot.y + 0.5) * CELL;
      const area = frame(this.root, `Field ${spot.id}`, x - 48, y - 33, 96, 64);
      const plate = spot.id === 'speak'
        ? card(this.root, x + (spot.x < 6 ? 32 : -128), y - 20, 96, 30, '#233C3B', 7, '#A58D60')
        : card(area, 0, 34, 96, 30, '#233C3B', 7, '#A58D60');
      this.markers.set(spot.id, text(plate, label, 3, 2, 90, 26, 16, '#FFEAC3', true, true));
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
    this.setGoal('brief');
  }

  private room(): void {
    const scheme = { ...schemes[this.plan.style], ...venueColors[this.theme] };
    const drawing = frame(this.root, 'Field surfaces', 0, 0, WIDTH, HEIGHT).addComponent(Graphics);
    const paint = (x: number, y: number, w: number, h: number, tint: string, radius = 0) => {
      drawing.fillColor = color(tint);
      if (radius) drawing.roundRect(x - WIDTH / 2, HEIGHT / 2 - y - h, w, h, radius);
      else drawing.rect(x - WIDTH / 2, HEIGHT / 2 - y - h, w, h);
      drawing.fill();
    };
    paint(0, 0, WIDTH, HEIGHT, '#1C2C33', 22);
    paint(5, 5, WIDTH - 10, HEIGHT - 10, scheme.border, 18);
    paint(11, 11, WIDTH - 22, HEIGHT - 22, '#293F42', 15);
    paint(CELL, CELL, WIDTH - 2 * CELL, HEIGHT - 2 * CELL, scheme.base);
    for (let y = 1; y < 8; y++) {
      for (let x = 1; x < 11; x++) {
        paint(x * CELL, y * CELL, CELL - 1, CELL - 1, (x + y * 2) % 5 > 1 ? scheme.tile : scheme.base, 2);
        paint(x * CELL + (y * 9 % 23) + 5, y * CELL + 9, 16, 1, scheme.line, 1);
        paint(x * CELL + (x * 13 + y * 7) % 23 + 4, y * CELL + 37, 21, 1, '#DDC9A438', 1);
      }
    }
    drawing.fillColor = color('#FFDF9630');
    drawing.moveTo(72 - WIDTH / 2, HEIGHT / 2 - 61);
    drawing.lineTo(147 - WIDTH / 2, HEIGHT / 2 - 61);
    drawing.lineTo(377 - WIDTH / 2, HEIGHT / 2 - 335);
    drawing.lineTo(330 - WIDTH / 2, HEIGHT / 2 - 423);
    drawing.close();
    drawing.fill();
    for (const x of [76, 260, 445]) {
      paint(x, 18, 150, 31, '#192E34', 6);
      paint(x + 5, 22, 140, 19, '#6A9388', 4);
      paint(x + 5, 22, 140, 3, scheme.line, 1);
      paint(x + 73, 22, 3, 19, scheme.rim, 1);
      paint(x + 6, 46, 142, 3, '#D1B483', 1);
    }
    for (const block of this.plan.blocks) {
      const x = block.x * CELL + 3, y = block.y * CELL + 2;
      const w = block.w * CELL - 6, h = block.h * CELL - 5;
      paint(x, y + 7, w, h, '#2134374C', 10);
      paint(x + 4, y + h - 12, w - 8, 15, '#2A40436E', 8);
    }
    for (const spot of this.plan.spots.filter(({ id }) => id !== 'speak')) {
      const x = spot.x * CELL + 5, y = spot.y * CELL + 7;
      paint(x, y, CELL - 10, CELL - 15, scheme.border, 6);
      paint(x + 3, y + 3, CELL - 16, 22, scheme.table, 4);
      paint(x + 10, y + 8, 24, 16, scheme.rim, 3);
      paint(x + 12, y + 11, 16, 2, scheme.line, 1);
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

  setGoal(goal: FieldTarget): void {
    this.goal = goal;
    this.lamp.active = goal === 'deliver';
    for (const [id, label] of this.markers) {
      label.color = color(id === goal ? '#FFF2AC' : '#D4DFCD');
      label.node.parent!.setScale(id === goal ? 1.14 : 1, 1, 1);
    }
  }

  complete(): void {
    this.ticket.active = true;
    this.filedAt = this.time;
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
    if (this.filedAt !== undefined && !this.reduced) {
      const progress = Math.min(1, (this.time - this.filedAt) / 0.3);
      const scale = 0.55 + progress * 0.45 + Math.sin(progress * Math.PI) * 0.3;
      this.ticket.setScale(scale, scale, 1);
    }
    if (this.goal === 'deliver' && !this.reduced) {
      const pulse = 1 + Math.sin(this.time * 5) * 0.23;
      this.lamp.setScale(pulse, pulse, 1);
    }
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
