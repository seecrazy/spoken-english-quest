import { Node, Quat, Vec3 } from 'cc';
import { ART } from './forms';
import { angleDelta } from '../../domain/mission/first-person';
import { blinkAt, DialogueExpression, glanceAt, HEAD_LIMITS, HeadMotion } from '../../domain/mission/expression';
import type { Expression } from '../../domain/mission/expression';
import { damp, ease, limit, speechPose } from '../../domain/mission/performance';
import type { SpeechFrame } from '../../domain/mission/performance';
import type { Point3 } from './forms';
import { SolidMesh } from './meshes';
import type { RoomMaterials } from './meshes';

type Haircut = 'crop' | 'part' | 'sweep' | 'bob' | 'bun' | 'coils';
type Uniform = 'apron' | 'jacket' | 'coat';
type Outfit = [skin: string, hair: string, cloth: string, trim: string, cut: Haircut, uniform: Uniform];
const outfits: Record<string, Outfit> = {
  Lily: ['#F2B591', '#503128', '#346E62', '#E2AB79', 'bob', 'apron'],
  Avery: ['#C28C68', '#35242E', '#80586B', '#D4AA9C', 'coils', 'jacket'],
  Tom: ['#E9B799', '#5A4234', '#4D7786', '#C8D5D0', 'part', 'jacket'],
  Morgan: ['#AB7257', '#2D2B2E', '#376878', '#C1D5C9', 'crop', 'apron'],
  Maya: ['#DDA57D', '#503334', '#A97945', '#E3BF99', 'sweep', 'coat'],
  Sam: ['#E6AD87', '#4F3940', '#426979', '#BECCC1', 'crop', 'jacket'],
  Alex: ['#D49E7C', '#49352B', '#687550', '#D6C59F', 'sweep', 'coat'],
  Priya: ['#BA7F5C', '#382730', '#755C72', '#D7A47E', 'bun', 'jacket'],
  Jordan: ['#CB9071', '#47312B', '#546D64', '#D1BBA0', 'part', 'coat'],
};
const anatomy = ART.person;
const trouser = '#3E454E', leather = '#35373C', ivory = '#FBF0DA', hardware = '#D1A774';
const cupPaper = '#E9D8BB', icedPlastic = '#A9C9C2';

function joint(mesh: SolidMesh, from: Point3, to: Point3, near: number, far: number, tint: string, depth = 0.96): void {
  mesh.span(from, to, [[0, near * 0.79, near * 0.79 * depth], [0.14, near, near * depth],
    [0.87, far, far * depth], [1, far * 0.87, far * 0.87 * depth]], tint);
}

function trousers(mesh: SolidMesh, side: number): void {
  const x = side * 0.123;
  mesh.loft([x, 0, 0], [[0, 0.160, 0.277, 0.056], [0.026, 0.184, 0.300, 0.056],
    [0.071, 0.184, 0.294, 0.056], [0.138, 0.147, 0.192, 0.012]], leather, 'block');
  const knee: Point3 = [side * 0.116, anatomy.knee, 0.014];
  joint(mesh, [side * 0.107, anatomy.hip, -0.008], [knee[0], knee[1] - 0.028, knee[2]], 0.219, 0.160, trouser);
  joint(mesh, [knee[0], knee[1] + 0.018, knee[2]], [x, anatomy.ankle - 0.03, -0.011], 0.157, 0.125, trouser);
}

