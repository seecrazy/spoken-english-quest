import { Graphics, Node, Sprite, Vec3 } from 'cc';
import type { Order } from '../../domain/mission/coffee';
import type { Hotspot, MapSpec, Target, Tile } from '../../domain/mission/maps';
import type { MissionSession } from '../../domain/mission/session';
import { PLANS } from '../../domain/mission/meeting';
import { card, color, frame, text } from '../draw';
import { placeCafeSprite, placeWorldSprite } from '../scene-art';
import { CafeStage } from './cafe-stage';
import type { EventTouch, Label } from 'cc';

export const CELL = 56;
export const MAP_X = 39;
export const MAP_Y = 215;
const W = CELL * 12;
const H = CELL * 13;

const environment = {
  airport: { floor: '#7DA4AB', floorAlt: '#83ADB1', wall: '#255066', trim: '#BCE4EA' },
  meeting: { floor: '#758E7B', floorAlt: '#7E9C85', wall: '#294B4D', trim: '#426968' },
  street: { floor: '#A8AB8F', floorAlt: '#B2B49B', wall: '#314B4C', trim: '#708D83' },
  mall: { floor: '#9FAEB6', floorAlt: '#ACBCC1', wall: '#303F5E', trim: '#71869F' },
  store: { floor: '#80A094', floorAlt: '#92AFA0', wall: '#284A4D', trim: '#67908D' },
  market: { floor: '#B09E7B', floorAlt: '#BDAC8A', wall: '#4C4B43', trim: '#807459' },
};

const roles: Record<string, { skin: string; hair: string; clothes: string }> = {
  player: { skin: '#DA9C6F', hair: '#2D262A', clothes: '#DC6446' },
  Lily: { skin: '#E1AE85', hair: '#302828', clothes: '#F4BA54' },
  Morgan: { skin: '#9D603B', hair: '#28266A', clothes: '#57B7AF' },
  Avery: { skin: '#C98C66', hair: '#392729', clothes: '#D786C2' },
  Alex: { skin: '#CC895E', hair: '#3A2E31', clothes: '#A9C984' },
  Priya: { skin: '#AF714D', hair: '#332742', clothes: '#D783AD' },
  Jordan: { skin: '#C58967', hair: '#382B30', clothes: '#EBAB63' },
  Maya: { skin: '#BD805B', hair: '#392643', clothes: '#ECD099' },
  Sam: { skin: '#E1AA86', hair: '#403D4D', clothes: '#85C5BB' },
  Tom: { skin: '#E6A77E', hair: '#362E29', clothes: '#6B91B1' },
};
function disk(pen: Graphics, x: number, y: number, w: number, h: number, tint: string): void {
  pen.fillColor = color(tint);
  pen.ellipse(x, y, w, h);
  pen.fill();
}

function rect(pen: Graphics, x: number, y: number, w: number, h: number, fill: string, radius = 0): void {
  pen.fillColor = color(fill);
  if (radius) pen.roundRect(x, y, w, h, radius);
  else pen.rect(x, y, w, h);
  pen.fill();
}

type Paint = (x: number, y: number, w: number, h: number, fill: string, radius?: number) => void;

function navigationFloor(node: Node, id: 'street' | 'mall', r: Paint): void {
  const street = id === 'street';
  if (street) {
    r(56, 325, 560, 60, '#818D81', 4);
    for (let i = 0; i < 11; i++) r(66 + i * 50, 350, 28, 4, '#C9C8A2', 2);
    for (let i = 0; i < 5; i++) r(282 + i * 19, 325, 10, 56, '#EBE1BC', 2);
    r(57, 405, 166, 99, '#77988A', 15);
    r(451, 405, 164, 99, '#799F8C', 15);
    for (const x of [81, 153, 471, 537]) {
      r(x + 12, 453, 14, 29, '#795D51', 4);
      r(x, 419, 46, 43, '#406D5B', 16);
      r(x + 4, 421, 32, 28, '#689B78', 12);
    }
    for (const [x, name, tint] of [[58, 'LIBRARY', '#426962'], [449, 'FLOWERS', '#834C64']] as const) {
      r(x, 113, 165, 110, '#494D4D', 10);
      r(x + 3, 106, 159, 94, tint, 8);
      r(x + 16, 155, 133, 30, '#C6D6AC', 5);
      text(node, name, x + 7, 108, 151, 39, 22, '#FFF0C5', true, true);
    }
    r(125, 300, 144, 34, '#955F50', 6);
    for (let i = 0; i < 8; i++) r(127 + i * 17, 303, 15, 15, i % 2 ? '#F1D2A2' : '#CC805F', 3);
  } else {
    r(394, 56, 222, 617, '#BCCCCC');
    r(440, 112, 166, 112, '#607586', 9);
    r(462, 124, 53, 74, '#B9D6D7', 4);
    r(529, 124, 53, 74, '#B9D6D7', 4);
    r(99, 113, 120, 112, '#53627F', 7);
    text(node, 'CINEMA', 108, 137, 104, 53, 20, '#FBDFAD', true, true);
    for (const x of [114, 282]) {
      r(x, 278, 110, 159, '#678591', 18);
      r(x + 8, 286, 94, 140, '#A8C7C6', 15);
      for (let i = 0; i < 4; i++) r(x + 16, 305 + i * 23, 78, 3, '#668D95', 2);
    }
    r(468, 225, 124, 88, '#446B7A', 8);
    r(479, 235, 102, 64, '#D0DBCF', 6);
    r(528, 238, 4, 60, '#668996', 2);
    r(259, 532, 123, 41, '#527387', 10);
    r(264, 530, 113, 29, '#CAE0D7', 9);
  }
}

