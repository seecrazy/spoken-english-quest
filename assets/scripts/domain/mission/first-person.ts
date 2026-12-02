import { distance, route, sameTile, walkable } from './maps';
import type { Tile, WalkingGrid } from './maps';
import { damp, ease } from './performance';

export const BASE_FOV = 70;
export const EYE_HEIGHT = 1.58;
export const TILE_METRES = 1.34;
const CLEARANCE = 0.19;
const RAD = Math.PI / 180;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const tileAt = ({ x, y }: Tile): Tile => ({ x: Math.round(x), y: Math.round(y) });
export const angleDelta = (from: number, to: number): number => (((to - from + 180) % 360 + 360) % 360) - 180;
export const bearing = (from: Tile, to: Tile): number => Math.atan2(to.x - from.x, from.y - to.y) / RAD;

export const LOOK_RATES = { slow: 0.105, normal: 0.168, fast: 0.245 } as const;
export type LookSensitivity = keyof typeof LOOK_RATES;
export interface WalkInput { side: number; forward: number; sprint: boolean }
export interface WalkStep { moved: number; sprint: boolean; drive: number }
export interface ViewFeedback { eye: number; lateral: number; fov: number }
export interface Aim { yaw: number; pitch: number }

export function routeLength(from: Tile, steps: readonly Tile[]): number {
  let metres = 0;
  for (const step of steps) {
    metres += Math.hypot(step.x - from.x, step.y - from.y) * TILE_METRES;
    from = step;
  }
  return metres;
}

export function viewFeedback(time: number, stride: number, effort: number, sprint: boolean, impact: number, reduced: boolean): ViewFeedback {
  if (reduced) return { eye: EYE_HEIGHT, lateral: 0, fov: BASE_FOV };
  return {
    eye: EYE_HEIGHT + Math.sin(time * 1.57) * (1 - effort) * 0.008 - Math.cos(stride * 2) * effort * 0.024 - impact * 0.009,
    lateral: Math.sin(stride - Math.PI / 2) * effort * 0.019,
    fov: BASE_FOV + (sprint ? effort * 4 : 0) - impact * 2,
  };
}

export function spatialMix(listener: Tile, yaw: number, emitter: Tile): { gain: number; pan: number } {
  const separation = Math.hypot(emitter.x - listener.x, emitter.y - listener.y);
  return {
    gain: 1 / (1 + separation * separation * 0.42),
    pan: separation > 0.05 ? Math.sin(angleDelta(yaw, bearing(listener, emitter)) * RAD) * 0.85 : 0,
  };
}

function clearAt(grid: WalkingGrid, x: number, y: number): boolean {
  return [-CLEARANCE, CLEARANCE].every((dx) =>
    [-CLEARANCE, CLEARANCE].every((dy) => walkable(grid, tileAt({ x: x + dx, y: y + dy }))));
}

export class FirstPersonTravel<S extends Tile> {
  position: Tile;
  yaw: number;
  pitch = -2;
  private trail: Tile[] = [];
  private destination?: S;
  private anchor?: Tile;
  private velocity: Tile = { x: 0, y: 0 };
  private guideSpeed = 0;
  private preview?: { from: Tile; target: S; path: Tile[] | null };
  private readonly grid: WalkingGrid;

  constructor(grid: WalkingGrid, start: Tile, face?: Tile) {
    this.grid = grid;
    this.position = { ...start };
    this.yaw = face ? bearing(start, face) : 0;
  }

  get guided(): boolean { return this.destination !== undefined; }
  get guidedTarget(): S | undefined { return this.destination; }
  get nextWaypoint(): Tile | undefined { return this.anchor ?? this.trail[0]; }
  get waypoints(): readonly Tile[] { return this.trail; }

  look(dx: number, dy: number, rate: LookSensitivity): void {
    this.yaw = ((this.yaw + dx * LOOK_RATES[rate]) % 360 + 360) % 360;
    this.pitch = clamp(this.pitch - dy * LOOK_RATES[rate], -32, 27);
  }

  stop(): void {
    this.cancelGuide();
    this.velocity.x = this.velocity.y = 0;
  }

  cancelGuide(): void {
    this.trail = [];
    this.destination = undefined;
    this.anchor = undefined;
    this.guideSpeed = 0;
  }

  pathTo(target: S): readonly Tile[] | null {
    const at = tileAt(this.position);
    if (this.preview?.target !== target || !sameTile(this.preview.from, at)) {
      this.preview = { from: at, target, path: route(this.grid, at, target, true) };
    }
    return this.preview.path;
  }

  guide(target: S): boolean {
    const steps = this.pathTo(target);
    if (!steps) return false;
    const at = tileAt(this.position);
    this.stop();
    this.trail = [...steps];
    this.destination = target;
    this.anchor = Math.hypot(at.x - this.position.x, at.y - this.position.y) > 0.1 ? at : undefined;
    return true;
  }