function uniform(mesh: SolidMesh, skin: string, cloth: string, trim: string, style: Uniform): void {
  mesh.loft([0, 0, 0], [[0.728, 0.348, 0.222], [0.768, 0.405, 0.239], [0.887, 0.359, 0.215]], trouser, 'block');
  mesh.loft([0, 0, 0], [[0.792, 0.365, 0.231], [anatomy.waist, 0.344, 0.225],
    [1.075, 0.425, 0.286], [anatomy.shoulder, 0.464, 0.262], [1.199, 0.281, 0.212]], cloth, 'block');
  mesh.loft([0, 0, 0], [[1.165, 0.136, 0.126], [1.259, 0.147, 0.131]], skin);
  if (style === 'apron') {
    mesh.loft([0, 0, 0.12], [[0.874, 0.34, 0.066], [1.063, 0.246, 0.074], [1.102, 0.21, 0.055]], trim, 'block');
    for (const side of [-1, 1]) mesh.bevel([side * 0.09, 1.126, 0.132], [0.037, 0.12, 0.031], leather, ART.join);
    return;
  }
  mesh.loft([0, 0, 0.128], [[0.867, 0.04, 0.024], [1.096, 0.125, 0.042], [1.171, 0.209, 0.031]], trim, 'block');
  for (const side of [-1, 1]) {
    mesh.span([side * 0.104, 1.167, 0.127], [side * 0.048, 1.041, 0.161],
      [[0, 0.045, 0.030], [0.52, 0.072, 0.030], [1, 0.016, 0.023]], cloth, 4);
  }
  if (style === 'coat') mesh.bevel([0.124, 0.956, 0.126], [0.105, 0.048, 0.024], trim, ART.join);
}

function hairstyle(mesh: SolidMesh, hair: string, cut: Haircut): void {
  const deep = cut === 'bob' || cut === 'bun' || cut === 'coils';
  mesh.loft([0, 0, 0], [[deep ? 0.23 : 0.291, deep ? 0.363 : 0.344, deep ? 0.285 : 0.282, -0.09],
    [0.357, 0.370, 0.317, -0.037], [0.399, 0.326, 0.277, -0.021],
    [0.427, 0.238, 0.205, -0.027], [anatomy.referenceHead, 0.111, 0.114, -0.043]], hair, 'soft', 14);
  if (cut === 'crop') {
    mesh.loft([0, 0, 0.064], [[0.346, 0.297, 0.169], [0.392, 0.286, 0.151], [0.411, 0.182, 0.106]], hair, 'block');
  } else {
    mesh.span([-0.158, 0.308, 0.084], [0.128, 0.373, 0.097],
      [[0, 0.040, 0.050], [0.28, 0.110, 0.118], [0.71, 0.118, 0.117], [1, 0.048, 0.059]], hair);
  }
  if (cut === 'bob' || cut === 'coils') {
    for (const side of [-1, 1]) {
      mesh.loft([side * 0.14, 0, -0.055], [[0.108, 0.084, 0.091, -0.035], [0.157, 0.135, 0.159],
        [0.258, 0.133, 0.226], [0.326, 0.104, 0.187]], hair);
    }
  }
  if (cut === 'coils') {
    mesh.loft([-0.042, 0.054, -0.076], [[0.278, 0.262, 0.19], [0.326, 0.289, 0.219], [0.368, 0.23, 0.17], [0.383, 0.12, 0.12]], hair);
  }
  if (cut === 'bun') {
    mesh.loft([0, 0, -0.18], [[0.246, 0.074, 0.071], [0.277, 0.146, 0.128], [0.342, 0.153, 0.15], [0.369, 0.085, 0.087]], hair);
  }
  if (cut === 'sweep') mesh.span([0.02, 0.336, -0.121], [0.091, 0.112, -0.175],
    [[0, 0.095, 0.10], [0.36, 0.148, 0.13], [0.78, 0.114, 0.112], [1, 0.061, 0.058]], hair);
}

function faceModel(skin: string): SolidMesh {
  const mesh = new SolidMesh();
  mesh.loft([0, 0, 0], [[anatomy.chin, 0.142, 0.139, 0.039], [0.048, 0.234, 0.231, 0.024],
    [0.130, 0.295, 0.283, 0.013], [0.220, 0.322, 0.311], [0.300, 0.310, 0.313],
    [anatomy.hairline, 0.283, 0.279, -0.007], [0.411, 0.206, 0.210, -0.012]], skin, 'soft', 16);
  for (const side of [-1, 1]) mesh.ball([side * 0.155, 0.162, -0.006], [0.063, 0.095, 0.065], skin);
  mesh.loft([0, 0, 0.133], [[anatomy.noseBase, 0.057, 0.043, 0.014], [0.15, 0.054, 0.064, 0.021],
    [0.194, 0.034, 0.034, 0.016], [0.222, 0.025, 0.022]], skin, 'soft');
  return mesh;
}