function shoppingFloor(node: Node, id: 'store' | 'market', r: Paint): void {
  if (id === 'store') {
    r(113, 112, 390, 110, '#365A61', 12);
    for (let i = 0; i < 7; i++) {
      const x = 121 + 54 * i;
      r(x, 121, 46, 91, '#B9D2CE', 6);
      r(x + 6, 152, 33, 3, '#6E9398', 2);
      for (let j = 0; j < 3; j++) {
        r(x + 6 + j * 12, 165, 9, 27, j % 2 ? '#CD8B53' : '#518D9D', 3);
        r(x + 8 + j * 12, 160, 5, 6, '#F3E8CC', 2);
      }
    }
    for (const [x, y] of [[112, 280], [336, 336]]) {
      r(x, y, 112, 162, '#4F665B', 12);
      for (let i = 0; i < 5; i++) {
        r(x + 4, y + 9 + i * 29, 104, 24, '#A9AF81', 5);
        for (let j = 0; j < 4; j++) r(x + 12 + j * 23, y + 13 + i * 29, 16, 13, (j + i) % 2 ? '#CC9369' : '#77A89B', 3);
      }
    }
    r(504, 448, 112, 54, '#385556', 9);
    r(511, 450, 99, 40, '#D6C39F', 9);
    r(566, 452, 29, 17, '#304956', 4);
    text(node, 'COLD DRINKS', 168, 65, 280, 41, 24, '#F4F1CB', true, true);
    return;
  }
  for (const [x, y, tint] of [[58, 112, '#A45949'], [394, 112, '#426F60']] as const) {
    r(x, y, 220, 109, '#72644F', 11);
    r(x + 2, y + 2, 216, 37, tint, 8);
    for (let i = 0; i < 6; i++) r(x + 7 + i * 35, y + 4, 15, 32, '#EDCCA1', 4);
    r(x + 13, y + 55, 194, 47, '#D09D6A', 6);
    for (let i = 0; i < 6; i++) r(x + 23 + i * 30, y + 64, 21, 20, i % 2 ? '#D57856' : '#90A75E', 7);
  }
  for (const [x, y, w] of [[335, 392, 169], [112, 448, 112]]) {
    r(x, y, w, 109, '#6F664E', 11);
    r(x + 5, y + 5, w - 10, 84, '#A9956D', 10);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) r(x + 13 + i * (w - 20) / 4, y + 14 + j * 29, 17, 19, (i + j) % 2 ? '#6C9567' : '#CB805B', 6);
  }
  text(node, 'FARMERS MARKET', 170, 60, 332, 46, 27, '#F3E5BD', true, true);
}

