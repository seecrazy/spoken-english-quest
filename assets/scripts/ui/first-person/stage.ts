import { Camera, Color, DirectionalLight, FogInfo, Graphics, Input, input, KeyCode, Label, Layers, Node, PointLight, Rect, screen, UITransform, Vec3 } from 'cc';
import type { EventKeyboard, EventTouch, Scene } from 'cc';
import { angleDelta, BASE_FOV, bearing, FirstPersonTravel, routeLength, TILE_METRES as M, viewFeedback } from '../../domain/mission/first-person';
import type { LookSensitivity } from '../../domain/mission/first-person';
import { damp, ease, Gait, MOTIONS, reachPose } from '../../domain/mission/performance';
import type { Interaction, SpeechFrame } from '../../domain/mission/performance';
import type { Tile, WalkingGrid } from '../../domain/mission/maps';
import { button, card, color, frame, text } from '../draw';
import { doorway, interactionFixture, pickupTray } from './fixtures';
import { ART } from './forms';
import { RoomMaterials, SolidMesh } from './meshes';
import { buildActor, buildHand, cupModel, shopOrder } from './people';
import { buildScenery, venues } from './scenery';
import { SpatialAudio, touchFeedback } from './spatial-audio';

export interface StageSpot<T extends string> extends Tile { id: T; label: string; actor?: string; counterOffset?: number; door?: boolean }
export interface StageOptions<T extends string> {
  uiCamera: Camera;
  grid: WalkingGrid;
  start: Tile;
  spots: StageSpot<T>[];
  theme: string;
  top: number;
  height: number;
  reduced: boolean;
  sensitivity: LookSensitivity;
  sound: boolean;
  guideList?: boolean;
  canWalk(): boolean;
  canInteract?(spot: StageSpot<T>): boolean;
  action?(spot: StageSpot<T>): Interaction | undefined;
  moved(tile: Tile): void;
  interact(spot: StageSpot<T>): void | boolean;
}

interface Place<T extends string> {
  spot: StageSpot<T>;
  model: Node;
  marker: Node;
  actor?: ReturnType<typeof buildActor>;
  door?: Node;
}

const mint = '#AFE5B1';
const empty = { forward: 0, side: 0, sprint: false };
interface Conversation<T> {
  target?: T;
  voice?: SpeechFrame;
  busy?: boolean;
}
interface ActiveAction<T> {
  target: T;
  kind: Interaction;
  age: number;
  touched: boolean;
  commit(): boolean;
}

export class FirstPersonStage<T extends string> {
  readonly root: Node;
  private readonly controls: UITransform;
  private readonly scene: Scene;
  private readonly world: Node;
  private readonly camera: Camera;
  private readonly travel: FirstPersonTravel<StageSpot<T>>;
  private readonly materials: RoomMaterials;
  private readonly sound: SpatialAudio;
  private readonly places: Place<T>[];
  private readonly hands: ReturnType<typeof buildHand>;
  private readonly venue: (typeof venues)[string];
  private readonly dust: Node[];
  private readonly sparks: Node[];
  private readonly routeMarks: Node[];
  private readonly waypoint: Node;
  private readonly lamp: PointLight;
  private readonly aim: Node;
  private readonly lock: Node;
  private readonly message: Label;
  private readonly targetPlate: Node;
  private readonly guide: Label;
  private readonly assist: Node;
  private readonly stickKnob: Node;
  private readonly stickControl: Node;
  private readonly sprintButton: Node;
  private readonly hot: Node;
  private readonly cold: Node;
  private readonly goods?: Node;
  private readonly delivered?: [Node, Node];
  private readonly steam: Node[];
  private readonly order: Node;
  private hotSteam = false;
  private readonly previousClear: Camera['clearFlags'];
  private readonly previousFog: boolean;
  private readonly oldFog: { color: Color; start: number; end: number; type: number };
  private readonly oldAmbient: { sky: Color; ground: Color; lux: number };
  private readonly keys = new Set<KeyCode>();
  private readonly touches = new Map<number, { moving: boolean; x: number; y: number; distance: number; aim?: T }>();
  private stick: Tile = { x: 0, y: 0 };
  private guidance?: T;
  private focused?: StageSpot<T>;
  private flashing?: T;
  private list?: Node;
  private time = 0;
  private readonly gait = new Gait();
  private readonly contactPoint = new Vec3();
  private readonly cupOffset = new Vec3(0.012, -0.092, -0.064);
  private readonly palmOffset = new Vec3(0.016, -0.076, -0.01);
  private readonly handleOffset = new Vec3(0.84, 0.95, 0.12);
  private readonly armOffset = new Vec3();
  private action?: ActiveAction<T>;
  private pressAt = -5;
  private yaw = 0;
  private pitch = -2;
  private sprintTouch = false;
  private swing = 0;
  private frameTime = 1 / 60;
  private thin = false;
  private open = 0;
  private doorOpen = false;
  private doorStart = 0;
  private doorAt = -1;
  private disposed = false;
  private viewportKey = '';

