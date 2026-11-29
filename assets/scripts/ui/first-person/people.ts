import { Node } from 'cc';
import { SolidMesh } from './meshes';
import type { RoomMaterials } from './meshes';

type Outfit = [string, string, string, string];
const outfits: Record<string, Outfit> = {
  Lily: ['#E7AC88', '#412B26', '#3E7760', '#F0C997'],
  Avery: ['#AA765C', '#382434', '#996174', '#D8AF9C'],
  Tom: ['#E0AE90', '#4F3C33', '#527D8D', '#E7C59B'],
  Morgan: ['#8E573F', '#302F33', '#346678', '#CAD9CA'],
  Maya: ['#D7986C', '#493136', '#B88549', '#EDCAA0'],
  Sam: ['#DDA785', '#4A3C45', '#4D7684', '#C8D4BC'],
  Alex: ['#C99478', '#47342A', '#61794E', '#D0B68A'],
  Priya: ['#A96849', '#362634', '#856776', '#DAAB7D'],
  Jordan: ['#C38763', '#422C29', '#577269', '#D5BD9A'],
};
const ivory = '#EDDBB9', dark = '#30333A', brass = '#DEB47E';

export function buildActor(room: RoomMaterials, root: Node, name: string): { node: Node; mouth: Node; head: Node } {
  const [skin, hair, clothes, trim] = outfits[name] ?? outfits.Tom;
  const node = new Node(name);
  root.addChild(node);
  node.layer = root.layer;
  const body = new SolidMesh();
  for (const side of [-1, 1]) {
    body.ball([side * 0.12, 0.09, 0.048], [0.217, 0.18, 0.33], dark);
    body.ball([side * 0.119, 0.39, 0], [0.205, 0.64, 0.215], '#4A4D54');
    body.ball([side * 0.266, 1.039, 0], [0.18, 0.42, 0.22], clothes);
    body.ball([side * 0.297, 0.78, 0.02], [0.155, 0.31, 0.17], clothes);
    body.ball([side * 0.30, 0.635, 0.04], [0.114, 0.146, 0.145], skin);
  }
  body.ball([0, 0.76, 0], [0.50, 0.40, 0.31], clothes);
  body.ball([0, 1.035, 0], [0.525, 0.49, 0.32], clothes);
  body.box([0, 1.116, 0.152], [0.195, 0.235, 0.04], trim);
  body.cylinder([0, 1.294, 0], [0.14, 0.18, 0.14], skin);
  body.box([0.142, 1.125, 0.153], [0.103, 0.044, 0.032], brass);
  for (let i = 0; i < 3; i++) body.ball([0, 0.79 + i * 0.077, 0.165], [0.035, 0.035, 0.029], trim);
  room.model(node, 'Tailored uniform', body, room.character);

  const face = new SolidMesh();
  face.ball([0, 0.145, 0], [0.325, 0.388, 0.316], skin);
  face.ball([0, 0.264, -0.024], [0.343, 0.22, 0.315], hair);
  const swept = name === 'Avery' || name === 'Maya' || name === 'Lily' || name === 'Priya';
  for (const side of [-1, 1]) {
    face.ball([side * 0.152, 0.124, 0.001], [0.061, 0.1, 0.08], skin);
    face.ball([side * 0.131, swept ? 0.148 : 0.22, -0.039], [0.127, swept ? 0.326 : 0.184, 0.183], hair);
    face.ball([side * 0.065, 0.161, 0.128], [0.070, 0.047, 0.033], ivory);
    face.ball([side * 0.059, 0.161, 0.146], [0.033, 0.038, 0.021], '#352B26');
    face.ball([side * 0.057, 0.169, 0.155], [0.011, 0.012, 0.009], '#FFFFFF');
    face.ball([side * 0.064, 0.202, 0.126], [0.078, 0.018, 0.017], hair);
  }
  face.ball([0, 0.128, 0.156], [0.073, 0.075, 0.082], skin);
  face.ball([-0.06, 0.258, 0.091], [0.165, 0.089, 0.112], hair);
  if (name === 'Jordan') face.ball([0, 0.034, 0.078], [0.16, 0.068, 0.16], hair);
  if (name === 'Sam') face.box([0, 0.171, 0.153], [0.205, 0.012, 0.025], '#614B45');
  const head = room.model(node, 'Face and hair', face, room.character);
  head.setPosition(0, 1.264, 0);
  const lips = new SolidMesh();
  lips.ball([0, 0, 0], [0.065, 0.027, 0.021], '#743C38');
  const mouth = room.model(head, 'Speech mouth', lips);
  mouth.setPosition(0, 0.063, 0.147);
  return { node, mouth, head };
}