function floor(parent: Node, spec: MapSpec): void {
  if (spec.id === 'cafe') return;
  const node = frame(parent, 'Room floor', 0, 0, W, H);
  const pen = node.addComponent(Graphics);
  const theme = environment[spec.id];
  const r = (x: number, y: number, w: number, h: number, fill: string, radius = 0) =>
    rect(pen, x - W / 2, H / 2 - y - h, w, h, fill, radius);

  r(0, 0, W, H, '#182C32', 22);
  r(5, 5, W - 10, H - 10, theme.wall, 18);
  r(10, 10, W - 20, H - 20, '#263C42', 15);
  r(CELL - 6, CELL - 6, W - CELL * 2 + 12, H - CELL * 2 + 12, theme.wall, 6);
  r(CELL, CELL, W - CELL * 2, H - CELL * 2, theme.floor);
  for (let y = 1; y < spec.rows - 1; y++) {
    for (let x = 1; x < spec.cols - 1; x++) {
      r(x * CELL, y * CELL, CELL - 1, CELL - 1, (x + y * 2) % 5 > 1 ? theme.floor : theme.floorAlt, 2);
      r(x * CELL + 7 + (y * 11 + x * 3) % 17, y * CELL + 11, 20, 1, '#F3E4BC30');
    }
  }
  for (let x = 1; x < 11; x += 2) {
    r(x * CELL + 8, 17, 96, 23, theme.trim, 4);
    r(x * CELL + 17, 21, 70, 9, '#ADDBDD', 3);
    r(x * CELL + 15, 35, 84, 3, '#FBDE9B88', 1);
  }
  if (spec.id === 'street' || spec.id === 'mall') {
    navigationFloor(node, spec.id, r);
    return;
  }
  if (spec.id === 'store' || spec.id === 'market') {
    shoppingFloor(node, spec.id, r);
    return;
  }
  if (spec.id !== 'meeting') {
    const length = 448;
    r(56, 56, length, 172, '#406879');
    r(58, 224, length - 4, 63, '#352F36', 9);
    r(58, 224, length - 4, 49, '#EBD1A2', 9);
    for (const x of [87, 142, 199]) {
      r(x, 95, 32, 43, '#D8BB89', 5);
      r(x + 4, 101, 24, 14, '#BD7456', 3);
    }
    r(78, 165, 164, 17, '#503A3C', 4);
    for (let i = 0; i < 5; i++) {
      r(86 + 29 * i, 147, 19, 19, i % 2 ? '#E8AF84' : '#EEE0AF', 6);
      r(99 + 29 * i, 152, 9, 9, '#D7BC94', 4);
    }
    r(length - 9, 86, 60, 59, '#354552', 8);
    r(length + 1, 96, 40, 24, '#98B7AA', 5);
    r(55, 560, 562, 112, '#637F91');
    r(70, 590, 526, 3, '#92ADA9');
    for (const [x, y] of [[172, 397], [396, 453]]) {
      r(x, y, 162, 36, '#437385', 10);
      for (let i = 0; i < 3; i++) r(x + 5 + i * 53, y + 4, 46, 23, '#75AAB6', 5);
    }
    const gate = text(node, 'GATE 14', 495, 94, 109, 52, 26, '#FFE2A5', true, true);
    gate.node.name = 'Gate sign';
    return;
  }
  r(224, 56, 224, 52, '#DBE2C4', 8);
  r(229, 61, 214, 9, '#96A88E', 4);
  r(224, 224, 224, 227, '#3F5C54', 24);
  r(232, 235, 208, 203, '#65836C', 20);
  r(234, 240, 204, 2, '#BAAE83', 1);
  r(234, 427, 204, 2, '#BAAE83', 1);
  r(58, 172, 48, 105, '#B4AA83', 6);
  r(566, 222, 47, 106, '#A5BD9D', 7);
}

function specializedProps(root: Node, id: Exclude<MapSpec['id'], 'cafe'>): void {
  const put = (name: string, x: number, y: number, w: number, h: number) =>
    placeWorldSprite(root, `props/${name}`, x, y, w, h);
  switch (id) {
    case 'airport':
      put('departures', 434, 9, 176, 89);
      for (const x of [54, 203, 351]) put('counter', x, 196, 158, 92);
      placeCafeSprite(root, 'espresso', 389, 137, 88, 84);
      placeCafeSprite(root, 'bench', 172, 376, 158, 64);
      placeCafeSprite(root, 'bench', 396, 433, 158, 64);
      break;
    case 'meeting':
      put('table', 221, 245, 228, 177);
      put('bookshelf', 55, 72, 113, 90);
      put('clipboard', 60, 178, 42, 62);
      put('parcel', 572, 238, 37, 36);
      placeCafeSprite(root, 'olive', 557, 331, 57, 65);
      break;
    case 'street':
      put('awning', 130, 254, 130, 78);
      put('board', 127, 305, 49, 49);
      placeCafeSprite(root, 'bench', 60, 436, 89, 64);
      placeCafeSprite(root, 'olive', 492, 425, 52, 67);
      break;
    case 'mall':
      put('info', 241, 498, 149, 89);
      put('elevator', 467, 219, 128, 97);
      placeCafeSprite(root, 'olive', 114, 331, 51, 62);
      placeCafeSprite(root, 'olive', 307, 331, 51, 62);
      break;
    case 'store':
      put('door', 36, 553, 69, 86);
      for (const x of [115, 240, 369]) put('shelf', x, 111, 130, 100);
      put('shelf', 115, 303, 104, 102);
      put('shelf', 337, 363, 106, 100);
      put('counter', 503, 417, 113, 82);
      put('water', 226, 204, 29, 44);
      break;
    case 'market':
      for (const x of [58, 394]) put('fruit', x, 150, 219, 97);
      put('fruit', 344, 417, 150, 85);
      put('produce', 124, 468, 64, 63);
      break;
  }
}

