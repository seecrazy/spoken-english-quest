import { Graphics, UIOpacity } from 'cc';
import type { Node } from 'cc';
import type { CoffeeState } from '../../domain/mission/coffee';
import { card, color, frame, text } from '../draw';
import { placeCafeSprite } from '../scene-art';
import { venueDesign } from '../venue-design';
import { paintPlan } from './plan-surface';

const W = 672;
const H = 728;
const COUNTER_GREEN = '#294A40';

function painter(root: Node, label: string) {
  const ink = frame(root, label, 0, 0, W, H).addComponent(Graphics);
  const px = (x: number) => x - W / 2;
  const py = (y: number) => H / 2 - y;
  return {
    rect(x: number, y: number, w: number, h: number, fill: string, corner = 0) {
      ink.fillColor = color(fill);
      if (corner) ink.roundRect(px(x), py(y + h), w, h, corner);
      else ink.rect(px(x), py(y + h), w, h);
      ink.fill();
    },
    ellipse(x: number, y: number, w: number, h: number, fill: string) {
      ink.fillColor = color(fill);
      ink.ellipse(px(x), py(y), w, h);
      ink.fill();
    },
    polygon(points: readonly [number, number][], fill: string) {
      ink.fillColor = color(fill);
      ink.moveTo(px(points[0][0]), py(points[0][1]));
      for (const [x, y] of points.slice(1)) ink.lineTo(px(x), py(y));
      ink.close();
      ink.fill();
    },
  };
}

export class CafeStage {
  private readonly particles: { sprite: Node; opacity: UIOpacity; x: number; y: number }[] = [];
  private readonly doorLeft: Node;
  private readonly doorRight: Node;
  private readonly pour: Node;
  private readonly brewer: Node;
  private readonly brewLine: Node;
  private readonly ready: Node;
  private readonly slip: Node;
  private readonly ticketNumber;
  private readonly tables: { node: Node; y: number; opacity: UIOpacity }[] = [];
  private aperture = 0;
  private previousTime = 0;
  private orderAt = 0;
  private phase?: string;
  private order?: number;
  private firstUpdate = true;

