import { Camera, Color, DirectionalLight, FogInfo, Graphics, Input, input, KeyCode, Label, Layers, Node, PointLight, Rect, screen, sys, Texture2D, UITransform, Vec3 } from 'cc';
import type { EventKeyboard, EventTouch, Scene } from 'cc';
import { angleDelta, BASE_FOV, bearing, FirstPersonTravel, routeLength, tileAt, TILE_METRES as M, viewFeedback } from '../../domain/mission/first-person';
import type { LookSensitivity } from '../../domain/mission/first-person';
import { damp, ease, Gait, MOTIONS, reachPose } from '../../domain/mission/performance';
import type { Interaction, SpeechFrame } from '../../domain/mission/performance';
import { distance } from '../../domain/mission/maps';
import type { Tile, WalkingGrid } from '../../domain/mission/maps';
import { objectVerb } from '../../domain/mission/world-props';
import type { ObjectId, PropReading, WorldProp } from '../../domain/mission/world-props';
import { button, card, color, frame, text } from '../draw';
import { doorway, interactionFixture, pickupTray } from './fixtures';
import { ART } from './forms';
import { boardMarker, decisionBoardMesh, propHitHeight, propIndicator, propMesh } from './props-art';
import type { meetingDecision } from '../../domain/mission/meeting';
import { RoomMaterials, SolidMesh } from './meshes';
import { buildActor, buildHand, cupModel, shopOrder } from './people';
import { buildHorizon, buildScenery, buildVenueLandmarks } from './scenery';
import { SpatialAudio, touchFeedback } from './spatial-audio';
import { loadWorldFrame } from '../scene-art';
import { mixColor, venueDesign } from '../venue-design';
import type { Venue } from '../venue-design';
import { stageButton, stageColors } from '../venue-ui';

export interface StageSpot<T extends string> extends Tile { id: T; label: string; actor?: string; counterOffset?: number; door?: boolean; prop?: WorldProp }
export interface StageOptions<T extends string> {
  uiCamera: Camera;
  grid: WalkingGrid;
  start: Tile;
  face?: Tile;
  sceneryGrid?: WalkingGrid;
  spots: StageSpot<T>[];
  theme: string;
  top: number;
  height: number;
  reduced: boolean;
  sensitivity: LookSensitivity;
  sound: boolean;
  guideList?: boolean;
  decisionBoard?: boolean;
  exploration?: {
    scope: string;
    read(prop: WorldProp): PropReading;
    take?(id: ObjectId): boolean;
  };
  canWalk(): boolean;
  canInteract?(spot: StageSpot<T>): boolean;
  action?(spot: StageSpot<T>): Interaction | undefined;
  guiding?(spot: StageSpot<T>): void;
  moved(tile: Tile): void;
  interact(spot: StageSpot<T>): void | boolean;
}

interface Place<T extends string> {
  spot: StageSpot<T>;
  model: Node;
  marker: Node;
  actor?: ReturnType<typeof buildActor>;
  door?: Node;
  object?: { anchor: Node; indicator?: Node; cups?: [Node, Node]; switched: boolean; press: number };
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
  private focusSpots: StageSpot<T>[];
  private readonly hands: ReturnType<typeof buildHand>;
  private readonly venue: Venue;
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
  private readonly controlY: number[];
  private readonly hot: Node;
  private readonly cold: Node;
  private readonly goods?: Node;
  private readonly delivered?: [Node, Node];
  private readonly steam: Node[];
  private readonly order: Node;
  private board?: { anchor: Node; marker: Node; lights: Node[]; label: Label; panel: Node };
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
  private sheet?: Node;
  private afterAction?: () => void;
  private readonly watched = new Set<ObjectId>();
  private readonly hitScreen = new Vec3();
  private seated = false;
  private seatLevel = 0;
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
    this.venue = venueDesign(theme);
    const hud = stageColors(this.venue);
    this.travel = new FirstPersonTravel(grid, options.start, options.face);
    this.yaw = this.travel.yaw;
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
    fog.fogStart = this.venue.open ? 8 : 10;
    fog.fogEnd = this.venue.open ? 52 : 43;
    fog.enabled = true;
    const fill = this.scene.globals.ambient;
    this.oldAmbient = { sky: new Color(fill.skyLightingColor), ground: new Color(fill.groundLightingColor), lux: fill.skyIllum };
    fill.skyLightingColor = color(mixColor(this.venue.haze, '#D3DCF2', 0.51));
    fill.groundLightingColor = color(mixColor(this.venue.floor, '#56516A', 0.59));
    fill.skyIllum = 24700;