export class MapActor {
  readonly node: Node;
  private readonly motion: Node;
  private readonly legs: [Node, Node];
  private readonly hand: Node;
  private readonly face: Node;
  private readonly artwork: Node;
  private readonly boots?: [Node, Node];
  private readonly voice: Node;
  private readonly syllables: Node[];
  private faceDirection = 1;
  private reactionUntil = -1;

  constructor(root: Node, name: string) {
    const look = roles[name] ?? roles.player;
    this.node = frame(root, name === 'player' ? 'Player' : name, 0, 0, 62, 65);
    const underfoot = this.node.addComponent(Graphics);
    disk(underfoot, 0, -22, 20, 7, '#182A2986');
    if (name === 'player') {
      underfoot.strokeColor = color('#EFD283AE');
      underfoot.lineWidth = 1.8;
      underfoot.ellipse(0, -21, 20, 7);
      underfoot.stroke();
    }
    this.motion = frame(this.node, 'Body', 0, 0, 62, 65);
    const pen = this.motion.addComponent(Graphics);
    rect(pen, -17, -18, 34, 30, look.clothes, 10);
    disk(pen, 0, 13, 15, 16, look.hair);
    disk(pen, 0, 11, 12, 12, look.skin);
    disk(pen, -6, 21, 10, 6, look.hair);
    rect(pen, -13, -7, 26, 5, '#F5D3A3', 2);
    this.face = frame(this.motion, 'Eyes', 22, 16, 18, 12);
    const eyes = this.face.addComponent(Graphics);
    disk(eyes, -4, 0, 1.5, 1.8, '#262D36');
    disk(eyes, 4, 0, 1.5, 1.8, '#262D36');
    this.legs = [19, 35].map((x) => card(this.motion, x, 47, 9, 12, '#293444', 4)) as [Node, Node];
    this.artwork = frame(this.node, 'Character sprites', -9, -62, 80, 115);
    if (name === 'player') {
      let pending = 3;
      const ready = () => { if (--pending === 0) this.motion.active = false; };
      this.boots = [
        placeCafeSprite(this.artwork, 'player-left-boot', 27, 87, 13, 19, ready),
        placeCafeSprite(this.artwork, 'player-right-boot', 40, 87, 13, 19, ready),
      ];
      placeCafeSprite(this.artwork, 'player-body', 20.5, 0, 39, 89, ready);
    } else if (name === 'Lily' || name === 'Avery') {
      placeCafeSprite(this.artwork, name === 'Lily' ? 'barista' : 'avery', 22, 3, 36, 103,
        () => { this.motion.active = false; });
    } else {
      placeWorldSprite(this.artwork, `people/${name.toLowerCase()}`, 10, 12, 60, 96,
        () => { this.motion.active = false; });
    }
    this.hand = cup(this.node, 46, 24, 22, 26);
    this.hand.active = false;
    this.voice = card(this.node, 5, -83, 52, 21, '#24443E', 9, '#C7A972');
    this.voice.name = `${name} speaking`;
    this.syllables = [13, 23, 33].map((x) => card(this.voice, x, 8, 5, 5, '#FFE8AD', 2.5));
    this.voice.active = false;
    if (name === 'player') disk(pen, 0, 34, 5, 4, '#FFE182');
  }

  place(at: Tile, time: number, step: boolean, dx: number, height = H): void {
    this.node.setPosition((at.x + 0.5) * CELL - W / 2, height / 2 - (at.y + 0.52) * CELL);
    if (dx) this.look(dx);
    this.pose(time, step);
  }

