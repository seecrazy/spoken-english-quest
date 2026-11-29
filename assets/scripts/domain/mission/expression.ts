import type { DialogueEmotion } from '../model';
import { ease, limit, VOICE_FRAME_SECONDS } from './performance';
import type { SpeechFrame } from './performance';

export interface Expression {
  browLeft: number; browRight: number; browSlope: number; browPinch: number;
  aperture: number; gazeDown: number; corner: number; width: number; jaw: number;
  pitch: number; roll: number; lean: number; nod: number; gesture: number;
}

const calm: Expression = {
  browLeft: 0, browRight: 0, browSlope: 0, browPinch: 0,
  aperture: 1, gazeDown: 0, corner: 0, width: 1, jaw: 0.38,
  pitch: 0, roll: 0, lean: 0, nod: 0, gesture: 0.18,
};

export const EXPRESSIONS: Readonly<Record<DialogueEmotion, Readonly<Expression>>> = {
  calm,
  curious: { ...calm, browRight: 0.008, browLeft: 0.001, browSlope: -5, aperture: 1.13,
    corner: 0.5, width: 0.86, jaw: 0.32, pitch: 1.5, roll: 7, gesture: 0.45 },
  friendly: { ...calm, browRight: 0.002, browLeft: 0.002, browSlope: 4, aperture: 0.88,
    corner: 13, width: 1.09, jaw: 0.36, pitch: 0.7, roll: -1.4, nod: 4, gesture: 0.33 },
  serious: { ...calm, browLeft: -0.003, browRight: -0.003, browSlope: 10, browPinch: 0.004,
    aperture: 0.87, corner: -2, width: 0.93, jaw: 0.33, pitch: 1.9, lean: 3.2, gesture: 0.64 },
  sad: { ...calm, browLeft: 0.001, browRight: 0.001, browSlope: -13, browPinch: 0.001,
    aperture: 0.84, gazeDown: 0.0045, corner: -11, width: 0.89, jaw: 0.30, pitch: 8.2, roll: -2, lean: 1.1, gesture: 0.07 },
  surprised: { ...calm, browLeft: 0.0075, browRight: 0.0075, browSlope: 1, aperture: 1.18,
    corner: 1, width: 1.04, jaw: 0.62, pitch: -5.8, roll: 1.5, lean: -1.1, gesture: 0.27 },
};

const faceKeys = Object.keys(calm) as Array<keyof Expression>;
export const EXPRESSION_BLEND = 0.36;
export const EXPRESSION_HOLD = 0.8;