function pivot(parent: Node, name: string, x = 0, y = 0, z = 0): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  parent.addChild(node);
  node.setPosition(x, y, z);
  return node;
}

function faceRig(room: RoomMaterials, head: Node, hair: string) {
  const eyeY = anatomy.brow - 0.028;
  const features = [-1, 1].map((side) => {
    const eyes = pivot(head, side < 0 ? 'Left eyelids' : 'Right eyelids', side * anatomy.eye, eyeY, 0.146);
    const socket = new SolidMesh();
    socket.ball([0, 0, 0], [anatomy.eye + 0.007, 0.034, 0.025], '#825343');
    socket.ball([0, -0.003, 0.0085], [anatomy.eye, 0.026, 0.018], ivory);
    room.model(eyes, 'Eye white and lid edge', socket, room.character);
    const dark = new SolidMesh();
    dark.ball([0, 0, 0.017], [0.022, 0.025, 0.012], '#312826');
    dark.ball([-0.004, 0.005, 0.022], [0.007, 0.007, 0.005], '#F5E9D7');
    const iris = room.model(eyes, 'Eye gaze', dark, room.character);
    const browShape = new SolidMesh();
    browShape.span([-0.027, -0.0005, -0.005], [0.027, 0, -0.005],
      [[0, 0.005, 0.006], [0.25, 0.011, 0.011], [0.72, 0.010, 0.009], [1, 0.005, 0.005]], hair, 8);
    const brow = room.model(head, side < 0 ? 'Left eyebrow' : 'Right eyebrow', browShape, room.character);
    const lip = new SolidMesh();
    lip.span([0, 0, 0], [side * 0.023, 0, -0.004],
      [[0, 0.006, 0.010], [0.38, 0.005, 0.009], [1, 0.0027, 0.004]], '#773F3B', 8);
    const corner = room.model(head, side < 0 ? 'Left mouth corner' : 'Right mouth corner', lip, room.character);
    return { side, eyes, iris, brow, corner };
  });

  const lips = new SolidMesh();
  lips.ball([0, 0, 0], [0.045, 0.022, 0.018], '#6D3834');
  const mouth = room.model(head, 'Speech mouth', lips, room.character);
  mouth.setPosition(0, 0.081, 0.151);

  function apply(expression: Readonly<Expression>, opening: number, blink: number, gazeX: number, gazeY: number): void {
    const width = expression.width - opening * 0.12;
    const mouthHeight = Math.min(1.36, expression.jaw + opening * (1.19 - expression.jaw * 0.31));
    const step = opening * 0.0016;
    mouth.setScale(width, mouthHeight, 1);
    mouth.setPosition(0, 0.081 - step, 0.151);
    for (const { side, eyes, iris, brow, corner } of features) {
      eyes.setScale(1, expression.aperture * (1 - blink * 0.96), 1);
      iris.active = blink < 0.90;
      iris.setPosition(gazeX, gazeY - expression.gazeDown, 0);
      const raise = side < 0 ? expression.browLeft : expression.browRight;
      brow.setPosition(side * (anatomy.eye - expression.browPinch), anatomy.brow + 0.005 + raise, 0.150);
      brow.setRotationFromEuler(0, -side * 4, side * expression.browSlope);
      corner.setPosition(side * 0.011 * width, 0.081 - step, 0.152);
      corner.setScale(width, 1, 1);
      corner.setRotationFromEuler(0, 0, side * (expression.corner - opening * 1.7));
    }
  }
  return apply;
}