  pose(time: number, step = false): void {
    const bounce = step ? Math.sin(time * 23) * 2.6 : 0;
    this.motion.setPosition(0, bounce);
    this.legs[0].setPosition(-7, -20 + bounce);
    this.legs[1].setPosition(9, -20 - bounce);
    const reacting = time && time < this.reactionUntil;
    const shake = reacting ? Math.sin((this.reactionUntil - time) * 44) * 5 : 0;
    const swing = step ? Math.sin(time * 22) : 0;
    this.artwork.setPosition(shake, 27 + Math.abs(swing) * 3);
    this.artwork.angle = swing * 4 + shake;
    this.artwork.setScale(this.faceDirection, 1 + Math.abs(swing) * 0.036, 1);
    this.boots?.[0].setPosition(-6.5 + swing * 1.8, -39 + swing * 3.6);
    this.boots?.[1].setPosition(6.5 - swing * 1.8, -39 - swing * 3.6);
  }

  look(dx: number): void {
    this.face.setPosition(Math.sign(dx) * 4, 11);
    if (!dx) return;
    this.faceDirection = Math.sign(dx);
    this.hand.setPosition(25 * this.faceDirection, this.hand.position.y);
  }

  speaking(active: boolean, time: number, reduced: boolean): void {
    this.voice.active = active;
    if (active && !reduced) this.syllables.forEach((dot, index) => {
      const pulse = 0.83 + (Math.sin(time * 14 + index * 1.1) + 1) * 0.32;
      dot.setScale(1, pulse, 1);
    });
  }

  react(time: number): void { this.reactionUntil = time + 0.37; }

  carrying(value: boolean): void { this.hand.active = value; }

  dressCup(temperature: Order['temp'], scale: number): void {
    paintCup(this.hand, 22, 26, temperature);
    this.hand.setScale(scale, scale, 1);
  }

  handAt(): Vec3 { return Vec3.add(new Vec3(), this.node.position, this.hand.position); }
}

const cupArt = new WeakMap<Node, { hot: Node; iced: Node; temperature: Order['temp'] }>();

function syncCup(node: Node): void {
  const art = cupArt.get(node);
  if (!art || !node.isValid) return;
  art.hot.active = art.temperature === 'hot' && Boolean(art.hot.getComponent(Sprite));
  art.iced.active = art.temperature === 'iced' && Boolean(art.iced.getComponent(Sprite));
  node.getComponent(Graphics)!.enabled = !art.hot.active && !art.iced.active;
}

function cup(root: Node, x: number, y: number, w: number, h: number): Node {
  const node = frame(root, 'Coffee cup', x, y, w, h);
  node.addComponent(Graphics);
  const hot = placeWorldSprite(node, 'props/hot-cup', 0, -3, w, h + 4, () => syncCup(node));
  const iced = placeWorldSprite(node, 'props/iced-cup', 0, -3, w, h + 4, () => syncCup(node));
  cupArt.set(node, { hot, iced, temperature: 'hot' });
  paintCup(node, w, h);
  return node;
}

function paintCup(node: Node, w: number, h: number, temperature?: Order['temp']): void {
  const art = cupArt.get(node);
  if (art) art.temperature = temperature ?? 'hot';
  const pen = node.getComponent(Graphics)!;
  pen.clear();
  const iced = temperature === 'iced';
  rect(pen, -w * 0.33, -h * 0.42, w * 0.66, h * 0.72, iced ? '#D2E6DD' : '#EAC49B', 5);
  rect(pen, -w * 0.42, h * 0.21, w * 0.84, h * 0.17, '#FFFFDC', 3);
  rect(pen, -w * 0.28, -h * 0.26, w * 0.56, h * 0.24, iced ? '#528C86' : '#A75E4C', 2);
  if (temperature) disk(pen, 0, -h * 0.15, w * 0.08, h * 0.059, '#F0DBA0');
  syncCup(node);
}

export class MissionMap {
  readonly root: Node;
  private readonly actors = new Map<Target, MapActor>();
  private readonly player: MapActor;
  private readonly markers = new Map<Target, Node>();
  private readonly lamp?: Node;
  private readonly prepared?: Node;
  private readonly steam?: Node;
  private readonly ice?: Node;
  private readonly approvals = new Map<Target, Node>();
  private readonly board?: Label;
  private readonly receipt?: Label;
  private readonly cursorNode: Node;
  private readonly cafe?: CafeStage;
  private readonly pathInk?: Graphics;
  private readonly suggestion?: Node;
  private readonly movingCup?: Node;
  private readonly reduced: boolean;
  private flight?: { from: Vec3; receiver: MapActor; since: number };
  private knownCoffee?: string;
  private dressedOrder?: number;
  private deliveryRejected = false;
  private clock = 0;
  private readonly progressSign?: Node;
  private readonly progressLabel?: Label;
  private readonly goods?: Node;
  private readonly gate?: [Node, Node];
  private gateOffset = 0;
  private gateTarget = 0;