  focus(spots: readonly S[], aim: Aim = this): S | undefined {
    let result: S | undefined;
    let best = 21;
    const at = tileAt(this.position);
    if (Math.abs(aim.pitch) > 27) return result;
    for (const spot of spots) {
      const difference = Math.abs(angleDelta(aim.yaw, bearing(this.position, spot)));
      if (distance(at, spot) === 1 && difference < best && Math.hypot(spot.x - this.position.x, spot.y - this.position.y) <= 1.62) {
        result = spot;
        best = difference;
      }
    }
    return result;
  }

  step(dt: number, input: WalkInput, moved: (tile: Tile) => void, arrived: (target: S) => void, reduced = false): WalkStep {
    const elapsed = clamp(dt, 0, 0.055);
    const size = Math.hypot(input.side, input.forward);
    const from = this.position;
    let drive = 0;
    const sprint = size > 0.12 && input.sprint;
    if (size > 0.12) {
      if (this.destination) this.cancelGuide();
      drive = Math.min(size, 1) * (sprint ? 3.45 : 2.14);
      const scale = drive / size;
      const angle = this.yaw * RAD, sine = Math.sin(angle), cosine = Math.cos(angle);
      this.walk(elapsed, (sine * input.forward + cosine * input.side) * scale, (-cosine * input.forward + sine * input.side) * scale, moved);
    } else if (this.destination) {
      const next = this.nextWaypoint;
      if (next) {
        const dx = next.x - from.x, dy = next.y - from.y;
        const span = Math.hypot(dx, dy);
        const following = this.anchor ? this.trail[0] : this.trail[1];
        const heading = span > 0 ? bearing(from, next) : this.yaw;
        const bend = following ? angleDelta(heading, bearing(next, following)) : 0;
        const approach = ease(1 - span / 0.66);
        const glance = reduced || this.anchor ? 0 : clamp(bend, -32, 32) * approach;
        this.turnToward(heading + glance, elapsed, reduced);
        // Looking into the turn leaves the footpath and its collision checks on the current segment.
        const alignment = ease((82 - Math.abs(angleDelta(this.yaw, heading))) / 47);
        const speed = !following ? Math.min(2.85, 0.27 + Math.sqrt(12 * span))
          : 2.85 - Math.min(1, Math.abs(bend) / 90) * approach * 1.42;
        drive = speed * alignment;
        this.guideSpeed = damp(this.guideSpeed, drive, elapsed, 13);
        const stride = elapsed * Math.min(this.guideSpeed, 2.85 * alignment);
        if (span <= stride) {
          this.translate(dx, dy, moved);
          if (this.anchor) this.anchor = undefined;
          else this.trail.shift();
        } else {
          this.translate(dx / span * stride, dy / span * stride, moved);
        }
      } else {
        if (this.turnToward(bearing(this.position, this.destination), elapsed, reduced) <= 5) {
          const target = this.destination;
          this.stop();
          arrived(target);
        }
      }
    } else this.walk(elapsed, 0, 0, moved);
    return { moved: Math.hypot(this.position.x - from.x, this.position.y - from.y), sprint, drive };
  }

  private walk(dt: number, x: number, y: number, moved: (tile: Tile) => void): void {
    const moving = x !== 0 || y !== 0;
    this.velocity.x = damp(this.velocity.x, x, dt, moving ? 13 : 20);
    this.velocity.y = damp(this.velocity.y, y, dt, moving ? 13 : 20);
    if (!moving && Math.hypot(this.velocity.x, this.velocity.y) < 0.025) {
      this.velocity.x = this.velocity.y = 0;
      return;
    }
    this.translate(this.velocity.x * dt, this.velocity.y * dt, moved);
  }

  private turnToward(heading: number, dt: number, reduced: boolean): number {
    const delta = angleDelta(this.yaw, heading);
    const step = dt * (reduced ? 118 : 205);
    this.yaw = (this.yaw + clamp(delta, -step, step) + 360) % 360;
    this.pitch += (-2 - this.pitch) * Math.min(1, dt * 5);
    return Math.max(0, Math.abs(delta) - step);
  }

  private translate(dx: number, dy: number, moved: (tile: Tile) => void): void {
    for (const [x, y] of [[dx, 0], [0, dy]]) {
      if (!x && !y) continue;
      const previous = tileAt(this.position);
      const next = { x: this.position.x + x, y: this.position.y + y };
      if (!clearAt(this.grid, next.x, next.y)) continue;
      this.position = next;
      const tile = tileAt(next);
      if (!sameTile(tile, previous)) moved(tile);
    }
  }
}
