import { Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import type { AssetManager, Node } from 'cc';
import { loadBundle } from './content-assets';
import { frame } from './draw';

const names: Record<string, string> = {
  cafe: 'cafe', airport: 'airport', hotel: 'hotel', street: 'street', restaurant: 'restaurant',
  office: 'office', meeting: 'meeting', music: 'music', clinic: 'clinic',
  mall: 'shop', shop: 'shop', home: 'home', campus: 'campus',
};

const loaded = new Map<string, Promise<SpriteFrame>>();

function imageFrame(source: string, path: string, resolveBundle: () => Promise<AssetManager.Bundle>): Promise<SpriteFrame> {
  const key = `${source}/${path}`;
  const previous = loaded.get(key);
  if (previous) return previous;

  const pending = resolveBundle().then((bundle) => new Promise<SpriteFrame>((resolve, reject) => {
    bundle.load(`${path}/texture`, Texture2D, (error, texture) => {
      if (error) { reject(error); return; }
      const image = new SpriteFrame();
      image.texture = texture;
      resolve(image);
    });
  }));
  loaded.set(key, pending);
  void pending.catch(() => loaded.delete(key));
  return pending;
}

function showImage(node: Node, image: SpriteFrame): void {
  if (!node.isValid || !node.parent) return;
  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = image;
}

export function loadWorldFrame(path: string): Promise<SpriteFrame> {
  return imageFrame('world_art', path, () => loadBundle('world_art'));
}

export function placeArt(parent: Node, theme: string, x: number, y: number, size: number, height = size): Node {
  const name = theme === 'market' ? 'street' : theme === 'store' ? 'shop' : names[theme] ?? 'meeting';
  const node = frame(parent, 'Scenery artwork', x, y, size, height);
  void loadWorldFrame(`illustrations/${name}`)
    .then((image) => showImage(node, image)).catch(() => {});
  return node;
}

export function placeCharacter(parent: Node, character: string, x: number, y: number, width: number, height: number): Node {
  const name = character.toLowerCase();
  const node = frame(parent, 'Foreground NPC', x, y, width, height);
  void imageFrame('cast', name, () => loadBundle('cast'))
    .then((image) => showImage(node, image))
    .catch(() => {
      if (!node.isValid || !node.parent) return;
      // The portrait keeps the speaker identifiable if the art bundle cannot load.
      const portrait = frame(node, 'NPC portrait', (width - 174) / 2, 154, 174, 174);
      void imageFrame('world_art', `illustrations/npc_${name}`, () => loadBundle('world_art'))
        .then((image) => showImage(portrait, image)).catch(() => {});
    });
  return node;
}

export function placeCafeSprite(parent: Node, name: string, x: number, y: number, w: number, h: number,
  ready?: () => void): Node {
  const node = frame(parent, name, x, y, w, h);
  void imageFrame('cast', `cafe/${name}`, () => loadBundle('cast')).then((image) => {
    if (!node.isValid || !node.parent) return;
    showImage(node, image);
    ready?.();
  }).catch(() => {});
  return node;
}

export function placeWorldSprite(parent: Node, path: string, x: number, y: number, w: number, h: number,
  ready?: () => void): Node {
  const name = path.split('/').pop()!;
  const node = frame(parent, `World ${name}`, x, y, w, h);
  void loadWorldFrame(path).then((image) => {
    if (!node.isValid || !node.parent) return;
    const { width, height } = image.texture!;
    const scale = Math.min(w / width, h / height);
    node.getComponent(UITransform)!.setContentSize(width * scale, height * scale);
    showImage(node, image);
    ready?.();
  }).catch(() => {});
  return node;
}