  constructor(root: Node, session: MissionSession, choose: (spot: Hotspot) => void, reducedMotion = false) {
    this.reduced = reducedMotion;
    this.root = frame(root, 'Mission map', MAP_X, MAP_Y, W, H);
    if (session.id === 'cafe') {
      this.cafe = new CafeStage(this.root);
      this.pathInk = frame(this.root, 'Walking route', 0, 0, W, H).addComponent(Graphics);
      this.suggestion = frame(this.root, 'Current objective', 0, 0, CELL, CELL);
      const halo = this.suggestion.addComponent(Graphics);
      halo.lineWidth = 3;
      halo.strokeColor = color('#FFE3A9');
      halo.ellipse(0, 0, 24, 9);
      halo.stroke();
    } else {
      floor(this.root, session.map);
      specializedProps(this.root, session.id);
    }
    this.cursorNode = frame(this.root, 'Destination marker', 0, 0, CELL, CELL);
    const pen = this.cursorNode.addComponent(Graphics);
    pen.strokeColor = color('#FFE39A');
    pen.lineWidth = 2;
    pen.ellipse(0, 0, 14, 7);
    pen.stroke();
    this.cursorNode.active = false;

    for (const spot of session.map.spots) {
      if (spot.actor) {
        const actor = new MapActor(this.root, spot.actor);
        const y = spot.id === 'counter' ? spot.y - (this.cafe ? 0.88 : 0.72) : spot.y;
        actor.place({ x: spot.x, y }, 0, false, 0);
        this.actors.set(spot.id, actor);
      }
    }
    const pickup = session.map.spots.find(({ id }) => id === 'pickup');
    if (pickup) {
      const x = pickup.x * CELL + 7;
      const trayX = this.cafe ? x - 20 : x + 8;
      this.prepared = cup(this.root, trayX, 223, 30, 34);
      if (!this.cafe) this.lamp = card(this.root, x + 33, 227, 11, 11, '#FFE874', 6);
      this.steam = frame(this.root, 'Steam over cup', trayX + 5, 202, 22, 25);
      const p = this.steam.addComponent(Graphics);
      p.strokeColor = color('#FFF0C9');
      p.lineWidth = 2;
      for (const offset of [-5, 5]) {
        p.moveTo(offset, -9);
        p.bezierCurveTo(offset + 6, -2, offset - 6, 5, offset, 10);
        p.stroke();
      }
      this.ice = frame(this.root, 'Ice in cup', trayX + 4, 230, 22, 18);
      const icePen = this.ice.addComponent(Graphics);
      rect(icePen, -9, -3, 8, 7, '#9DE3EE', 2);
      rect(icePen, 1, -5, 8, 7, '#FCFFF2', 2);
      this.receipt = text(this.root, '', trayX - 41, 191, 104, 30, 16, '#FFF2CC', true, true);
    }
    if (session.id === 'meeting') this.board = text(this.root, '', 228, 66, 214, 36, 20, '#213D42', true, true);
    const destination = session.map.spots.find(({ id }) => id === 'destination');
    const pickupBag = session.map.spots.find(({ id }) => id === 'bag');
    const resultSpot = destination ?? pickupBag;
    if (resultSpot) {
      const x = resultSpot.x * CELL;
      const y = resultSpot.y * CELL;
      this.progressSign = card(this.root, x - 14, y - 18, 95, 34, '#2E4B56', 7, '#A4C1B5');
      this.progressLabel = text(this.progressSign, '', 1, 0, 93, 34, 17, '#FFF0C7', true, true);
      if (destination) {
        const doorway = card(this.root, x - 7, y + 17, 69, 40, '#2C474D', 4);
        this.gate = [card(doorway, 5, 4, 28, 31, '#9DB8A8', 3), card(doorway, 36, 4, 28, 31, '#9DB8A8', 3)];
        card(this.gate[0], 19, 13, 5, 8, '#EDCB8D', 2);
        card(this.gate[1], 4, 13, 5, 8, '#EDCB8D', 2);
      }
      if (pickupBag) {
        this.goods = frame(this.root, 'Prepared order', x + 1, y + 5, 56, 48);
        const fallback = card(this.goods, 10, 4, 36, 39, '#C78351', 7, '#FFDBA9');
        placeWorldSprite(this.goods, session.id === 'store' ? 'props/water' : 'props/produce', 1, 1, 54, 46,
          () => { fallback.active = false; });
      }
    }
    this.player = new MapActor(this.root, 'player');
    if (this.cafe) {
      this.movingCup = cup(this.root, 0, 0, 23, 28);
      this.movingCup.name = 'Moving Coffee cup';
      this.movingCup.active = false;
    }

    // Control targets sit above the world sprites. Empty tiles still reach the map listener.
    for (const spot of session.map.spots) {
      const x = (spot.x + 0.5) * CELL;
      const y = (spot.y + 0.5) * CELL;
      const station = frame(this.root, `Interact ${spot.label}`, x - 52, y - 43, 104, 92);
      const marker = card(station, 0, 64, 104, this.cafe ? 30 : 26,
        this.cafe ? '#203D33' : '#243743', 8, this.cafe ? '#D0A568' : '#C6B486');
      this.markers.set(spot.id, marker);
      if (session.id === 'meeting' && (spot.id === 'support' || spot.id === 'comms' || spot.id === 'lead')) {
        const approval = card(station, 76, 18, 24, 24, '#DFF0A8', 12);
        text(approval, '✓', 0, 0, 24, 24, 17, '#264B42', true, true);
        this.approvals.set(spot.id, approval);
      }
      text(marker, spot.label, 2, 0, 100, this.cafe ? 30 : 26, 17, '#FFF1CE', true, true);
      const approach = (event: EventTouch) => {
        event.propagationStopped = true;
        choose(spot);
      };
      station.on(Node.EventType.TOUCH_END, approach);
      marker.on(Node.EventType.TOUCH_END, approach);
    }
    this.refresh(session);
  }