function armRig(room: RoomMaterials, torso: Node, side: number, skin: string, cloth: string, trim: string) {
  const shoulderPoint: Point3 = [side * 0.194, anatomy.shoulder, -0.018];
  const elbowPoint: Point3 = [side * 0.255, 0.930, 0.026];
  const handY = 0.728;
  const wrist: Point3 = [side * 0.278, handY + 0.038, 0.104];
  const shoulder = pivot(torso, 'Shoulder ' + side, shoulderPoint[0], shoulderPoint[1] - anatomy.waist, shoulderPoint[2]);
  const sleeve = new SolidMesh();
  joint(sleeve, shoulderPoint, [elbowPoint[0], elbowPoint[1] - 0.036, elbowPoint[2]], 0.190, 0.128, cloth);
  room.model(shoulder, 'Upper sleeve', sleeve, room.character).setPosition(-shoulderPoint[0], -shoulderPoint[1], -shoulderPoint[2]);
  const elbow = pivot(shoulder, 'Elbow ' + side, elbowPoint[0] - shoulderPoint[0], elbowPoint[1] - shoulderPoint[1], elbowPoint[2] - shoulderPoint[2]);
  const forearm = new SolidMesh();
  joint(forearm, [elbowPoint[0], elbowPoint[1] + 0.026, elbowPoint[2]], wrist, 0.129, 0.088, cloth);
  forearm.span([wrist[0], handY + 0.065, 0.096], [wrist[0], handY + 0.024, 0.112],
    [[0, 0.103, 0.102], [1, 0.091, 0.087]], trim, 8);
  forearm.loft([wrist[0], handY, 0.12],
    [[-0.044, 0.063, 0.051], [-0.021, 0.09, 0.064, 0.008], [0.016, 0.085, 0.067], [0.065, 0.071, 0.061, -0.012]], skin, 'block');
  room.model(elbow, 'Forearm and hand', forearm, room.character).setPosition(-elbowPoint[0], -elbowPoint[1], -elbowPoint[2]);
  const grip = pivot(elbow, 'Cup grip', wrist[0] - elbowPoint[0], 0.695 - elbowPoint[1], 0.189 - elbowPoint[2]);
  const carry = pivot(grip, 'Carried item');
  return { shoulder, elbow, grip, carry };
}

interface ActorPose {
  time: number;
  dt: number;
  facing: number;
  gazePitch: number;
  engaged: boolean;
  nearby: boolean;
  voice?: SpeechFrame;
  receiving: number;
  reduced: boolean;
}

