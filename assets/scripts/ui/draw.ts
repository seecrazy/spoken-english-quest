import { Color, Graphics, Label, Node, UITransform } from 'cc';

export const palette = {
  paper: '#FFF6EE', ink: '#1F3A5F', coral: '#FF7A59', gold: '#FFD23F',
  white: '#FFFFFF', muted: '#617387', line: '#EADCCE', pale: '#FFE9DE',
  soft: '#E6F0EC', green: '#326B56', error: '#973D35',
};

export function color(value: string): Color {
  return new Color().fromHEX(value);
}

export function frame(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  parent.addChild(node);
  const box = node.addComponent(UITransform);
  box.setContentSize(w, h);
  const bounds = parent.getComponent(UITransform)!;
  node.setPosition(x + w / 2 - bounds.width / 2, bounds.height / 2 - y - h / 2);
  return node;
}

export function card(parent: Node, x: number, y: number, w: number, h: number, tint: string, radius: number, stroke?: string): Node {
  const node = frame(parent, 'Panel', x, y, w, h);
  const pen = node.addComponent(Graphics);
  pen.fillColor = color(tint);
  pen.roundRect(-w / 2, -h / 2, w, h, radius);
  pen.fill();
  if (stroke) {
    pen.strokeColor = color(stroke);
    pen.lineWidth = 2;
    pen.roundRect(-w / 2, -h / 2, w, h, radius);
    pen.stroke();
  }
  return node;
}

export function text(parent: Node, value: string, x: number, y: number, w: number, h: number,
  size: number, tint = palette.ink, bold = false, center = false): Label {
  const label = frame(parent, value.slice(0, 35) || 'Status', x, y, w, h).addComponent(Label);
  label.fontSize = size;
  label.lineHeight = Math.ceil(size * 1.33);
  label.horizontalAlign = center ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
  label.enableWrapText = true;
  label.isBold = bold;
  label.color = color(tint);
  label.string = value;
  return label;
}

export function button(parent: Node, label: string, x: number, y: number, w: number, h: number,
  action?: () => void, primary = false): Node {
  const node = card(parent, x, y, w, h, primary ? palette.ink : palette.white, Math.min(24, h / 2), primary ? undefined : palette.line);
  node.name = label;
  text(node, label, 8, 4, w - 16, h - 8, h > 90 ? 30 : h > 64 ? 26 : 23,
    primary ? palette.white : action ? palette.ink : palette.muted, true, true);
  if (action) node.on(Node.EventType.TOUCH_END, action);
  return node;
}

export function doorway(parent: Node, x: number, y: number): void {
  const shape = frame(parent, 'Door illustration', x, y, 210, 228);
  const pen = shape.addComponent(Graphics);
  pen.fillColor = color('#29486E');
  pen.circle(12, 0, 100);
  pen.fill();
  pen.strokeColor = color('#56728E');
  pen.lineWidth = 2;
  pen.circle(12, 0, 87);
  pen.stroke();
  pen.fillColor = color(palette.gold);
  pen.roundRect(-26, -73, 89, 149, 8);
  pen.fill();
  pen.fillColor = color(palette.coral);
  pen.moveTo(-27, 70);
  pen.lineTo(32, 49);
  pen.lineTo(32, -57);
  pen.lineTo(-27, -77);
  pen.close();
  pen.fill();
  pen.fillColor = color(palette.ink);
  pen.circle(17, -5, 5);
  pen.fill();
  pen.strokeColor = color(palette.gold);
  pen.lineWidth = 4;
  pen.moveTo(-88, 43);
  pen.lineTo(-72, 43);
  pen.moveTo(-80, 35);
  pen.lineTo(-80, 51);
  pen.moveTo(84, 50);
  pen.lineTo(96, 50);
  pen.moveTo(90, 44);
  pen.lineTo(90, 56);
  pen.stroke();
}
