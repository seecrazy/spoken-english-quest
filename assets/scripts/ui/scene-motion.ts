import { Graphics, Mask, Node, Sprite, SpriteFrame, Texture2D, UIOpacity } from 'cc';
import { card, color, frame, palette } from './draw';
import { placeArt, placeCharacter } from './scene-art';

type Motif = 'steam' | 'flight' | 'leaf' | 'spark' | 'note' | 'window' | 'pulse' | 'page' | 'tag' | 'bell';

interface Atmosphere {
  motif: Motif;
  tint: string;
  cycle: number;
  travel: [number, number];
  positions: [number, number][];
}

const scenes: Record<string, Atmosphere> = {
  cafe: { motif: 'steam', tint: '#FFEAD6', cycle: 3.3, travel: [8, 22], positions: [[64, 78], [87, 65], [102, 74]] },
  airport: { motif: 'flight', tint: '#FFF2D4', cycle: 5.5, travel: [185, 24], positions: [[255, 42]] },
  hotel: { motif: 'bell', tint: '#FFD678', cycle: 3.4, travel: [0, 8], positions: [[259, 48]] },
  street: { motif: 'leaf', tint: '#FFC16B', cycle: 5.1, travel: [47, -41], positions: [[69, 28], [159, 65], [259, 30]] },
  restaurant: { motif: 'spark', tint: '#FFD28F', cycle: 3.1, travel: [4, 12], positions: [[58, 75], [172, 48], [286, 67]] },
  office: { motif: 'window', tint: '#D8EDFF', cycle: 4.7, travel: [29, 0], positions: [[75, 67], [235, 38]] },
  meeting: { motif: 'page', tint: '#DFE9FF', cycle: 4.5, travel: [18, 9], positions: [[239, 37], [278, 65]] },
  music: { motif: 'note', tint: '#FFD8E4', cycle: 2.7, travel: [11, 24], positions: [[64, 56], [169, 61], [275, 63]] },
  clinic: { motif: 'pulse', tint: '#9AF4D9', cycle: 2.9, travel: [14, 0], positions: [[247, 45]] },
  shop: { motif: 'tag', tint: '#FFE298', cycle: 3.8, travel: [6, 10], positions: [[68, 51], [274, 65]] },
  home: { motif: 'spark', tint: '#FFE6AB', cycle: 5.4, travel: [28, 17], positions: [[68, 45], [165, 52], [256, 38]] },
  campus: { motif: 'page', tint: '#E2F4CF', cycle: 4.2, travel: [25, 16], positions: [[65, 56], [155, 34], [243, 69]] },
};

interface Detail { node: Node; opacity: UIOpacity; x: number; y: number }
export const SCENE_HEIGHT = 1030;
const WIDTH = 750;

function stroke(pen: Graphics, points: [number, number][]): void {
  pen.moveTo(...points[0]);
  for (const point of points.slice(1)) pen.lineTo(...point);
  pen.stroke();
}

function paint(pen: Graphics, motif: Motif, tint: string): void {
  pen.fillColor = pen.strokeColor = color(tint);
  pen.lineWidth = 2;
  switch (motif) {
    case 'steam':
      pen.moveTo(-4, -10);
      pen.bezierCurveTo(6, -3, -8, 3, 1, 11);
      pen.stroke();
      break;
    case 'flight':
      stroke(pen, [[-26, -2], [-8, 1]]);
      pen.moveTo(-9, -2);
      pen.lineTo(17, 7);
      pen.lineTo(8, 2);
      pen.lineTo(3, -6);
      pen.lineTo(-1, -2);
      pen.close();
      pen.fill();
      break;
    case 'leaf':
      pen.moveTo(-8, -4);
      pen.quadraticCurveTo(-4, 9, 8, 5);
      pen.quadraticCurveTo(5, -7, -8, -4);
      pen.fill();
      break;
    case 'spark':
      pen.moveTo(0, 8);
      pen.lineTo(2, 2);
      pen.lineTo(8, 0);
      pen.lineTo(2, -2);
      pen.lineTo(0, -8);
      pen.lineTo(-2, -2);
      pen.lineTo(-8, 0);
      pen.lineTo(-2, 2);
      pen.close();
      pen.fill();
      break;
    case 'note':
      pen.ellipse(-3, -6, 4, 3);
      pen.fill();
      stroke(pen, [[1, -6], [1, 9], [7, 7]]);
      break;
    case 'window':
      stroke(pen, [[-9, -5], [9, 7]]);
      stroke(pen, [[-3, -8], [5, -3]]);
      break;
    case 'pulse':
      stroke(pen, [[-24, 0], [-9, 0], [-5, 8], [0, -9], [5, 5], [10, 0], [25, 0]]);
      break;
    case 'page':
      pen.roundRect(-8, -6, 16, 12, 2);
      pen.stroke();
      stroke(pen, [[-4, 1], [4, 1]]);
      break;
    case 'tag':
      pen.roundRect(-8, -5, 16, 10, 3);
      pen.fill();
      break;
    case 'bell':
      pen.moveTo(-9, -6);
      pen.quadraticCurveTo(-7, -3, -7, 1);
      pen.quadraticCurveTo(-6, 8, 0, 8);
      pen.quadraticCurveTo(6, 8, 7, 1);
      pen.quadraticCurveTo(7, -3, 9, -6);
      pen.close();
      pen.fill();
      pen.circle(0, -8, 2);
      pen.fill();
  }
}