export function buildActor(room: RoomMaterials, root: Node, name: string) {
  const [skin, hair, clothes, trim, cut, style] = outfits[name] ?? outfits.Tom;
  const node = pivot(root, name);
  const legs = [-1, 1].map((side) => {
    const leg = new SolidMesh();
    trousers(leg, side);
    return room.model(node, side < 0 ? 'Left leg' : 'Right leg', leg, room.character);
  });
  const torso = pivot(node, 'Breathing torso', 0, anatomy.waist);
  const upper = new SolidMesh();
  uniform(upper, skin, clothes, trim, style);
  room.model(torso, 'Jacket and collar', upper, room.character).setPosition(0, -anatomy.waist, 0);
  const hem = new SolidMesh();
  const hemPivot = pivot(torso, 'Cloth follow-through', 0, 0.014, style === 'apron' ? 0.12 : -0.084);
  hem.loft([0, 0, 0], [[-0.145, style === 'apron' ? 0.34 : 0.301, 0.055, 0.004],
    [-0.053, 0.339, 0.062], [0, 0.34, 0.061]], style === 'apron' ? trim : clothes, 'block');
  room.model(hemPivot, 'Cloth hem', hem, room.character);
  let pack: Node | undefined;
  if (name === 'Tom' || name === 'Maya' || name === 'Alex') {
    pack = pivot(torso, 'Travel bag follow-through', 0, 0.252, -0.148);
    const bag = new SolidMesh();
    bag.bevel([0, -0.12, -0.062], [0.276, 0.307, 0.148], '#675448', 0.033);
    bag.bevel([0, -0.173, -0.132], [0.231, 0.134, 0.040], '#806651', 0.013);
    room.model(pack, 'Travel bag', bag, room.character);
  }
  const [left, right] = [-1, 1].map((side) => armRig(room, torso, side, skin, clothes, trim));
  const carry = left.carry;
  const head = room.model(torso, 'Face and hair', faceModel(skin), room.character);
  head.setPosition(0, anatomy.height - anatomy.head - anatomy.waist, 0);
  const headScale = anatomy.head / anatomy.referenceHead;
  head.setScale(headScale, headScale, headScale);
  const hairShape = new SolidMesh();
  hairstyle(hairShape, hair, cut);
  const hairPivot = pivot(head, 'Hair follow-through', 0, 0.316);
  room.model(hairPivot, 'Hair volume', hairShape, room.character).setPosition(0, -0.316, 0);
  const face = faceRig(room, head, hair);
  const acting = new DialogueExpression(), neck = new HeadMotion();

  const seed = name.charCodeAt(0) * 0.41 + name.length;
  let yaw: number | undefined;
  let stance: number | undefined;
  let turning: { age: number; delta: number } | undefined;
  let twist = 0, secondary = 0, opening = 0, gesture = 0, gaze = 0;
  function animate(pose: ActorPose): void {
    const { time, dt, facing, gazePitch, engaged, nearby, voice, receiving, reduced } = pose;
    const idle = (time + seed) * (Math.PI * 2 / 4.2);
    const breath = reduced ? 0 : Math.sin(idle);
    const shift = reduced ? 0 : Math.sin(idle - 0.55);
    const { mouth: emphasis, accent } = speechPose(voice);
    const expression = acting.update(time, engaged ? voice : undefined);
    const motion = reduced ? 0.35 : 1;
    opening = damp(opening, emphasis, dt, 24);
    gesture = damp(gesture, reduced ? 0 : accent * expression.gesture, dt, 12);
    yaw ??= facing;
    if (nearby || engaged) yaw += angleDelta(yaw, facing) * (1 - Math.exp(-dt * (engaged ? 2.6 : 1)));
    stance ??= yaw;
    const stanceDelta = angleDelta(stance, yaw);
    if (!turning && Math.abs(stanceDelta) > 24) turning = { age: 0, delta: limit(stanceDelta, -48, 48) };
    let footBalance = 0;
    if (turning) {
      turning.age += dt;
      const first = turning.delta > 0 ? 1 : 0;
      for (const [index, leg] of legs.entries()) {
        const foot = ease((turning.age - (first === index ? 0 : 0.23)) / 0.23);
        const lift = Math.sin(foot * Math.PI) * (reduced ? 0.013 : 0.043);
        leg.setPosition(0, lift, 0);
        leg.setRotationFromEuler(0, stance + foot * turning.delta, 0);
        footBalance += (index === 1 ? -1 : 1) * lift;
      }
      if (turning.age >= 0.46) {
        stance += turning.delta;
        turning = undefined;
      }
    } else {
      for (const leg of legs) leg.setRotationFromEuler(0, stance, 0);
    }
    const sight = limit(angleDelta(yaw, facing), -HEAD_LIMITS.yaw, HEAD_LIMITS.yaw);
    const turn = neck.update(time, {
      yaw: engaged ? sight : (sight * 0.28 + shift * 3.2) * motion,
      pitch: (engaged ? gazePitch : 0) + (expression.pitch + breath * 0.8 + expression.nod * accent) * motion,
      roll: (expression.roll + shift * 1.2 - sight * 0.06) * motion,
    });
    twist = damp(twist, -turn.yaw * 0.072 + shift * 1.15, dt, 3.2);
    secondary = damp(secondary, twist, dt, 3.9);
    const bearing = yaw * Math.PI / 180, sine = Math.sin(bearing), cosine = Math.cos(bearing);
    const balance = shift * 0.013 + footBalance * 0.73 - receiving * 0.014;
    torso.setPosition(balance * cosine + receiving * 0.019 * sine, anatomy.waist + breath * 0.003,
      -balance * sine + receiving * 0.019 * cosine);
    torso.setScale(1, 1 + breath * 0.009, 1 + breath * 0.013);
    torso.setRotationFromEuler(breath * 0.65 + receiving * 3.2 + expression.lean * motion, yaw, twist * 0.65);
    head.setRotationFromEuler(turn.pitch, turn.yaw, turn.roll);
    const glance = glanceAt(time, seed, voice) * (seed % 2 > 1 ? 1 : -1) * 0.004 * motion;
    gaze = damp(gaze, glance, dt, 7);
    const gazeX = limit((sight - turn.yaw) * (engaged ? 0.00043 : 0.00023) + gaze, -0.007, 0.007);
    const gazeY = engaged ? limit((turn.pitch - gazePitch) * 0.00036, -0.004, 0.004) : 0;
    face(expression, opening, blinkAt(time, seed), gazeX, gazeY);
    hairPivot.setRotationFromEuler(secondary * 0.62, (turn.yaw * 0.072 + secondary * 0.32) * 0.75, secondary * 0.83);
    hemPivot.setRotationFromEuler(secondary * 1.12 + breath * 0.45, 0, secondary * 0.65);
    pack?.setRotationFromEuler(secondary, -secondary * 0.8, secondary * 1.92);
    const holding = carry.children.some((child) => child.active);
    const offer = Math.max(receiving, holding ? 0.52 : 0);
    left.shoulder.setRotationFromEuler(-offer * 27 + shift, offer * 6, -offer * 5);
    left.elbow.setRotationFromEuler(-offer * 42, 0, 0);
    right.shoulder.setRotationFromEuler(-gesture * 16 - shift, 0, gesture * 4);
    right.elbow.setRotationFromEuler(-gesture * 29, gesture * -7, 0);
  }
  return { node, grip: left.grip, carry, animate };
}