export function buildHand(room: RoomMaterials, camera: Node): { arm: Node; clipboard: Node; cup: Node; icedCup: Node; bag: Node } {
  const arm = new Node('First-person hands');
  arm.layer = camera.layer;
  camera.addChild(arm);
  const grip = new SolidMesh();
  grip.ball([0.052, -0.127, 0.12], [0.115, 0.071, 0.31], '#A65946');
  grip.ball([0.026, -0.095, 0.027], [0.11, 0.064, 0.14], '#CE956D');
  grip.box([0.047, -0.117, 0.077], [0.112, 0.075, 0.041], '#BF7858');
  for (let i = 0; i < 4; i++) {
    grip.ball([0.008 + i * 0.022, -0.064, -0.024 - i * 0.005], [0.026, 0.049, 0.074], '#DBA27A');
  }
  grip.ball([-0.034, -0.061, 0.016], [0.048, 0.058, 0.075], '#D59A72');
  room.model(arm, 'Hand and jacket cuff', grip);

  const board = new SolidMesh();
  board.box([0, 0.011, -0.077], [0.174, 0.023, 0.234], '#8E6049');
  board.box([0, 0.027, -0.077], [0.15, 0.009, 0.194], '#F1DDAC');
  board.box([0, 0.037, -0.166], [0.066, 0.015, 0.023], brass);
  for (let i = 0; i < 4; i++) board.box([-.012 + i * .006, 0.033, -0.138 + i * 0.033], [0.101 - i * 0.011, 0.003, 0.004], '#938267');
  const clipboard = room.model(arm, 'Field notebook', board);
  clipboard.setPosition(0, -0.035, -0.02);
  clipboard.setRotationFromEuler(-27, -7, -9);
  const cup = room.model(arm, 'Coffee in hand', cupModel());
  cup.setPosition(0.015, -0.014, -0.068);
  cup.setScale(0.49, 0.49, 0.49);
  cup.active = false;
  const icedCup = room.model(arm, 'Iced coffee in hand', cupModel(true));
  icedCup.setPosition(0.015, -0.014, -0.068);
  icedCup.setScale(0.49, 0.49, 0.49);
  icedCup.active = false;
  const parcel = new SolidMesh();
  parcel.box([0, 0.041, -0.075], [0.132, 0.127, 0.16], '#B78456');
  parcel.box([0, 0.055, -0.075], [0.03, 0.13, 0.166], '#DED098');
  const bag = room.model(arm, 'Parcel in hand', parcel);
  bag.active = false;
  return { arm, clipboard, cup, icedCup, bag };
}

export function cupModel(iced = false): SolidMesh {
  const mesh = new SolidMesh();
  mesh.cylinder([0, 0.124, 0], [0.151, 0.244, 0.151], iced ? '#ADC7B7' : '#EED9AB');
  mesh.cylinder([0, 0.13, 0], [0.159, 0.105, 0.159], iced ? '#4D8C86' : '#AF6B50');
  mesh.cylinder([0, 0.247, 0], [0.171, 0.035, 0.171], iced ? '#C5DED0' : '#513B35');
  return mesh;
}

export function shopOrder(produce: boolean): SolidMesh {
  const mesh = new SolidMesh();
  if (produce) {
    mesh.box([0, 0.13, 0], [0.24, 0.26, 0.21], '#BE8154');
    for (const side of [-1, 1]) {
      mesh.box([side * 0.078, 0.29, 0], [0.024, 0.12, 0.025], '#D9AF79');
      mesh.ball([side * 0.044, 0.265, 0.038], [0.105, 0.122, 0.092], side < 0 ? '#93A85B' : '#BE6B46');
    }
    mesh.box([0, 0.34, 0], [0.18, 0.025, 0.031], '#D9AF79');
  } else {
    mesh.cylinder([0, 0.155, 0], [0.125, 0.31, 0.125], '#9BCCC5');
    mesh.cylinder([0, 0.17, 0], [0.132, 0.079, 0.132], '#D4DEAD');
    mesh.cylinder([0, 0.334, 0], [0.076, 0.065, 0.076], '#76AC8E');
  }
  return mesh;
}