export function expressionFor(line: string, authored?: DialogueEmotion): DialogueEmotion {
  if (authored && Object.prototype.hasOwnProperty.call(EXPRESSIONS, authored)) return authored;
  const text = line.trim().toLowerCase().replace(/[’‘]/g, "'");
  if (/\b(sorry to hear|sorry (?:that|we|i)|disappoint(?:ed|ing)|unfortunately|what a shame|i wish i could|doesn't match|not the .* i asked for)\b/.test(text)) return 'sad';
  if (/^(?:oh[!?,]|really[!?]|wait[,!]|i didn't expect|that's a surprise)\s*/.test(text)) return 'surprised';
  if (/\b(serious|deadline|liability|evidence|concern|unsafe|risk|confidential|counterargument|trade-off|we need to|be careful|we can't)\b/.test(text)) return 'serious';
  if (/^(?:hello|hi\b|hey\b|good (?:morning|afternoon)|welcome)\b|\b(thank(?:s| you)|nice to meet|glad|well done|that's great|you're welcome|enjoy|happy to)\b/.test(text)) return 'friendly';
  if (text.includes('?') && /\b(who|why|where|when|how|which|wonder|what (?:do|does|would|makes|happened|about|size)|are you)\b/.test(text)) return 'curious';
  return 'calm';
}

function isPause(voice: SpeechFrame): boolean {
  return voice.timing?.[2].some((frame) => Math.abs(frame * VOICE_FRAME_SECONDS - voice.seconds) < 0.13) ?? false;
}

function isPhraseCue(voice: SpeechFrame): boolean {
  return voice.seconds <= 0.18 || (voice.duration > 0 && voice.duration - voice.seconds < 0.15) ||
    isPause(voice) || Boolean(voice.timing && Math.abs(voice.timing[0] * VOICE_FRAME_SECONDS - voice.seconds) < 0.13);
}

export class DialogueExpression {
  private previous: DialogueEmotion = 'calm';
  private current: DialogueEmotion = 'calm';
  private since = -Infinity;
  private lastVoice = -Infinity;
  private clip?: number;

  get emotion(): DialogueEmotion { return this.current; }

  update(time: number, voice?: SpeechFrame): Readonly<Expression> {
    if (voice) this.lastVoice = time;
    if (time - this.since >= EXPRESSION_BLEND + EXPRESSION_HOLD) {
      if (voice && this.clip !== voice.id && (this.current === voice.emotion || isPhraseCue(voice))) {
        this.clip = voice.id;
        this.change(voice.emotion, time);
      } else if (this.current !== 'calm' && ((!voice && time - this.lastVoice >= 0.25) ||
        (this.current === 'surprised' && voice && this.clip === voice.id &&
          (isPause(voice) || (voice.duration > 0 && voice.duration - voice.seconds <= 0.25))))) {
        this.change('calm', time);
      }
    }

    const mix = ease((time - this.since) / EXPRESSION_BLEND);
    const next = EXPRESSIONS[this.current];
    if (mix === 1) return next;
    const from = EXPRESSIONS[this.previous], pose = { ...next };
    for (const key of faceKeys) pose[key] = from[key] + (next[key] - from[key]) * mix;
    return pose;
  }

  private change(next: DialogueEmotion, time: number): void {
    if (next === this.current) return;
    this.previous = this.current;
    this.current = next;
    this.since = time;
  }
}

export const HEAD_LIMITS = { yaw: 25, pitch: 15, roll: 12 } as const;
export interface HeadPose { yaw: number; pitch: number; roll: number }
const headAxes = Object.keys(HEAD_LIMITS) as Array<keyof HeadPose>;

export class HeadMotion {
  private from: HeadPose = { yaw: 0, pitch: 0, roll: 0 };
  private to: HeadPose = { yaw: 0, pitch: 0, roll: 0 };
  private start = 0;
  private length = 0;

  update(time: number, target: HeadPose): HeadPose {
    if (time >= this.start + this.length) {
      const goal = { ...target };
      for (const axis of headAxes) goal[axis] = limit(goal[axis], -HEAD_LIMITS[axis], HEAD_LIMITS[axis]);
      const change = Math.max(...headAxes.map((axis) => Math.abs(goal[axis] - this.to[axis])));
      if (change < 0.47) return this.to;
      this.from = this.to;
      this.to = goal;
      this.start = time;
      this.length = 0.3 + 0.4 * limit(change / 30);
    }
    const t = ease((time - this.start) / this.length);
    return {
      yaw: this.from.yaw + (this.to.yaw - this.from.yaw) * t,
      pitch: this.from.pitch + (this.to.pitch - this.from.pitch) * t,
      roll: this.from.roll + (this.to.roll - this.from.roll) * t,
    };
  }
}

export function blinkAt(time: number, seed: number): number {
  const position = (time + seed) % 10.84;
  const age = position >= 6.93 ? position - 6.93 : position >= 3.24 ? position - 3.24 : position;
  return age < 0.066 ? ease(age / 0.066) : 1 - ease((age - 0.066) / 0.12);
}

export function glanceAt(time: number, seed: number, voice?: SpeechFrame): number {
  if (voice && !isPause(voice)) return 0;
  const age = (time + seed * 0.37) % 8.6;
  return ease((age - 6.15) / 0.42) * (1 - ease((age - 6.7) / 0.55));
}