export function notebook(mesh: SolidMesh, x: number, y: number, z: number, size = 1): void {
  mesh.bevel([x, y, z], [0.175 * size, 0.023 * size, 0.249 * size], '#754D3C', ART.join * size);
  mesh.bevel([x, y + 0.015 * size, z + 0.007 * size], [0.157 * size, 0.014 * size, 0.213 * size], '#EBDBAD', 0.005 * size);
  mesh.bevel([x, y + 0.025 * size, z - 0.087 * size], [0.074 * size, 0.016 * size, 0.037 * size], hardware, 0.005 * size);
}

export function buildHand(room: RoomMaterials, camera: Node, theme: string) {
  const arm = new Node('First-person hands');
  arm.layer = camera.layer;
  camera.addChild(arm);
  const hand = new SolidMesh();
  joint(hand, [0.053, -0.111, 0.103], [0.04, -0.1, 0.059], 0.099, 0.088, '#D2AA82');
  joint(hand, [0.042, -0.1, 0.067], [0.016, -0.076, -0.01], 0.078, 0.101, '#D79C78', 0.64);
  for (let i = 0; i < 4; i++) {
    const x = -0.016 + i * 0.02;
    joint(hand, [x, -0.086, 0.011], [x - 0.006, -0.059, -0.039 + i * 0.007], 0.025, 0.019, '#DDA581');
  }
  joint(hand, [-0.018, -0.08, 0.037], [-0.053, -0.053, -0.012], 0.040, 0.025, '#E2A987');
  room.model(arm, 'Hand and jacket cuff', hand);

  const board = new SolidMesh();
  notebook(board, 0, 0, -0.073);
  const clipboard = room.model(arm, 'Field notebook', board);
  clipboard.setPosition(0, -0.038, -0.02);
  clipboard.setRotationFromEuler(-25, -7, -9);
  const cup = room.model(arm, 'Coffee in hand', cupModel());
  const icedCup = room.model(arm, 'Iced coffee in hand', cupModel(true));
  const bag = room.model(arm, 'Parcel in hand', theme === 'shop' || theme === 'market' ? shopOrder(theme === 'market') : parcelModel());
  for (const item of [cup, icedCup, bag]) {
    item.setPosition(0.012, -0.092, -0.064);
    item.active = false;
  }
  const upper = new SolidMesh(), lower = new SolidMesh();
  joint(upper, [0, 0, 0], [0, 1.03, 0], 0.149, 0.114, '#875243');
  joint(lower, [0, -0.035, 0], [0, 1, 0], 0.116, 0.088, '#875243');
  const upperSleeve = room.model(camera, 'First-person upper sleeve', upper);
  const lowerSleeve = room.model(camera, 'First-person forearm', lower);
  const shoulder = new Vec3(0.30, -0.48, -0.18), wristOffset = new Vec3(0.042, -0.101, 0.063);
  const wrist = new Vec3(), elbow = new Vec3(), direction = new Vec3();
  const rotation = new Quat();
  function fitSleeve(sleeve: Node, from: Vec3, to: Vec3): void {
    Vec3.subtract(direction, to, from);
    const length = direction.length();
    if (length > 0.001) Quat.rotationTo(rotation, Vec3.UNIT_Y, direction.multiplyScalar(1 / length));
    sleeve.setPosition(from);
    sleeve.setRotation(rotation);
    sleeve.setScale(1, Math.max(0.001, length), 1);
  }
  function reachSleeve(): void {
    Vec3.transformQuat(wrist, wristOffset, arm.rotation);
    Vec3.add(wrist, wrist, arm.position);
    const bend = limit((1.08 - Vec3.distance(shoulder, wrist)) / 0.72);
    Vec3.lerp(elbow, shoulder, wrist, 0.52);
    elbow.add3f(0.067 * bend, -0.105 * bend, 0);
    fitSleeve(upperSleeve, shoulder, elbow);
    fitSleeve(lowerSleeve, elbow, wrist);
  }
  return { arm, clipboard, cup, icedCup, bag, reachSleeve };
}