  cursor(tile?: Tile, path: readonly Tile[] = []): void {
    this.cursorNode.active = Boolean(tile);
    if (tile) this.cursorNode.setPosition((tile.x + 0.5) * CELL - W / 2, H / 2 - (tile.y + 0.73) * CELL);
    const pen = this.pathInk;
    if (!pen) return;
    pen.clear();
    pen.fillColor = color('#FFF1BAA4');
    for (const point of path.slice(0, -1)) {
      pen.ellipse((point.x + 0.5) * CELL - W / 2, H / 2 - (point.y + 0.73) * CELL, 2.6, 2.1);
      pen.fill();
    }
  }

  drawPlayer(at: Tile, time: number, walking: boolean, dx: number, dt = 0): void {
    this.clock = time;
    this.player.place(at, time, walking, dx);
    for (const actor of this.actors.values()) actor.pose(this.reduced ? 0 : time);
    if (this.cafe) {
      this.cafe.update(at.x, at.y, time, dt, this.reduced);
      if (this.suggestion?.active) this.suggestion.setScale(1, this.reduced ? 1 : 1 + Math.sin(time * 4.2) * 0.15, 1);
      this.drawCupFlight(time);
    }
    if (this.steam?.active && !this.reduced) this.steam.setScale(1, 0.84 + Math.sin(time * 3) * 0.14, 1);
    if (this.gate && this.gateOffset !== this.gateTarget) {
      this.gateOffset = this.reduced ? this.gateTarget : Math.min(this.gateTarget, this.gateOffset + 1.2);
      this.gate[0].setPosition(-15 - this.gateOffset, 0.5);
      this.gate[1].setPosition(15 + this.gateOffset, 0.5);
    }
  }

  speakAt(target: Target | undefined, speaking: boolean, listening: boolean): void {
    const host = target ? this.actors.get(target) ?? (target === 'pickup' ? this.actors.get('counter') : undefined) : undefined;
    for (const actor of this.actors.values()) actor.speaking(speaking && host === actor, this.clock, this.reduced);
    this.player.speaking(listening, this.clock, this.reduced);
  }

  private drawCupFlight(time: number): void {
    const flight = this.flight;
    if (!flight || !this.movingCup) return;
    const t = Math.min(1, (time - flight.since) / 0.37);
    const blend = t * t * (3 - 2 * t);
    const from = flight.from;
    const to = flight.receiver.handAt();
    this.movingCup.setPosition(from.x + (to.x - from.x) * blend,
      from.y + (to.y - from.y) * blend + Math.sin(t * Math.PI) * 21);
    if (t >= 1) {
      this.movingCup.active = false;
      flight.receiver.carrying(true);
      this.flight = undefined;
    }
  }

