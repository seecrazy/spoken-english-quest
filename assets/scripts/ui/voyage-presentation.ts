import { Color, Graphics, Node, screen, Sprite, SpriteFrame, Texture2D, TTFFont, UITransform, view } from 'cc';
import { loadBundle } from './content-assets';
import { frame, text } from './draw';

const coast = ['dawn', 'dawn', 'tide', 'tide', 'night', 'night'] as const;
const tints = ['#FFF3ED', '#FFE6DA', '#F4FFF0', '#FFF3DE', '#DFECEF', '#EAE5FF'];
let titleFont: Promise<TTFFont | undefined> | undefined;
const scenery = new Map<string, Promise<SpriteFrame | undefined>>();

function background(name: string): Promise<SpriteFrame | undefined> {
  const ready = scenery.get(name);
  if (ready) return ready;
  const pending = loadBundle('world_art').then((bundle) => new Promise<SpriteFrame | undefined>((resolve) => {
    bundle.load('voyage/' + name + '/texture', Texture2D, (error, texture) => {
      if (error) { resolve(undefined); return; }
      const image = new SpriteFrame();
      image.texture = texture;
      resolve(image);
    });
  })).catch(() => undefined);
  scenery.set(name, pending);
  void pending.then((image) => { if (!image) scenery.delete(name); });
  return pending;
}

export class VoyageBackdrop {
  private readonly sprite: Sprite;
  private readonly bounds: UITransform;
  readonly node: Node;

  constructor(parent: Node, chapter: number) {
    const node = this.node = new Node('Painted archipelago');
    node.layer = parent.layer;
    parent.addChild(node);
    node.setSiblingIndex(0);
    this.bounds = node.addComponent(UITransform);
    this.sprite = node.addComponent(Sprite);
    this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    this.sprite.color = new Color().fromHEX(tints[chapter]);
    this.resize();
    void background(coast[chapter]).then((image) => {
      if (!node.isValid || !image) return;
      this.sprite.spriteFrame = image;
      this.resize();
    });
  }

  resize(): void {
    const canvas = this.node.parent?.getComponent(UITransform);
    if (!canvas) return;
    const size = this.sprite.spriteFrame?.originalSize;
    const aspect = size && size.height > 0 ? size.width / size.height : 672 / 1194;
    const window = screen.windowSize;
    // The UI canvas stays at the design resolution on phones with a taller screen.
    const visibleWidth = Math.max(canvas.width, window.width / view.getScaleX());
    const visibleHeight = Math.max(canvas.height, window.height / view.getScaleY());
    const height = Math.max(visibleHeight, visibleWidth / aspect);
    const width = height * aspect;
    this.bounds.setContentSize(width, height);
    // Keep the moon inside narrow views and the horizon inside wide ones.
    this.node.setPosition(-(width - visibleWidth) * 0.17, -(height - visibleHeight) * 0.17);
  }
}

export function voyageTitle(parent: Node, value: string, x: number, y: number, w: number, h: number,
  size: number, tint: string, centered = false): void {
  const label = text(parent, value, x, y, w, h, size, tint, false, centered);
  label.lineHeight = Math.ceil(size * 1.05);
  label.fontFamily = 'Georgia';
  titleFont ??= loadBundle('world_art').then((bundle) => new Promise<TTFFont | undefined>((resolve) => {
    bundle.load('voyage/InstrumentSerif-Regular', TTFFont, (error, font) => resolve(error ? undefined : font));
  })).catch(() => undefined);
  void titleFont.then((font) => {
    if (!label.isValid || !font) return;
    label.font = font;
    label.useSystemFont = false;
  });
}

export function voyageRule(parent: Node, centerX: number, y: number, w: number, tint = '#F0D8B18A'): void {
  const pen = frame(parent, 'Divider', centerX - w / 2, y, w, 7).addComponent(Graphics);
  pen.strokeColor = new Color().fromHEX(tint);
  pen.lineWidth = 1.4;
  pen.moveTo(-w / 2, 0);
  pen.lineTo(-7, 0);
  pen.moveTo(7, 0);
  pen.lineTo(w / 2, 0);
  pen.stroke();
  pen.fillColor = pen.strokeColor;
  pen.moveTo(0, 3.5);
  pen.lineTo(3.5, 0);
  pen.lineTo(0, -3.5);
  pen.lineTo(-3.5, 0);
  pen.close();
  pen.fill();
}