  constructor(root: Node) {
    const venue = venueDesign('cafe');
    paintPlan(root, 12, 13, W / 12, venue);
    const p = painter(root, 'Cafe architecture and floor');
    p.rect(45, 56, 582, 485, '#A6744B');
    p.rect(56, 85, 560, 448, '#B27C4F');
    const wood = ['#BA9477', '#C49D7C', '#D0AA85', '#CBA483', '#CA9E7E'];
    for (let row = 0; row < 23; row++) {
      const y = 79 + row * 19;
      p.rect(58, y, 555, 18, wood[(row * 7) % wood.length]);
      for (let col = 0; col < 4; col++) {
        const x = 62 + ((row * 47 + col * 142) % 535);
        p.rect(x, y + 3, 1, 11, '#77533973');
        p.rect(x + 6, y + 5, Math.min(56, 610 - x), 1, '#F3C9903C');
      }
    }
    p.rect(55, 88, 549, 125, '#523A30');
    p.rect(55, 88, 549, 111, '#704D3C');
    p.rect(56, 193, 560, 8, '#996248');
    p.rect(56, 49, 560, 51, venue.trim);
    p.rect(56, 96, 560, 6, '#192D28');
    p.rect(45, 54, 11, 475, '#6A4737');
    p.rect(616, 54, 10, 475, '#6A4737');
    p.rect(46, 109, 7, 413, '#C59362');
    p.rect(619, 111, 6, 409, '#C59362');

    // Front windows bring daylight across the individual walkable tiles.
    p.polygon([[56, 303], [56, 360], [385, 504], [504, 504]], '#FFE8A542');
    p.polygon([[56, 313], [56, 343], [426, 504], [475, 504]], '#FFF4C323');
    p.polygon([[56, 374], [56, 403], [266, 478], [311, 478]], '#FFE8A523');

    for (const x of [81, 245, 410]) {
      p.rect(x, 116, 145, 62, '#3E3029', 8);
      p.rect(x + 4, 117, 137, 53, '#A08C66', 6);
      p.rect(x + 8, 121, 129, 45, '#526E80', 4);
      p.rect(x + 10, 150, 125, 14, '#788A9E', 3);
      p.rect(x + 47, 122, 3, 42, '#896F50');
      p.rect(x + 93, 122, 3, 42, '#896F50');
    }
    p.rect(216, 49, 239, 43, '#142F28', 8);
    p.rect(225, 53, 221, 34, '#315344', 6);
    text(root, 'WILLOW COFFEE', 229, 53, 216, 34, 19, '#F3D6A2', true, true);
    for (const x of [110, 516]) {
      p.ellipse(x + 18, 97, 27, 13, '#FFF0AD27');
      p.rect(x + 17, 56, 2, 24, '#291E1B');
      p.polygon([[x + 8, 78], [x + 29, 78], [x + 35, 92], [x + 2, 92]], '#BB8347');
      p.ellipse(x + 18, 93, 15, 3, '#FFE1A0');
    }

    p.rect(55, 566, 562, 108, '#5C6255');
    p.rect(56, 574, 560, 96, '#8C8A73');
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 11; col++) {
        const x = 58 + col * 50 + (row % 2 ? 9 : 0);
        const y = 579 + 23 * row;
        p.rect(x, y, Math.min(45, 616 - x), 19, ['#99917A', '#A69A81', '#958C75', '#A2967D'][(row + 3 * col) % 4], 4);
      }
    }
    p.rect(56, 673, 560, 12, '#555E4D');
    p.rect(56, 671, 560, 4, '#C6B695');
    p.rect(57, 505, 558, 55, '#4C3429');
    p.rect(58, 505, 553, 32, '#8B6247');
    for (const x of [63, 130, 197, 398, 465, 532]) {
      p.rect(x, 518, 58, 6, '#AE8760', 2);
      p.rect(x, 529, 56, 5, '#7B5540', 2);
    }
    for (const x of [79, 412]) {
      p.rect(x, 491, 153, 63, '#302821', 6);
      p.rect(x + 4, 495, 145, 48, '#C59A60', 5);
      p.rect(x + 8, 499, 137, 41, '#527365', 4);
      p.polygon([[x + 12, 502], [x + 53, 502], [x + 19, 539], [x + 12, 539]], '#B9C0A17F');
      p.rect(x + 73, 501, 5, 38, '#A58657');
    }
    p.rect(279, 504, 114, 65, '#392C26', 6);
    p.rect(285, 515, 102, 51, '#9D805A', 4);
    p.rect(285, 553, 102, 19, '#CEAD7D', 4);
    p.rect(286, 573, 99, 4, '#665241', 2);
    const portal = frame(root, 'Glass double door', 282, 516, 108, 41);
    this.doorLeft = card(portal, 3, 0, 48, 40, '#476F5C', 5, '#E2BE83');
    this.doorRight = card(portal, 56, 0, 48, 40, '#476F5C', 5, '#E2BE83');
    card(this.doorLeft, 6, 6, 34, 22, '#83A18B', 3);
    card(this.doorRight, 6, 6, 34, 22, '#83A18B', 3);
    card(this.doorLeft, 37, 21, 5, 10, '#F1CF83', 2);
    card(this.doorRight, 6, 21, 5, 10, '#F1CF83', 2);

    const fixtures = painter(root, 'Counter and furnishings');
    fixtures.rect(68, 240, 536, 52, '#3C2D29', 9);
    fixtures.rect(70, 232, 532, 49, COUNTER_GREEN, 9);
    for (let x = 77; x < 590; x += 19) fixtures.rect(x, 252, 9, 24, '#315B4B', 3);
    fixtures.rect(67, 221, 539, 35, '#B3895A', 8);
    fixtures.rect(68, 220, 537, 27, '#E9CC92', 8);
    fixtures.rect(75, 223, 521, 3, '#F3DCAA', 1);
    fixtures.rect(81, 240, 506, 2, '#D1AA72', 1);
    fixtures.rect(70, 280, 529, 6, '#AF8250', 4);
    fixtures.ellipse(182, 414, 71, 27, '#49342A30');
    fixtures.ellipse(503, 414, 71, 27, '#49342A30');
    fixtures.rect(106, 416, 124, 5, '#E1B48471', 2);
    fixtures.rect(447, 416, 123, 5, '#E1B48471', 2);
    const menu = card(root, 82, 179, 106, 49, '#243731', 5, '#B68B58');
    text(menu, 'TODAY’S MENU', 6, 6, 94, 20, 13, '#E5CE93', true, true);
    text(menu, 'Latte · Tea', 5, 27, 96, 14, 12, '#D6DEB5', false, true);

    placeCafeSprite(root, 'espresso', 408, 149, 92, 89);
    placeCafeSprite(root, 'pastry', 209, 168, 87, 81);
    this.seat(root, 114, 346, 133, 92, 418);
    this.seat(root, 448, 347, 126, 87, 418);
    placeCafeSprite(root, 'tray', 495, 219, 84, 47);
    placeCafeSprite(root, 'bench', 68, 573, 105, 88);
    placeCafeSprite(root, 'olive', 568, 432, 49, 53);
    placeCafeSprite(root, 'olive', 365, 591, 47, 52);
    placeCafeSprite(root, 'olive', 61, 423, 40, 43);

    this.slip = card(root, 340, 226, 36, 40, '#F8E8C2', 4, '#BF955B');
    this.slip.name = 'Order receipt';
    this.ticketNumber = text(this.slip, '', 2, 7, 32, 22, 12, '#27473B', true, true);
    this.slip.active = false;
    this.brewer = card(root, 470, 202, 13, 13, '#E7BC72', 6, '#49382D');
    this.brewer.name = 'Espresso machine indicator';
    this.brewer.active = false;
    this.pour = card(root, 458, 216, 4, 20, '#AC6434', 2);
    this.pour.name = 'Brewing coffee';
    this.pour.active = false;
    this.brewLine = card(root, 500, 255, 70, 4, '#F8D18D', 2);
    this.brewLine.active = false;
    this.ready = card(root, 572, 223, 16, 16, '#B9E594', 8, '#2B473A');
    this.ready.name = 'Pickup light';
    this.ready.active = false;

    for (let i = 0; i < 8; i++) {
      const x = 84 + i * 41;
      const y = 323 + (i * 23) % 123;
      const sprite = card(root, x, y, 3 + i % 2, 3 + i % 2, '#FFE6A4', 2);
      this.particles.push({ sprite, opacity: sprite.addComponent(UIOpacity), x, y });
    }
  }

  private seat(root: Node, x: number, y: number, w: number, h: number, footY: number): void {
    const node = placeCafeSprite(root, 'seating', x, y, w, h);
    this.tables.push({ node, y: footY, opacity: node.addComponent(UIOpacity) });
  }

  setOrder(state: CoffeeState): void {
    const { ticket } = state;
    const number = ticket?.number;
    if (this.order !== number) this.orderAt = this.firstUpdate ? -1 : this.previousTime;
    this.phase = ticket?.phase;
    this.order = number;
    this.slip.active = Boolean(ticket) && ticket?.phase !== 'delivered';
    this.ticketNumber.string = number ? `#${number}` : '';
    this.brewer.active = this.phase === 'brewing';
    this.brewLine.active = this.phase === 'brewing';
    this.pour.active = this.phase === 'brewing';
    this.ready.active = this.phase === 'ready' || this.phase === 'claimed';
  }

  update(x: number, y: number, clock: number, dt: number, reduced: boolean): void {
    this.firstUpdate = false;
    this.previousTime = clock;
    const target = Math.abs(x - 5.5) + Math.abs(y - 9.15) < 1.6 ? 24 : 0;
    this.aperture += (target - this.aperture) * (reduced ? 1 : Math.min(1, dt * 11));
    this.doorLeft.setPosition(-27 - this.aperture, 0);
    this.doorRight.setPosition(26 + this.aperture, 0);
    for (const { node, y: edge, opacity } of this.tables) {
      const behind = (y + 0.5) * 56 < edge && (y + 0.5) * 56 > edge - 92 &&
        Math.abs((x + 0.5) * 56 - (W / 2 + node.position.x)) < 49;
      opacity.opacity = behind ? 130 : 255;
    }
    for (const [i, { sprite, opacity, x: px, y: py }] of this.particles.entries()) {
      opacity.opacity = reduced ? 0 : 43 + Math.round((Math.cos(clock * 0.8 + i) + 1) * 29);
      if (!reduced) sprite.setPosition(px - W / 2 + Math.sin(clock * 0.6 + i) * 16,
        H / 2 - py + Math.sin(clock * 0.48 + i * 2) * 9);
    }
    const sinceOrder = Math.max(0, clock - this.orderAt);
    this.slip.setScale(1, reduced ? 1 : Math.max(0.15, Math.min(1, sinceOrder * 7)), 1);
    this.brewLine.setScale(Math.max(0.12, Math.min(1, sinceOrder / 1.45)), 1, 1);
    this.brewer.setScale(reduced ? 1 : 0.86 + Math.sin(clock * 11) * 0.14, 1, 1);
    this.pour.setScale(1, reduced ? 1 : 0.58 + Math.sin(clock * 10) * 0.33, 1);
    const glow = reduced ? 1 : 0.85 + (Math.sin(clock * 6) + 1) * 0.22;
    this.ready.setScale(glow, glow, 1);
  }
}