  rejectDelivery(): void {
    this.deliveryRejected = true;
    if (!this.reduced) this.actors.get('friend')?.react(this.clock);
  }

  refresh(session: MissionSession): void {
    const world = session.world;
    if (world.kind === 'coffee') {
      const ticket = world.ticket;
      const waiting = ticket?.phase === 'ready' || ticket?.phase === 'claimed';
      this.prepared!.active = waiting;
      if (this.lamp) this.lamp.active = waiting;
      this.steam!.active = waiting && ticket?.order.temp === 'hot';
      this.ice!.active = waiting && ticket?.order.temp === 'iced';
      const scale = ticket?.order.size === 'large' ? 1.17 : ticket?.order.size === 'small' ? 0.86 : 1;
      this.prepared!.setScale(scale, scale, 1);
      this.player.carrying(ticket?.phase === 'carried');
      const friend = this.actors.get('friend');
      friend?.carrying(ticket?.phase === 'delivered');
      if (ticket && this.dressedOrder !== ticket.number) {
        paintCup(this.prepared!, 30, 34, ticket.order.temp);
        if (this.movingCup) {
          paintCup(this.movingCup, 23, 28, ticket.order.temp);
          this.movingCup.setScale(scale, scale, 1);
        }
        this.player.dressCup(ticket.order.temp, scale);
        friend?.dressCup(ticket.order.temp, scale);
        this.dressedOrder = ticket.number;
      }
      if (this.cafe) {
        this.cafe.setOrder(world);
        if (!this.reduced && this.movingCup && friend) {
          const take = this.knownCoffee === 'claimed' && ticket?.phase === 'carried';
          const give = this.knownCoffee === 'carried' && ticket?.phase === 'delivered';
          if (take || give) {
            const receiver = take ? this.player : friend;
            const from = take ? this.prepared!.position.clone() : this.player.handAt();
            this.flight = { from, receiver, since: this.clock };
            receiver.carrying(false);
            this.movingCup.setPosition(from);
            this.movingCup.active = true;
          } else this.flight?.receiver.carrying(false);
        }
        this.knownCoffee = ticket?.phase;
        if (ticket?.phase !== 'carried') this.deliveryRejected = false;
        const next = world.edits || !ticket || this.deliveryRejected ? 'counter' : ticket.phase === 'carried' ? 'friend' : 'pickup';
        const hotspot = session.map.spots.find(({ id }) => id === next)!;
        this.suggestion!.active = ticket?.phase !== 'delivered';
        this.suggestion!.setPosition((hotspot.x + 0.5) * CELL - W / 2, H / 2 - (hotspot.y + 0.75) * CELL);
      }
      this.receipt!.string = waiting ? `#${ticket!.number} · ${ticket!.order.temp.toUpperCase()}` : '';
    } else if (world.kind === 'meeting') {
      this.board!.string = (world.signed ? 'Approved  ' : '') + PLANS[world.plan].label;
      this.approvals.get('support')!.active = world.supports;
      this.approvals.get('comms')!.active = world.announces;
      this.approvals.get('lead')!.active = world.signed;
    } else if (world.kind === 'navigation') {
      const found = world.stage === 'destination' || world.stage === 'done';
      this.progressLabel!.string = found ? 'OPEN  →' : '…';
      this.progressSign!.setScale(found ? 1.08 : 1, 1, 1);
      this.gateTarget = found ? 19 : 0;
    } else {
      const paid = world.stage === 'bag' || world.stage === 'done';
      this.progressLabel!.string = world.stage === 'done' ? 'COLLECTED' : paid ? 'READY  ✓' : 'PICKUP';
      this.goods!.active = world.stage === 'bag';
      this.progressSign!.setScale(paid ? 1.08 : 1, 1, 1);
    }
    for (const spot of session.map.spots) {
      const marker = this.markers.get(spot.id)!;
      const active = session.target === spot.id;
      const inFront = active && spot.actor && session.position.x === spot.x && session.position.y > spot.y;
      marker.setPosition(inFront ? (spot.x < 6 ? 70 : -70) : 0, marker.position.y);
      marker.setScale(active ? 1.08 : 1, 1, 1);
    }
    const active = session.map.spots.find(({ id }) => id === session.target);
    if (active) {
      this.actors.get(active.id)?.look(session.position.x - active.x);
      this.player.look(active.x - session.position.x);
    }
  }
}