const shades = new Map<string, SpriteFrame>();

function shade(parent: Node, y: number, height: number, topOpacity: number, bottomOpacity: number): void {
  const key = `${topOpacity}/${bottomOpacity}`;
  let image = shades.get(key);
  if (!image) {
    const width = 2, rows = 256;
    const bytes = new Uint8Array(width * rows * 4);
    for (let row = 0; row < rows; row++) {
      const alpha = Math.round((topOpacity + (bottomOpacity - topOpacity) * (row / (rows - 1))) * 255);
      bytes.set([12, 19, 32, alpha, 12, 19, 32, alpha], row * width * 4);
    }
    const texture = new Texture2D();
    texture.reset({ width, height: rows, format: Texture2D.PixelFormat.RGBA8888 });
    texture.uploadData(bytes);
    image = new SpriteFrame();
    image.texture = texture;
    shades.set(key, image);
  }
  const sprite = frame(parent, 'Scene shadow', 0, y, WIDTH, height).addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = image;
}

export class SceneMotion {
  private readonly art: Node;
  private readonly figure: Node;
  private readonly details: Detail[];
  private readonly speech: Node;
  private readonly bars: Node[];
  private readonly atmosphere: Atmosphere;
  private readonly figureY: number;
  private time = 0;
  private nodUntil = 0;

  constructor(root: Node, name: string, theme: string, private readonly enabled: boolean) {
    this.atmosphere = scenes[theme === 'mall' ? 'shop' : theme] ?? scenes.meeting;

    const stage = card(root, 0, 0, WIDTH, SCENE_HEIGHT, '#2E4354', 0);
    const crop = frame(stage, 'Scenery viewport', 0, 0, WIDTH, SCENE_HEIGHT);
    crop.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    const size = SCENE_HEIGHT + 40;
    this.art = placeArt(crop, theme, (WIDTH - size) / 2, (SCENE_HEIGHT - size) / 2, size);

    this.details = enabled ? this.atmosphere.positions.map(([x, y]) => {
      const node = frame(crop, `Scene accent: ${this.atmosphere.motif}`, x * 2.11, 230 + y * 3.8, 1, 1);
      node.setScale(1.45, 1.45, 1);
      paint(node.addComponent(Graphics), this.atmosphere.motif, this.atmosphere.tint);
      const opacity = node.addComponent(UIOpacity);
      opacity.opacity = 0;
      return { node, opacity, x: node.position.x, y: node.position.y };
    }) : [];

    this.figure = placeCharacter(crop, name, 46, 207, 658, 611);
    this.figureY = this.figure.position.y;
    shade(crop, 0, 236, 0.76, 0);
    shade(crop, 645, 385, 0, 0.99);
    this.speech = card(stage, 565, 655, 67, 37, '#213145', 18);
    this.speech.name = 'NPC speech indicator';
    this.speech.active = false;
    this.bars = [0, 1, 2].map((i) => card(this.speech, 20 + i * 10, 11, 5, 15, palette.gold, 3));
  }

  react(): void {
    this.nodUntil = this.time + 0.35;
  }

  update(dt: number, speaking: boolean, focused: boolean): void {
    if (this.speech.active !== speaking) this.speech.active = speaking;
    if (!this.enabled || focused) return;
    this.time += Math.min(dt, 0.05);
    const t = this.time;
    this.art.setPosition(Math.sin(t * 0.55) * 13, Math.cos(t * 0.63) * 9);
    const arrival = Math.max(0, 1 - t / 0.55);
    this.art.setScale(1 + arrival * arrival * 0.025, 1 + arrival * arrival * 0.025, 1);
    const voice = speaking ? Math.abs(Math.sin(t * 7)) : 0;
    const nod = this.nodUntil > t ? 11 * Math.sin(Math.PI * (this.nodUntil - t) / 0.35) : 0;
    this.figure.setPosition(0, this.figureY + Math.sin(t * 2.4) * 2 + voice * 3 - nod);
    for (const [index, detail] of this.details.entries()) {
      const phase = (t / this.atmosphere.cycle + index * 0.32) % 1;
      const [dx, dy] = this.atmosphere.travel;
      detail.node.setPosition(detail.x + (phase - 0.5) * dx * 2, detail.y + (phase - 0.5) * dy * 2);
      detail.opacity.opacity = Math.round(Math.sin(Math.PI * phase) * 205);
    }
    if (speaking) {
      for (const [i, bar] of this.bars.entries()) {
        bar.setScale(1, 0.35 + Math.abs(Math.sin(t * 12 + i * 1.5)) * 0.85, 1);
      }
    }
  }
}