    const rig = this.node(this.world, 'Player camera');
    this.camera = rig.addComponent(Camera);
    this.camera.priority = uiCamera.priority - 1;
    this.camera.projection = Camera.ProjectionType.PERSPECTIVE;
    this.camera.fovAxis = Camera.FOVAxis.VERTICAL;
    this.camera.fov = BASE_FOV;
    this.camera.near = 0.035;
    this.camera.far = 44;
    this.camera.visibility = Layers.Enum.DEFAULT;
    this.camera.clearColor = color(this.venue.haze);
    this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
    this.materials = new RoomMaterials(grid, this.venue);
    this.materials.model(this.world, 'Town horizon', buildHorizon(grid, theme, this.venue));
    const scenery = options.sceneryGrid ?? grid;
    this.materials.model(this.world, 'Baked architecture and furniture', buildScenery(scenery, theme, this.venue), this.materials.scenery);
    this.materials.model(this.world, 'Venue architecture and lighting details', buildVenueLandmarks(scenery, this.venue), this.materials.scenery);
    void loadWorldFrame('voyage/' + this.venue.coast).then(({ texture }) => {
      if (!this.disposed && texture instanceof Texture2D) this.materials.panorama(this.world, (grid.cols - 1) * M / 2, texture);
    }).catch(() => {});

    const ambient = this.node(this.world, 'Window key light');
    ambient.setRotationFromEuler(-38, -35, 0);
    const key = ambient.addComponent(DirectionalLight);
    key.color = color(this.venue.key);
    key.illuminance = 36800;
    const lamp = this.node(this.world, 'Warm practical light');
    lamp.setPosition(grid.cols * M * 0.51, 2.72, grid.rows * M * 0.45);
    this.lamp = lamp.addComponent(PointLight);
    this.lamp.color = color(this.venue.lamp);
    this.lamp.range = 6.5;
    this.lamp.luminousFlux = 590;
    this.places = options.spots.map((spot) => this.makePlace(spot));
    this.focusSpots = options.spots;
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
    step.bevel([0, 0.019, 0], [0.23, 0.023, 0.37], '#3D625B', 0.011);
    step.bevel([0, 0.033, 0], [0.12, 0.011, 0.27], this.venue.accent, 0.005);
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
    const status = this.targetPlate = card(this.root, 242, height * 0.5 + 31, 266, 39, hud.glass, 18, hud.edge);
    this.message = text(status, 'Look around', 8, 0, 250, 39, 19, hud.paper, true, true);
    this.stickControl = frame(this.root, 'Movement control', 25, height - 143, 111, 138);
    const stickBase = card(this.stickControl, 0, 0, 111, 111, hud.glass, 56, hud.edge);
    this.stickKnob = card(stickBase, 34, 34, 43, 43, hud.accent, 23);
    text(this.stickControl, 'Move', 0, 111, 111, 26, 17, hud.paper, false, true);
    const sprint = this.sprintButton = card(this.root, 612, height - 91, 98, 57, hud.glass, 25, hud.edge);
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