export function cupModel(iced = false): SolidMesh {
  const mesh = new SolidMesh();
  mesh.loft([0, 0, 0], [[0, 0.073, 0.073], [0.012, 0.085, 0.085], [0.151, 0.111, 0.111], [0.162, 0.113, 0.113]],
    iced ? icedPlastic : cupPaper, 'ellipse', 16);
  mesh.loft([0, 0, 0], [[0.050, 0.096, 0.096], [0.107, 0.108, 0.108]], iced ? '#417E78' : '#A7654A', 'ellipse', 16);
  const lid = iced ? '#CFDED1' : '#51423B';
  mesh.loft([0, 0, 0], [[0.156, 0.121, 0.121], [0.166, 0.128, 0.128], [0.177, 0.115, 0.115]], lid, 'ellipse', 16);
  if (iced) {
    mesh.loft([0, 0, 0], [[0.176, 0.115, 0.115], [0.185, 0.097, 0.097]], lid, 'ellipse', 16);
    mesh.span([-0.019, 0.178, -0.01], [-0.032, 0.228, -0.022], [[0, 0.012, 0.012], [1, 0.012, 0.012]], '#3C6250', 8);
  } else {
    mesh.rim([0, 0.180, 0], 0.115, 0.019, 0.012, lid, 16, 0.035);
    mesh.cylinder([0, 0.176, 0.035], [0.018, 0.004, 0.018], '#2D2B29');
  }
  return mesh;
}

function parcelModel(): SolidMesh {
  const mesh = new SolidMesh();
  mesh.bevel([0, 0.073, 0], [0.16, 0.146, 0.128], '#B8875B', ART.join);
  mesh.box([0, 0.147, 0], [0.043, 0.009, 0.123], '#DBB77D');
  return mesh;
}

export function shopOrder(produce: boolean): SolidMesh {
  if (!produce) {
    const mesh = new SolidMesh();
    mesh.loft([0, 0, 0], [[0, 0.073, 0.073], [0.012, 0.087, 0.087], [0.198, 0.087, 0.087],
      [0.229, 0.049, 0.049], [0.245, 0.041, 0.041]], '#9DBFB5');
    mesh.loft([0, 0, 0], [[0.086, 0.091, 0.091], [0.163, 0.091, 0.091]], '#D9D9AB');
    mesh.loft([0, 0, 0], [[0.235, 0.049, 0.049], [0.257, 0.049, 0.049], [0.261, 0.043, 0.043]], '#508572');
    return mesh;
  }
  const mesh = new SolidMesh();
  mesh.loft([0, 0, 0], [[0, 0.171, 0.13], [0.025, 0.19, 0.145], [0.167, 0.218, 0.153]], '#BD895C', 'block');
  mesh.bevel([0, 0.168, 0], [0.204, 0.012, 0.132], '#906346', 0.004);
  for (const side of [-1, 1]) {
    const z = side * 0.05;
    mesh.bevel([0, 0.225, z], [0.111, 0.014, 0.021], '#D3A670', 0.004);
    for (const end of [-1, 1]) mesh.span([end * 0.071, 0.155, z], [end * 0.047, 0.225, z],
      [[0, 0.014, 0.021], [1, 0.014, 0.021]], '#D3A670', 6);
  }
  return mesh;
}