  constructor(parent: Node, private readonly options: StageOptions<T>) {
    const { uiCamera, top, height, grid, theme } = options;
    this.root = frame(parent, 'First-person viewport', 0, top, 750, height);
    const gestures = frame(this.root, 'Movement and look input', 0, 0, 750, height);
    this.controls = this.root.getComponent(UITransform)!;
    this.scene = parent.scene!;
    this.venue = venues[theme] ?? venues.office;
    this.travel = new FirstPersonTravel(grid, options.start);
    this.sound = new SpatialAudio(options.sound, Boolean(this.venue.open));
    this.world = new Node('3D room · ' + theme);
    this.world.layer = Layers.Enum.DEFAULT;
    this.scene.addChild(this.world);
    this.previousClear = uiCamera.clearFlags;
    uiCamera.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
    const fog = this.scene.globals.fog;
    this.previousFog = fog.enabled;
    this.oldFog = { color: new Color(fog.fogColor), start: fog.fogStart, end: fog.fogEnd, type: fog.type };
    fog.type = FogInfo.FogType.LINEAR;
    fog.fogColor = color(this.venue.haze);
    fog.fogStart = this.venue.open ? 6 : 9;
    fog.fogEnd = this.venue.open ? 22 : 24;
    fog.enabled = true;
    const fill = this.scene.globals.ambient;
    this.oldAmbient = { sky: new Color(fill.skyLightingColor), ground: new Color(fill.groundLightingColor), lux: fill.skyIllum };
    fill.skyLightingColor = color('#B3BDCA');
    fill.groundLightingColor = color('#61594F');
    fill.skyIllum = 21000;

    const rig = this.node(this.world, 'Player camera');
    this.camera = rig.addComponent(Camera);
    this.camera.priority = uiCamera.priority - 1;
    this.camera.projection = Camera.ProjectionType.PERSPECTIVE;
    this.camera.fovAxis = Camera.FOVAxis.VERTICAL;
    this.camera.fov = BASE_FOV;
    this.camera.near = 0.035;
    this.camera.far = 30;
    this.camera.visibility = Layers.Enum.DEFAULT;
    this.camera.clearColor = color(this.venue.haze);
    this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
    this.materials = new RoomMaterials(grid, Boolean(this.venue.open));
    this.materials.model(this.world, 'Baked architecture and furniture', buildScenery(grid, theme, this.venue), this.materials.scenery);

    const ambient = this.node(this.world, 'Window key light');
    ambient.setRotationFromEuler(-38, -35, 0);
    const key = ambient.addComponent(DirectionalLight);
    key.color = color('#FFD9AF');
    key.illuminance = 35000;
    const lamp = this.node(this.world, 'Warm practical light');
    lamp.setPosition(grid.cols * M * 0.51, 2.72, grid.rows * M * 0.45);
    this.lamp = lamp.addComponent(PointLight);
    this.lamp.color = color('#FFC781');
    this.lamp.range = 6.5;
    this.lamp.luminousFlux = 590;
    this.places = options.spots.map((spot) => this.makePlace(spot));
    this.hands = buildHand(this.materials, rig, theme);

    this.order = this.materials.model(this.world, 'Pickup tray', pickupTray());
    this.hot = this.materials.model(this.order, 'Hot drink', cupModel());
    this.cold = this.materials.model(this.order, 'Iced drink', cupModel(true));
    if (options.guideList && (theme === 'cafe' || theme === 'airport')) {
      this.delivered = [
        this.materials.model(this.world, 'Delivered hot drink', cupModel()),
        this.materials.model(this.world, 'Delivered iced drink', cupModel(true)),
      ];
      this.delivered.forEach((item) => { item.active = false; });
    }
    if (theme === 'shop' || theme === 'market') {
      this.goods = this.materials.model(this.order, 'Paid shopping order', shopOrder(theme === 'market'));
    }
    for (const item of [this.hot, this.cold, this.goods]) item?.setPosition(0, 0.011, 0);
    this.steam = this.particles(this.order, 'Steam', '#E4DFC0', 0.05, 3);
    this.order.active = false;
    this.dust = this.particles(this.world, 'Air mote', '#F1D2A0', 0.014, 9);
    this.sparks = this.particles(this.world, 'Contact particle', '#FCE0A0', 0.033, 6);
    const step = new SolidMesh();
    step.cylinder([0, 0.016, 0], [0.22, 0.026, 0.22], '#3C6250');
    step.cylinder([0, 0.036, 0], [0.13, 0.019, 0.13], '#C7E2A6');
    const sharedStep = this.materials.shareMesh(step);
    this.routeMarks = Array.from({ length: 6 }, (_, index) => this.materials.model(this.world, `Guide step ${index + 1}`, sharedStep));
    const sign = new SolidMesh();
    sign.box([0, 0.02, 0], [0.22, 0.072, 0.078], '#244A42');
    sign.box([0, 0.025, 0.036], [0.165, 0.032, 0.023], '#D4E891');
    sign.box([0, -0.036, 0], [0.07, 0.056, 0.065], '#D4E891');
    this.waypoint = this.materials.model(this.world, 'Objective beacon', sign);

    this.aim = this.reticle(false, height);
    this.lock = this.reticle(true, height);
    this.lock.active = false;
    const status = this.targetPlate = card(this.root, 247, height * 0.5 + 31, 256, 37, '#132429D6', 15);
    this.message = text(status, 'Look around', 8, 0, 240, 37, 19, '#E8ECD7', true, true);
    this.stickControl = frame(this.root, 'Movement control', 25, height - 143, 111, 138);
    const stickBase = card(this.stickControl, 0, 0, 111, 111, '#263B3D88', 56, '#E0CCA883');
    this.stickKnob = card(stickBase, 34, 34, 43, 43, '#FFE0A6B7', 23);
    text(this.stickControl, 'Move', 0, 111, 111, 26, 17, '#F6E9C5', false, true);
    const sprint = this.sprintButton = card(this.root, 612, height - 91, 98, 57, '#253A3FBB', 17, '#C4CABB');
    sprint.name = 'Sprint';
    text(sprint, 'Run', 0, 0, 98, 57, 19, '#FFF2D2', true, true);
    sprint.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      event.propagationStopped = true;
      this.sprintTouch = true;
    });
    for (const type of [Node.EventType.TOUCH_END, Node.EventType.TOUCH_CANCEL]) sprint.on(type, (event: EventTouch) => {
      event.propagationStopped = true;
      this.sprintTouch = false;
    });

    this.assist = button(this.root, 'Guide', 195, height - 76, 360, 56, () => this.assistAction(), true);
    this.guide = this.assist.getComponentInChildren(Label)!;
    if (options.guideList) button(this.root, 'Places', 25, 15, 124, 42, () => this.toggleList());
    gestures.on(Node.EventType.TOUCH_START, this.touchStart, this);
    gestures.on(Node.EventType.TOUCH_MOVE, this.touchMove, this);
    gestures.on(Node.EventType.TOUCH_END, this.touchEnd, this);
    gestures.on(Node.EventType.TOUCH_CANCEL, this.touchCancel, this);
    input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
    input.on(Input.EventType.KEY_UP, this.keyUp, this);
    this.resize();
    this.update(0.016);
  }

  private node(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    return node;
  }

  private reticle(focused: boolean, h: number): Node {
    const node = frame(this.root, focused ? 'Focus reticle' : 'World reticle', 355, h / 2 - 20, 40, 40);
    const pen = node.addComponent(Graphics);
    pen.strokeColor = color(focused ? mint : '#FFEFCDDF');
    pen.lineWidth = focused ? 3 : 2;
    if (focused) pen.circle(0, 0, 12);
    else {
      pen.moveTo(-10, 0); pen.lineTo(-3, 0);
      pen.moveTo(3, 0); pen.lineTo(10, 0);
      pen.moveTo(0, -10); pen.lineTo(0, -3);
      pen.moveTo(0, 3); pen.lineTo(0, 10);
    }
    pen.stroke();
    return node;
  }

  private makePlace(spot: StageSpot<T>): Place<T> {
    const model = this.node(this.world, 'Interact · ' + spot.label);
    model.setPosition(spot.x * M, 0, spot.y * M);
    const icon = new SolidMesh();
    icon.cylinder([0, 0.014, 0], [0.61, 0.027, 0.61], '#445C47');
    icon.cylinder([0, 0.033, 0], [0.47, 0.016, 0.47], '#D0B277');
    icon.cylinder([0, 0.045, 0], [0.38, 0.014, 0.38], '#6B8E60');
    for (const side of [-1, 1]) icon.box([side * 0.31, 0.27, 0.11], [0.032, 0.49, 0.028], '#DDE3A8');
    const marker = this.materials.model(model, 'Focus outline', icon);
    marker.active = false;
    let actor: Place<T>['actor'], door: Node | undefined;
    if (spot.actor) {
      actor = buildActor(this.materials, model, spot.actor);
      if (spot.counterOffset) actor.node.setPosition(0, 0, -spot.counterOffset);
    } else if (spot.door) {
      const fixture = doorway(this.venue.trim, this.venue.furnishing);
      this.materials.model(model, 'Door casing', fixture.frame);
      door = this.materials.model(model, 'Door leaf', fixture.door);
      door.setPosition(fixture.hingeX, 0, 0);
    } else {
      const builtIn = this.options.grid.blocks.some(({ x, y, h, w }) => spot.x >= x && spot.x < x + w && spot.y >= y && spot.y < y + h);
      const prop = interactionFixture(spot.id, this.options.theme, builtIn, this.venue.trim, this.venue.furnishing);
      this.materials.model(model, 'Interaction display', prop);
    }
    return { spot, model, marker, actor, door };
  }

  private particles(parent: Node, name: string, shade: string, size: number, count: number): Node[] {
    const geometry = new SolidMesh();
    geometry.box([0, 0, 0], [size, size, size], shade, 36);
    const mesh = this.materials.shareMesh(geometry);
    return Array.from({ length: count }, (_, index) => {
      const node = this.materials.model(parent, `${name} ${index}`, mesh);
      node.active = false;
      return node;
    });
  }

  private resize(): void {
    const window = screen.windowSize;
    if (!window.width || !window.height) return;
    const { x, y } = this.root.worldPosition;
    const { x: scale, y: verticalScale } = this.root.worldScale;
    const key = `${window.width}/${window.height}/${x}/${y}/${scale}/${verticalScale}`;
    if (key === this.viewportKey) return;
    this.viewportKey = key;
    const a = this.options.uiCamera.worldToScreen(this.controls.convertToWorldSpaceAR(new Vec3(-this.controls.width / 2, -this.controls.height / 2, 0)));
    const b = this.options.uiCamera.worldToScreen(this.controls.convertToWorldSpaceAR(new Vec3(this.controls.width / 2, this.controls.height / 2, 0)));
    this.camera.rect = new Rect(a.x / window.width, a.y / window.height, (b.x - a.x) / window.width, (b.y - a.y) / window.height);
  }

  setGuidance(target?: T): void { this.guidance = target; }

  setOrder(at: T | undefined, phase: 'brewing' | 'ready' | 'carried' | 'collected' | 'delivered' | undefined, iced = false, receiver?: T): void {
    const point = this.places.find(({ spot }) => spot.id === at)?.spot;
    if (point) this.order.setPosition(point.x * M, ART.counter + 0.035, point.y * M - 0.075);
    this.order.active = Boolean(point);
    this.hotSteam = !iced && !this.goods && (phase === 'ready' || phase === 'brewing');
    this.hot.active = !this.goods && phase === 'ready' && !iced;
    this.cold.active = !this.goods && phase === 'ready' && iced;
    if (this.goods) this.goods.active = phase === 'ready';
    this.hands.cup.active = phase === 'carried' && !iced;
    this.hands.icedCup.active = phase === 'carried' && iced;
    this.hands.bag.active = phase === 'collected';
    const recipient = this.delivered && this.places.find(({ spot }) => spot.id === receiver)?.actor;
    this.delivered?.forEach((item, index) => {
      item.active = phase === 'delivered' && Boolean(recipient) && Number(iced) === index;
      if (item.active && recipient) {
        item.setParent(recipient.carry);
        item.setPosition(0, 0, 0);
      }
    });
  }

  setDoor(open: boolean): void {
    if (open === this.doorOpen) return;
    this.doorStart = this.open;
    this.doorAt = this.time;
    this.doorOpen = open;
  }

  perform(target: T, kind: Interaction, commit: () => boolean): boolean {
    if (!this.canWalk()) return false;
    this.travel.stop();
    this.sound.unlock();
    if (this.options.reduced) {
      if (commit() && !this.disposed) this.contact(target, kind);
      return true;
    }
    this.action = { target, kind, commit, age: 0, touched: false };
    return true;
  }

  private contact(target: T, kind: Interaction): void {
    this.flashing = target;
    this.pressAt = this.time;
    if (!this.options.reduced) touchFeedback();
    this.sound.contact(kind);
  }

  private canWalk(): boolean { return !this.action && this.options.canWalk(); }

  private updateAction(dt: number): void {
    const action = this.action;
    if (!action) return;
    action.age += dt;
    const { contact, end } = MOTIONS[action.kind];
    if (!action.touched && action.age >= contact) {
      action.touched = true;
      if (action.commit() && !this.disposed) this.contact(action.target, action.kind);
    }
    if (action.age >= end) this.action = undefined;
  }

  suspend(): void {
    this.keys.clear();
    this.touches.clear();
    this.stick = { x: 0, y: 0 };
    this.stickKnob?.setPosition(0, 0);
    this.sprintTouch = false;
    this.travel.stop();
    this.action = undefined;
    this.sound.dispose();
  }

  private keyDown(event: EventKeyboard): void {
    if (this.keys.has(event.keyCode)) return;
    this.keys.add(event.keyCode);
    this.sound.unlock();
    if (event.keyCode === KeyCode.KEY_E) this.assistAction(true);
  }

  private keyUp(event: EventKeyboard): void { this.keys.delete(event.keyCode); }

  private local(event: EventTouch): Vec3 {
    const point = event.getUILocation();
    return this.controls.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
  }

  private touchStart(event: EventTouch): void {
    const id = event.getID();
    if (id === null) return;
    this.sound.unlock();
    const point = this.local(event);
    const moving = point.x < -96 && point.y < -25 && ![...this.touches.values()].some((touch) => touch.moving);
    const aim = !moving && Math.abs(point.x) < 87 && Math.abs(point.y) < 73 ? this.focused?.id : undefined;
    this.touches.set(id, { moving, x: point.x, y: point.y, distance: 0, aim });
  }

  private touchMove(event: EventTouch): void {
    const id = event.getID();
    if (id === null || !this.canWalk()) return;
    const touch = this.touches.get(id);
    if (!touch) return;
    const point = this.local(event);
    const dx = point.x - touch.x, dy = point.y - touch.y;
    if (touch.moving) {
      const length = Math.max(48, Math.hypot(dx, dy));
      this.stick = { x: dx / length, y: dy / length };
      this.stickKnob.setPosition(this.stick.x * 31, this.stick.y * 31);
    } else {
      const motion = Math.hypot(dx, dy);
      if (!touch.distance && motion < 8) return;
      touch.distance += motion;
      touch.x = point.x;
      touch.y = point.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.1) return;
      if (this.travel.guided) this.travel.cancelGuide();
      this.travel.look(dx, -dy, this.options.sensitivity);
    }
  }

  private touchEnd(event: EventTouch): void {
    const id = event.getID();
    if (id === null) return;
    const touch = this.touches.get(id);
    this.touchCancel(event);
    if (touch && !touch.distance && touch.aim === this.focused?.id && this.focused && this.canWalk()) this.use(this.focused);
  }

  private touchCancel(event: EventTouch): void {
    const id = event.getID();
    if (id === null) return;
    if (this.touches.get(id)?.moving) {
      this.stick = { x: 0, y: 0 };
      this.stickKnob.setPosition(0, 0);
    }
    this.touches.delete(id);
  }

  private use(spot: StageSpot<T>): void {
    if (!this.canWalk() || this.options.canInteract?.(spot) === false) return;
    const kind = this.options.action?.(spot) ?? (spot.actor || spot.door ? undefined : 'inspect');
    const commit = () => this.options.interact(spot) !== false;
    if (kind) this.perform(spot.id, kind, commit);
    else {
      this.travel.stop();
      this.sound.unlock();
      commit();
    }
  }

  private assistAction(useFocus = false): void {
    if (!this.canWalk()) return;
    if (this.travel.guided) {
      this.travel.stop();
      return;
    }
    const spot = this.options.spots.find(({ id }) => id === this.guidance);
    if (this.focused && (useFocus || !spot || this.focused.id === spot.id)) { this.use(this.focused); return; }
    if (spot) this.go(spot);
  }

  private go(spot: StageSpot<T>): void {
    if (!this.canWalk() || this.options.canInteract?.(spot) === false) return;
    this.sound.unlock();
    if (this.list) this.toggleList();
    this.travel.guide(spot);
  }

  private toggleList(): void {
    if (this.list) {
      this.list.destroy();
      this.list = undefined;
      return;
    }
    this.list = card(this.root, 26, 65, 302, 18 + this.options.spots.length * 50, '#17292BEB', 17, '#769785');
    this.options.spots.forEach((spot, index) => {
      button(this.list!, spot.label, 12, 9 + index * 50, 278, 44, () => this.go(spot));
    });
  }

  update(dt: number, conversation: Conversation<T> = {}): void {
    if (this.disposed) return;
    const elapsed = Math.min(0.055, dt);
    this.time += elapsed;
    this.updateAction(elapsed);
    if (this.disposed) return;
    this.frameTime += (Math.min(dt, 0.15) - this.frameTime) * 0.026;
    if (this.time > 2.5) {
      if (this.frameTime > 0.034) this.thin = true;
      else if (this.frameTime < 0.022) this.thin = false;
    }
    const keys = this.keys;
    const input = this.canWalk() ? {
      side: this.stick.x + Number(keys.has(KeyCode.KEY_D)) - Number(keys.has(KeyCode.KEY_A)),
      forward: this.stick.y + Number(keys.has(KeyCode.KEY_W)) - Number(keys.has(KeyCode.KEY_S)),
      sprint: this.sprintTouch || keys.has(KeyCode.SHIFT_LEFT) || keys.has(KeyCode.SHIFT_RIGHT),
    } : empty;
    const turn = Number(keys.has(KeyCode.ARROW_RIGHT)) - Number(keys.has(KeyCode.ARROW_LEFT));
    if (turn && this.canWalk()) {
      if (this.travel.guided) this.travel.cancelGuide();
      this.travel.look(turn * elapsed * 520, 0, this.options.sensitivity);
    }
    const movement = this.canWalk()
      ? this.travel.step(elapsed, input, this.options.moved, (spot) => this.use(spot), this.options.reduced)
      : { moved: 0, sprint: false, drive: 0 };
    if (this.disposed) return;
    const { position, pitch, yaw } = this.travel;
    const gait = this.gait.update(movement.moved, elapsed, movement.drive, movement.sprint);
    this.sound.mix(position, this.yaw, { x: this.options.grid.cols * 0.54, y: 2.9 }, Boolean(conversation.busy));
    if (gait.planted) this.sound.footfall(
      this.venue.open && position.x > 2.3 && position.x < this.options.grid.cols - 3.3 ? 'stone' : this.venue.footing);
    const impact = Math.max(0, 1 - (this.time - this.pressAt) / 0.22);
    const reach = this.action ? reachPose(this.action.kind, this.action.age) : 0;
    const feedback = viewFeedback(this.time, gait.phase, gait.weight, movement.sprint, impact * 0.25, this.options.reduced);
    const delta = angleDelta(this.yaw, yaw);
    this.yaw += delta * (1 - Math.exp(-elapsed * 17));
    this.pitch = damp(this.pitch, pitch, elapsed, 16);
    const theta = this.yaw * Math.PI / 180;
    const weight = this.options.reduced ? 0 : reach * (this.action?.kind === 'inspect' ? 0.13 : 0.28);
    this.camera.node.setPosition(position.x * M + Math.cos(theta) * feedback.lateral + Math.sin(theta) * weight,
      feedback.eye - weight * 0.23, position.y * M + Math.sin(theta) * feedback.lateral - Math.cos(theta) * weight);
    const pitchLean = this.options.reduced ? 0 : gait.tilt * -1.65 - reach * 1.2;
    this.camera.node.setRotationFromEuler(this.pitch + pitchLean, -this.yaw, 0);
    const walkingEnabled = this.canWalk();
    this.focused = walkingEnabled && !this.travel.guided
      ? this.travel.focus(this.options.spots, { yaw: this.yaw, pitch: this.pitch }) : undefined;
    const framed = feedback.fov - (this.focused && !this.options.reduced && !movement.sprint ? 1.35 : 0);
    this.camera.fov += (framed - this.camera.fov) * Math.min(1, elapsed * 10);
    const showReticle = walkingEnabled && !conversation.voice;
    this.aim.active = showReticle && !this.focused;
    this.lock.active = showReticle && Boolean(this.focused);
    this.updateGuidance(walkingEnabled);
    this.updateModels(elapsed, conversation, impact, reach, gait.arm);
    this.resize();
  }

  private updateGuidance(walking: boolean): void {
    const { position, guidedTarget, nextWaypoint, waypoints } = this.travel;
    const goal = guidedTarget ?? this.options.spots.find((spot) => spot.id === this.guidance && this.options.canInteract?.(spot) !== false);
    const route = walking && goal ? guidedTarget ? waypoints : this.travel.pathTo(goal) : undefined;
    const turned = goal ? angleDelta(this.yaw, bearing(position, nextWaypoint ?? route?.[0] ?? goal)) : 0;
    const mark = Math.abs(turned) < 20 ? '↑' : Math.abs(turned) > 150 ? '↶' : turned < 0 ? '‹' : '›';
    const distance = route?.length ? `  ·  ${Math.max(1, Math.round(routeLength(position, route)))} m` : '';
    const tip = this.focused?.label ?? (goal ? `${mark}  ${goal.label}${distance}` : 'Look around');
    if (this.message.string !== tip) this.message.string = tip;
    const nearby = this.focused && (!goal || this.focused.id === goal.id) && this.options.canInteract?.(this.focused) !== false ? this.focused : undefined;
    const action = guidedTarget ? 'Stop guide' : nearby ? `Interact · ${nearby.label}` : goal ? `Guide · ${goal.label}` : 'Guide';
    if (this.guide.string !== action) this.guide.string = action;
    this.assist.active = Boolean((nearby || goal) && walking);
    this.targetPlate.active = walking && !this.focused;
    this.stickControl.active = walking;
    this.sprintButton.active = walking;
    this.waypoint.active = Boolean(walking && goal && this.focused?.id !== goal?.id);
    if (goal && this.waypoint.active) {
      const vertical = (goal.actor || goal.door ? 1.89 : 1.30) + (this.options.reduced ? 0 : Math.sin(this.time * 3) * 0.038);
      this.waypoint.setPosition(goal.x * M, vertical, goal.y * M - (goal.counterOffset ?? 0));
      this.waypoint.setRotationFromEuler(0, -this.yaw, 0);
    }
    this.routeMarks.forEach((dot, index) => {
      const tile = guidedTarget && walking && index < (this.thin ? 3 : 6) ? waypoints[index] : undefined;
      dot.active = Boolean(tile);
      if (tile) dot.setPosition(tile.x * M, 0, tile.y * M);
    });
  }

  private updateModels(dt: number, conversation: Conversation<T>, impact: number, reach: number, armSwing: number): void {
    const reduced = this.options.reduced;
    const animated = !reduced && !this.thin;
    const { position } = this.travel;
    this.lamp.enabled = !this.thin;
    this.lamp.luminousFlux = 590 + (animated ? Math.sin(this.time * 2.3) * 21 : 0);
    const doorProgress = reduced ? 1 : ease((this.time - this.doorAt) / 0.44);
    this.open = this.doorStart + (Number(this.doorOpen) - this.doorStart) * doorProgress;
    for (const { spot, marker, actor, door } of this.places) {
      marker.active = this.focused?.id === spot.id || spot.id === this.guidance;
      marker.setScale(this.focused?.id === spot.id ? 1.18 : 0.76, 1, this.focused?.id === spot.id ? 1.18 : 0.76);
      if (door) door.setRotationFromEuler(0, this.open * 82, 0);
      if (!actor) continue;
      const dx = position.x - spot.x, dz = position.y - spot.y + (spot.counterOffset ?? 0) / M;
      const distance = Math.hypot(dx, dz);
      const engaged = conversation.target === spot.id;
      actor.animate({
        time: this.time, dt, facing: Math.atan2(dx, dz) * 180 / Math.PI,
        gazePitch: -Math.atan2(0.14, Math.max(0.35, distance * M)) * 180 / Math.PI,
        engaged, nearby: distance < 3.1, voice: engaged ? conversation.voice : undefined,
        receiving: this.action?.target === spot.id && this.action.kind === 'handoff' ? Math.max(0, reach) : 0,
        reduced,
      });
    }
    this.updateHand(dt, reach, armSwing);
    this.dust.forEach((dot, i) => {
      dot.active = animated;
      if (animated) dot.setPosition((1.6 + i * 0.94 + Math.sin(this.time * 0.35 + i) * 0.23) * M,
        1.05 + (i % 4) * 0.41 + Math.sin(this.time * 0.7 + i * 1.8) * 0.15,
        (1.7 + i * 1.68 % (this.options.grid.rows - 2)) * M);
    });
    const steaming = animated && this.order.active && this.hotSteam;
    this.steam.forEach((dot, i) => {
      dot.active = steaming;
      if (!steaming) return;
      const lift = (this.time * 0.71 + i / 3) % 1;
      dot.setPosition(Math.sin(lift * 4.2 + i) * 0.022, 0.28 + lift * 0.22, i * 0.019);
      const size = 0.7 * (1 - lift) + 0.12;
      dot.setScale(size, size, size);
    });
    const source = this.places.find(({ spot }) => spot.id === this.flashing)?.spot;
    this.sparks.forEach((dot, i) => {
      dot.active = Boolean(animated && source && impact > 0);
      if (dot.active && source) {
        const spread = (1 - impact) * 0.36, phase = i * Math.PI / 3;
        dot.setPosition(source.x * M + Math.cos(phase) * spread, 1.04 + Math.sin((1 - impact) * Math.PI) * 0.22,
          source.y * M + Math.sin(phase) * spread);
      }
    });
  }

  private updateHand(dt: number, reach: number, armSwing: number): void {
    const reduced = this.options.reduced;
    const turn = angleDelta(this.yaw, this.travel.yaw);
    this.swing = damp(this.swing, reduced ? 0 : -armSwing * 0.023 - turn * 0.00135, dt, 9);
    const arm = this.hands.arm;
    const pose = reach > 0 ? reach : 0;
    const twirl = this.action?.kind === 'door' ? -16 : 7;
    arm.setRotationFromEuler(13 - reach * 13, -11 + this.swing * 170, 10 - pose * twirl);
    const current = this.action;
    const place = current && this.places.find(({ spot }) => spot.id === current.target);
    let x = 0.163 + this.swing, y = -0.255 + (reduced ? 0 : armSwing * 0.014), z = -0.59 + (reduced ? 0 : armSwing * 0.018);
    if (pose && current && place) {
      if (current.kind === 'handoff' && place.actor) this.contactPoint.set(place.actor.grip.worldPosition);
      else if (current.kind === 'door' && place.door) Vec3.transformMat4(this.contactPoint, this.handleOffset, place.door.worldMatrix);
      else if (current.kind === 'pickup') this.contactPoint.set(this.order.worldPosition).add3f(0, 0.011, 0);
      else this.contactPoint.set(place.model.worldPosition).add3f(0, ART.counter + 0.06, 0.07);
      this.camera.node.inverseTransformPoint(this.contactPoint, this.contactPoint);
      const carry = current.kind === 'handoff' || current.kind === 'pickup';
      const offset = carry ? this.cupOffset : this.palmOffset;
      Vec3.transformQuat(this.armOffset, offset, arm.rotation);
      x += (this.contactPoint.x - this.armOffset.x - x) * pose;
      y += (this.contactPoint.y - this.armOffset.y - y) * pose;
      z += (this.contactPoint.z - this.armOffset.z - z) * pose;
    } else if (reach < 0) {
      x -= reach * 0.14;
      y += reach * 0.13;
      z -= reach * 0.16;
    }
    arm.setPosition(x, y, z);
    const stow = current && current.kind !== 'inspect' ? pose : 0;
    const notebook = this.hands.clipboard;
    notebook.active = stow < 0.95 && !(this.hands.cup.active || this.hands.icedCup.active || this.hands.bag.active);
    const size = 1 - stow * 0.93;
    notebook.setScale(size, size, size);
    this.hands.reachSleeve();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
    input.off(Input.EventType.KEY_UP, this.keyUp, this);
    this.suspend();
    this.options.uiCamera.clearFlags = this.previousClear;
    const fog = this.scene.globals.fog;
    fog.enabled = this.previousFog;
    fog.fogColor = this.oldFog.color;
    fog.fogStart = this.oldFog.start;
    fog.fogEnd = this.oldFog.end;
    fog.type = this.oldFog.type;
    const fill = this.scene.globals.ambient;
    fill.skyLightingColor = this.oldAmbient.sky;
    fill.groundLightingColor = this.oldAmbient.ground;
    fill.skyIllum = this.oldAmbient.lux;
    this.world.removeFromParent();
    this.world.destroy();
    this.materials.dispose();
    this.root.destroy();
  }
}