    this.assist = card(this.root, 215, height - 107, 320, 83, hud.glass, 40, hud.edge);
    this.assist.name = 'Guide';
    this.assist.on(Node.EventType.TOUCH_END, () => this.assistAction());
    this.controlY = [this.stickControl, this.sprintButton, this.assist].map(({ position }) => position.y);
    this.guide = text(this.assist, 'Guide', 12, 4, 296, 75, 25, hud.paper, true, true);
    if (options.guideList) stageButton(this.root, 'Places', 25, 15, 124, 67, hud, () => this.toggleList());
    if (options.exploration) {
      try {
        const values: unknown = JSON.parse(sys.localStorage.getItem(this.notesKey()) ?? '[]');
        if (Array.isArray(values)) for (const spot of options.spots) if (spot.prop && values.includes(spot.prop.id)) this.watched.add(spot.prop.id);
      } catch { /* Explore with in-memory notes if storage is unavailable. */ }
      stageButton(this.root, 'Notebook', 164, 15, 152, 67, hud, () => this.openNotes());
    }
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
    if (spot.prop) {
      const prop = spot.prop;
      model.setPosition(spot.x * M + (prop.offsetX ?? 0), prop.height, spot.y * M + (prop.offsetZ ?? 0));
      model.setRotationFromEuler(0, prop.yaw ?? 0, 0);
      const anchor = this.node(model, 'Object contact');
      anchor.setPosition(0, propHitHeight[prop.fixture], 0.055);
      const mark = new SolidMesh();
      mark.box([0, 0.013, 0.028], [0.076, 0.017, 0.036], '#E1D8A1');
      const marker = this.materials.model(anchor, 'Object focus', mark);
      marker.setPosition(0, 0.16, 0);
      marker.active = false;
      const object: NonNullable<Place<T>['object']> = { anchor, switched: false, press: -5 };
      let door: Node | undefined;
      if (prop.fixture === 'door') {
        const fixture = doorway(this.venue.trim, this.venue.furnishing);
        this.materials.model(model, 'Frame', fixture.frame);
        door = this.materials.model(model, 'Movable door', fixture.door);
        door.setPosition(fixture.hingeX, 0, 0);
      } else if (prop.fixture === 'cup') {
        object.cups = [this.materials.model(model, 'Spare hot cup', cupModel()), this.materials.model(model, 'Spare iced cup', cupModel(true))];
        object.cups[1].active = false;
      } else {
        this.materials.model(model, 'Fixture · ' + prop.fixture, propMesh(prop.fixture, this.venue.trim, prop.stand ? prop.height : 0));
        if (prop.fixture === 'lamp' || prop.fixture === 'bell') {
          object.indicator = this.materials.model(model, 'Contact indicator', propIndicator(prop.fixture));
          object.indicator.active = prop.fixture === 'bell';
        }
      }
      return { spot, model, marker, door, object };
    }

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
    } else if (this.options.decisionBoard && spot.id === 'board') {
      this.makeDecisionBoard(model);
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

  approach(target: T): void {
    const place = this.places.find(({ spot, model }) => (spot.id === target || spot.prop?.id === target) && model.active);
    if (place) this.go(place.spot);
  }

  setControlInset(inset: number): void {
    [this.stickControl, this.sprintButton, this.assist].forEach((node, index) => {
      node.setPosition(node.position.x, this.controlY[index] + inset, node.position.z);
    });
  }

  private makeDecisionBoard(model: Node): void {
    this.materials.model(model, 'Meeting whiteboard', decisionBoardMesh());
    const marker = this.materials.model(model, 'Current proposal marker', boardMarker('#D9A958', 0.27));
    const lamp = this.materials.shareMesh(boardMarker('#76AE75', 0.20));
    const lights = ['Staffing agreed', 'Client update agreed', 'Review scheduled', 'Approved'].map((name, index) => {
      const node = this.materials.model(model, name, lamp);
      node.setPosition(-0.62 + index * 0.413, 1.16, 0.15);
      node.active = false;
      return node;
    });
    const anchor = this.node(model, 'Whiteboard annotation');
    anchor.setPosition(0, 1.55, 0.13);
    const panel = card(this.root, 195, 0, 360, 103, '#1D3735EC', 12, '#8CA68C');
    panel.name = 'World decision board';
    const label = text(panel, '', 12, 6, 336, 91, 20, '#F8ECD9', true, true);
    panel.active = false;
    this.board = { anchor, marker, lights, label, panel };
  }

  setDecisionBoard(state: ReturnType<typeof meetingDecision>): void {
    const board = this.board;
    if (!board) return;
    const slot = state.plan === 'full-friday' ? -0.53 : state.plan === 'pilot-friday' ? 0 : 0.53;
    board.marker.setPosition(slot, 1.89, 0.15);
    [state.supports, state.announces, Boolean(state.review), state.signed]
      .forEach((active, index) => { board.lights[index].active = active; });
    board.label.string = `${state.title}${state.signed ? ' · Approved' : ''}\n${state.demand} tickets / ${state.capacity} capacity\n` +
      `${state.supports ? 'Staffing ✓' : 'Staffing pending'} · ${state.announces ? 'Update ✓' : 'Update pending'}` +
      (state.review ? `\nReview ${state.review}` : '');
  }

  private projectBoard(): void {
    const board = this.board;
    if (!board) return;
    const point = this.camera.worldToScreen(board.anchor.worldPosition, this.hitScreen);
    const viewport = this.camera.rect;
    const x = (point.x / screen.windowSize.width - viewport.x) / viewport.width;
    const y = (point.y / screen.windowSize.height - viewport.y) / viewport.height;
    const separation = Vec3.distance(this.camera.node.worldPosition, board.anchor.worldPosition);
    board.panel.active = point.z > 0 && point.z < 1 && x > 0.25 && x < 0.75 && y > 0.22 && y < 0.88 && separation < 6;
    if (board.panel.active) board.panel.setPosition((x - 0.5) * this.controls.width, (y - 0.5) * this.controls.height);
  }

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

  perform(target: T, kind: Interaction, commit: () => boolean, queueAfterContact = false): boolean {
    if (queueAfterContact && this.action?.touched && this.action.target === target) {
      this.afterAction = () => this.perform(target, kind, commit);
      return true;
    }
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

  private canWalk(): boolean { return !this.action && !this.sheet && this.options.canWalk(); }

  private updateAction(dt: number): void {
    const action = this.action;
    if (!action) return;
    action.age += dt;
    const { contact, end } = MOTIONS[action.kind];
    if (!action.touched && action.age >= contact) {
      action.touched = true;
      if (action.commit() && !this.disposed) this.contact(action.target, action.kind);
    }
    if (action.age >= end) {
      this.action = undefined;
      const next = this.afterAction;
      this.afterAction = undefined;
      next?.();
    }
  }

  suspend(): void {
    this.keys.clear();
    this.touches.clear();
    this.stick = { x: 0, y: 0 };
    this.stickKnob?.setPosition(0, 0);
    this.sprintTouch = false;
    this.travel.stop();
    this.action = undefined;
    this.afterAction = undefined;
    this.closeSheet();
    if (this.list) this.toggleList();
    this.sound.dispose();
  }

  private keyDown(event: EventKeyboard): void {
    if (this.keys.has(event.keyCode)) return;
    this.keys.add(event.keyCode);
    this.sound.unlock();
    if (event.keyCode === KeyCode.ESCAPE && this.sheet) this.closeSheet();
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
    const pixel = event.getLocation();
    const picked = this.objectAt(pixel.x, pixel.y);
    const aim = picked?.id ?? (!moving && Math.abs(point.x) < 87 && Math.abs(point.y) < 73 ? this.focused?.id : undefined);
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
      touch.distance = Math.max(touch.distance, Math.hypot(dx, dy) >= 8 ? Math.hypot(dx, dy) : 0);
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
    if (!touch || touch.distance || !touch.aim || !this.canWalk()) return;
    const pixel = event.getLocation();
    const picked = this.objectAt(pixel.x, pixel.y);
    if (picked?.id === touch.aim) this.use(picked);
    else if (this.focused?.id === touch.aim) this.use(this.focused);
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

  private objectAt(screenX: number, screenY: number): StageSpot<T> | undefined {
    if (!this.canWalk() || this.travel.guided) return;
    const cell = tileAt(this.travel.position);
    const range = screen.windowSize.width * 0.086;
    let closest = range, selected: StageSpot<T> | undefined;
    for (const { spot, object, model } of this.places) {
      if (!object || !model.active || distance(cell, spot) > 1 ||
        Math.hypot(this.travel.position.x - spot.x, this.travel.position.y - spot.y) > 1.67 ||
        Math.abs(angleDelta(this.yaw, bearing(this.travel.position, spot))) > 70) continue;
      const point = this.camera.worldToScreen(object.anchor.worldPosition, this.hitScreen);
      if (point.z <= 0 || point.z > 1) continue;
      const offset = Math.hypot(point.x - screenX, point.y - screenY);
      if (offset < closest) { closest = offset; selected = spot; }
    }
    return selected;
  }

  private notesKey(): string { return `eqg_scene_notes_v1:${this.options.exploration?.scope}`; }

  private closeSheet(): void {
    this.sheet?.removeFromParent();
    this.sheet?.destroy();
    this.sheet = undefined;
    this.seated = false;
  }

  private openSheet(title: string, height: number): Node {
    if (this.list) this.toggleList();
    this.closeSheet();
    this.travel.stop();
    this.sheet = card(this.root, 48, 80, 654, height, '#F8EEDD', 22, '#AD9275');
    this.sheet.name = 'Object reading';
    text(this.sheet, title, 24, 14, 438, 61, 32, '#203B42', true);
    button(this.sheet, 'Close', 491, 18, 137, 50, () => this.closeSheet());
    return this.sheet;
  }

  private showReading(prop: WorldProp, discover: boolean): void {
    const exploration = this.options.exploration;
    if (!exploration) return;
    const reading = exploration.read(prop);
    if (discover && !this.watched.has(prop.id)) {
      this.watched.add(prop.id);
      try { sys.localStorage.setItem(this.notesKey(), JSON.stringify(Array.from(this.watched))); } catch { /* Keep in-memory notes. */ }
    }
    const panel = this.openSheet(reading.title, reading.action && discover ? 349 : 288);
    this.seated = discover && prop.fixture === 'seat' && !this.options.reduced;
    const { lines, phrase } = reading;
    text(panel, lines.join('\n'), 25, 83, 606, 106, 28, '#29454B', true);
    if (phrase) {
      const strip = card(panel, 24, 198, 606, 73, '#E7DFCA', 13);
      text(strip, 'In English', 13, 2, 581, 26, 17, '#506458', true);
      text(strip, phrase, 13, 24, 581, 43, 25, '#24473E', true);
    }
    if (reading.action && discover) button(panel, reading.action, 24, 282, 606, 49, () => {
      const place = this.places.find(({ spot }) => spot.prop?.id === prop.id);
      if (!place || this.action && !this.action.touched) return;
      this.closeSheet();
      this.action = undefined;
      this.perform(place.spot.id, 'pickup', () => exploration.take?.(prop.id) === true);
    }, true);
  }

  private openNotes(page = 0): void {
    if (this.action) return;
    const props = this.places.flatMap(({ spot }) => spot.prop && this.watched.has(spot.prop.id) ? [spot.prop] : []);
    const perPage = 5, pages = Math.max(1, Math.ceil(props.length / perPage));
    const panel = this.openSheet('Notebook', props.length ? 396 : 192);
    if (!props.length) {
      text(panel, 'Check objects in the room to save useful details here.', 24, 83, 606, 81, 27, '#29454B', true);
      return;
    }
    props.slice(page * perPage, (page + 1) * perPage).forEach((prop, index) => {
      button(panel, prop.title, 24, 79 + index * 49, 606, 45, () => this.showReading(prop, false));
    });
    if (pages > 1) {
      button(panel, 'Previous notes', 24, 336, 246, 43, page > 0 ? () => this.openNotes(page - 1) : undefined);
      button(panel, 'More notes', 378, 336, 252, 43, page + 1 < pages ? () => this.openNotes(page + 1) : undefined);
    }
  }

  setObjectState(id: ObjectId, options: { light?: boolean; iced?: boolean; shown?: boolean }): void {
    const place = this.places.find(({ spot }) => spot.prop?.id === id);
    if (!place?.object) return;
    if (options.shown !== undefined && place.model.active !== options.shown) {
      place.model.active = options.shown;
      this.focusSpots = this.places.filter(({ model }) => model.active).map(({ spot }) => spot);
    }
    if (options.light !== undefined && place.object.indicator) place.object.indicator.active = options.light;
    if (options.iced !== undefined && place.object.cups) {
      place.object.cups[0].active = !options.iced;
      place.object.cups[1].active = options.iced;
    }
  }

  private use(spot: StageSpot<T>): void {
    if (!this.canWalk() || this.options.canInteract?.(spot) === false) return;
    if (spot.prop) {
      const prop = spot.prop;
      const object = this.places.find((candidate) => candidate.spot === spot)?.object;
      this.perform(spot.id, prop.fixture === 'door' ? 'door' : 'inspect', () => {
        if (object) {
          if (prop.fixture === 'door') object.switched = !object.switched;
          if (prop.fixture === 'bell') { object.press = this.time; this.sound.bell(); }
          if (prop.fixture === 'lamp' && prop.id !== 'object:queue' && object.indicator)
            object.indicator.active = !object.indicator.active;
        }
        this.showReading(prop, true);
        return true;
      });
      return;
    }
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
    const spot = this.options.spots.find(({ id }) => id === this.guidance);
    if (!useFocus && this.action?.touched && spot && spot.id !== this.action.target) {
      this.go(spot);
      return;
    }
    if (!this.canWalk()) return;
    if (this.travel.guided) {
      this.travel.stop();
      return;
    }
    if (this.focused && (useFocus || !spot || this.focused.id === spot.id)) { this.use(this.focused); return; }
    if (spot) this.go(spot);
  }

  private go(spot: StageSpot<T>): void {
    if (this.sheet || !this.options.canWalk() || this.options.canInteract?.(spot) === false) return;
    if (this.list) this.toggleList();
    if (this.action) { this.afterAction = () => this.go(spot); return; }
    this.sound.unlock();
    if (this.travel.guide(spot)) this.options.guiding?.(spot);
  }

  private toggleList(): void {
    if (this.list) {
      this.list.removeFromParent();
      this.list.destroy();
      this.list = undefined;
    } else if (!this.sheet) this.showPlaces(0);
  }

  private showPlaces(page: number): void {
    this.list?.removeFromParent();
    this.list?.destroy();
    const available = this.places.filter(({ model }) => model.active);
    const perPage = 5, pages = Math.ceil(available.length / perPage);
    const visible = available.slice(page * perPage, (page + 1) * perPage);
    this.list = card(this.root, 26, 66, 345, 63 + visible.length * 49, '#17292BEB', 17, '#769785');
    for (const [index, { spot }] of visible.entries()) {
      button(this.list, spot.label, 10, 8 + index * 49, 325, 44, () => this.go(spot));
    }
    const bottom = 12 + visible.length * 49;
    button(this.list, page > 0 ? 'Back' : 'Close', 10, bottom, 115, 41, () => page > 0 ? this.showPlaces(page - 1) : this.toggleList());
    if (page + 1 < pages) button(this.list, 'More places', 145, bottom, 190, 41, () => this.showPlaces(page + 1));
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
    this.seatLevel = damp(this.seatLevel, Number(this.seated), elapsed, 7);
    const impact = Math.max(0, 1 - (this.time - this.pressAt) / 0.22);
    const reach = this.action ? reachPose(this.action.kind, this.action.age) : 0;
    const feedback = viewFeedback(this.time, gait.phase, gait.weight, movement.sprint, impact * 0.25, this.options.reduced);
    const delta = angleDelta(this.yaw, yaw);
    this.yaw += delta * (1 - Math.exp(-elapsed * 17));
    this.pitch = damp(this.pitch, pitch, elapsed, 16);
    const theta = this.yaw * Math.PI / 180;
    const weight = this.options.reduced ? 0 : reach * (this.action?.kind === 'inspect' ? 0.13 : 0.28);
    this.camera.node.setPosition(position.x * M + Math.cos(theta) * feedback.lateral + Math.sin(theta) * weight,
      feedback.eye - weight * 0.23 - this.seatLevel * 0.39, position.y * M + Math.sin(theta) * feedback.lateral - Math.cos(theta) * weight);
    const pitchLean = this.options.reduced ? 0 : gait.tilt * -1.65 - reach * 1.2;
    this.camera.node.setRotationFromEuler(this.pitch + pitchLean, -this.yaw, 0);
    const walkingEnabled = this.canWalk();
    this.focused = walkingEnabled && !this.travel.guided
      ? this.travel.focus(this.focusSpots, { yaw: this.yaw, pitch: this.pitch }) : undefined;
    const framed = feedback.fov - (this.focused && !this.options.reduced && !movement.sprint ? 1.35 : 0);
    this.camera.fov += (framed - this.camera.fov) * Math.min(1, elapsed * 10);
    const showReticle = walkingEnabled && !conversation.voice;
    this.aim.active = showReticle && !this.focused;
    this.lock.active = showReticle && Boolean(this.focused);
    this.updateGuidance(walkingEnabled);
    this.updateModels(elapsed, conversation, impact, reach, gait.arm);
    this.resize();
    this.projectBoard();
  }

  private updateGuidance(walking: boolean): void {
    const { position, guidedTarget, nextWaypoint, waypoints } = this.travel;
    const goal = guidedTarget ?? this.options.spots.find((spot) => spot.id === this.guidance && this.options.canInteract?.(spot) !== false);
    const route = walking && goal ? guidedTarget ? waypoints : this.travel.pathTo(goal) : undefined;
    const turned = goal ? angleDelta(this.yaw, bearing(position, nextWaypoint ?? route?.[0] ?? goal)) : 0;
    const mark = Math.abs(turned) < 20 ? '↑' : Math.abs(turned) > 150 ? '↶' : turned < 0 ? '‹' : '›';
    const distance = route?.length ? `  ·  ${Math.max(1, Math.round(routeLength(position, route)))} m` : '';
    const tip = this.focused?.prop ? `${objectVerb(this.focused.prop)}  ·  ${this.focused.label}` : this.focused?.label ?? (goal ? `${mark}  ${goal.label}${distance}` : 'Look around');
    if (this.message.string !== tip) this.message.string = tip;
    const nearby = this.focused && (!goal || this.focused.id === goal.id) && this.options.canInteract?.(this.focused) !== false ? this.focused : undefined;
    const action = guidedTarget ? 'Stop guide' : nearby ? `Interact · ${nearby.label}` : goal ? `Guide · ${goal.label}` : 'Guide';
    if (this.guide.string !== action) this.guide.string = action;
    this.assist.active = Boolean((nearby || goal) && walking);
    this.targetPlate.active = walking && (!this.focused || Boolean(this.focused.prop));
    this.stickControl.active = walking;
    this.sprintButton.active = walking;
    this.waypoint.active = Boolean(walking && goal && this.focused?.id !== goal?.id);
    if (goal && this.waypoint.active) {
      const vertical = (goal.actor || goal.door ? 1.89 : 1.30) + (this.options.reduced ? 0 : Math.sin(this.time * 3) * 0.038);
      const goalObject = goal.prop && this.places.find(({ spot }) => spot.id === goal.id)?.object;
      if (goalObject) this.waypoint.setPosition(
        goalObject.anchor.worldPosition.x, goalObject.anchor.worldPosition.y + 0.22, goalObject.anchor.worldPosition.z);
      else this.waypoint.setPosition(goal.x * M, vertical, goal.y * M - (goal.counterOffset ?? 0));
      this.waypoint.setRotationFromEuler(0, -this.yaw, 0);
    }
    this.routeMarks.forEach((inlay, index) => {
      const tile = guidedTarget && walking && index < (this.thin ? 3 : 6) ? waypoints[index] : undefined;
      inlay.active = Boolean(tile);
      if (tile) {
        const next = waypoints[index + 1];
        const from = next ? tile : waypoints[index - 1] ?? position;
        inlay.setPosition(tile.x * M, 0, tile.y * M);
        inlay.setRotationFromEuler(0, -bearing(from, next ?? tile), 0);
        const scale = 1 - index * 0.065;
        inlay.setScale(scale, 1, scale);
      }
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
    for (const { spot, marker, actor, door, object } of this.places) {
      marker.active = this.focused?.id === spot.id || spot.id === this.guidance;
      marker.setScale(this.focused?.id === spot.id ? 1.18 : 0.76, 1, this.focused?.id === spot.id ? 1.18 : 0.76);
      if (object) {
        if (door) door.setRotationFromEuler(0, damp(door.eulerAngles.y, object.switched ? 76 : 0, dt, 8), 0);
        if (spot.prop?.fixture === 'bell' && object.indicator)
          object.indicator.setPosition(0, -Math.max(0, 1 - (this.time - object.press) / 0.18) * 0.024, 0);
      } else if (door) door.setRotationFromEuler(0, this.open * 82, 0);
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
      else if (place.object) this.contactPoint.set(place.object.anchor.worldPosition);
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
