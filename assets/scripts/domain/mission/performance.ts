import type { DialogueEmotion } from '../model';

export const limit = (value: number, min = 0, max = 1): number => Math.max(min, Math.min(max, value));
export const ease = (value: number): number => {
  const t = limit(value);
  return t * t * (3 - 2 * t);
};
export const damp = (from: number, to: number, dt: number, response: number): number =>
  to + (from - to) * Math.exp(-Math.max(0, dt) * response);

export function tileProgress(t: number, first: boolean, last: boolean): number {
  const accelerate = (age: number): number => age * age * (2 - age);
  if (first && last) return ease(t);
  return first ? accelerate(t) : last ? 1 - accelerate(1 - t) : t;
}

export class Gait {
  private steps = 0;
  private weight = 0;
  private tilt = 0;

  update(distance: number, dt: number, drive: number, sprint: boolean) {
    const index = Math.floor(this.steps);
    const speed = dt > 0 ? distance / dt : 0;
    this.steps += distance / (sprint ? 0.64 : 0.48);
    this.weight = damp(this.weight, limit(speed / 1.9), dt, 12);
    this.tilt = damp(this.tilt, limit((drive - speed) / 2.2, -0.65, 1), dt, 12);
    return {
      phase: this.steps * Math.PI,
      weight: this.weight,
      tilt: this.tilt,
      planted: Math.floor(this.steps) > index,
      arm: Math.sin(this.steps * Math.PI - 0.58) * this.weight,
    };
  }
}

export type Interaction = 'inspect' | 'pickup' | 'handoff' | 'door';
export const MOTIONS = {
  inspect: { contact: 0.23, end: 0.49 },
  pickup: { contact: 0.34, end: 0.67 },
  handoff: { contact: 0.40, end: 0.74 },
  door: { contact: 0.35, end: 0.7 },
} as const;

export function reachPose(kind: Interaction, age: number): number {
  if (age <= 0) return 0;
  const { contact, end } = MOTIONS[kind];
  const anticipation = contact * 0.3;
  const heldUntil = contact + 0.075;
  if (age < anticipation) return -0.16 * ease(age / anticipation);
  if (age < contact) return -0.16 + 1.16 * ease((age - anticipation) / (contact - anticipation));
  if (age <= heldUntil) return 1;
  return 1 - ease((age - heldUntil) / (end - heldUntil));
}

export type VoiceTiming = readonly [accent: number, beats: readonly number[], pauses: readonly number[]];
export const VOICE_FRAME_SECONDS = 0.04;
export interface SpeechFrame {
  readonly id: number;
  readonly seconds: number;
  readonly duration: number;
  readonly emotion: DialogueEmotion;
  readonly timing?: VoiceTiming;
}

function accentShape(seconds: number, peak: number, before: number, after: number): number {
  return seconds <= peak ? ease((seconds - peak + before) / before) : ease((peak + after - seconds) / after);
}

export function speechPose(frame: SpeechFrame | undefined): { mouth: number; accent: number } {
  if (!frame?.timing) return { mouth: 0, accent: 0 };
  const { seconds, timing } = frame;
  let mouth = 0;
  for (const beat of timing[1]) {
    const peak = beat * VOICE_FRAME_SECONDS;
    const delta = peak - seconds;
    if (delta > 0.09) break;
    if (delta > -0.12) mouth = Math.max(mouth, accentShape(seconds, peak, 0.09, 0.12));
  }
  return { mouth, accent: accentShape(seconds, timing[0] * VOICE_FRAME_SECONDS, 0.24, 0.34) };
}
