import { spatialMix } from '../../domain/mission/first-person';
import type { Tile } from '../../domain/mission/maps';
import type { Interaction } from '../../domain/mission/performance';
import type { Footing } from './scenery';

declare const wx: { createWebAudioContext?(): AudioContext; vibrateShort?(options: { type: 'light' }): void } | undefined;

export function touchFeedback(): void {
  try {
    if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light' });
    else if (typeof navigator !== 'undefined') navigator.vibrate?.(12);
  } catch { /* Devices without vibration still receive the on-screen feedback. */ }
}

type Sound = Footing | 'room' | 'outside' | 'touch' | 'cloth' | 'latch' | 'bell';
const STEP_RATES = [0.94, 1.04, 0.98, 1.07];

export class SpatialAudio {
  private ctx?: AudioContext;
  private ambient?: AudioBufferSourceNode;
  private amp?: GainNode;
  private stereo?: StereoPannerNode;
  private nativePan?: PannerNode;
  private ambienceType: Sound;
  private buffers = new Map<Sound, AudioBuffer>();
  private unavailable = false;
  private lastGain = -1;
  private lastPan = -2;
  private stepIndex = 0;
  private voice = false;

  constructor(private readonly enabled: boolean, outside: boolean) {
    this.ambienceType = outside ? 'outside' : 'room';
  }

  unlock(): void {
    if (!this.enabled || this.unavailable) return;
    try {
      if (!this.ctx) {
        this.ctx = typeof wx !== 'undefined' && wx.createWebAudioContext
          ? wx.createWebAudioContext() : typeof AudioContext !== 'undefined' ? new AudioContext() : undefined;
        if (!this.ctx) { this.unavailable = true; return; }
        this.amp = this.ctx.createGain();
        this.amp.gain.value = 0;
        this.ambient = this.ctx.createBufferSource();
        this.ambient.buffer = this.sound(this.ambienceType);
        this.ambient.loop = true;
        this.ambient.connect(this.amp);
        if (typeof this.ctx.createStereoPanner === 'function') {
          this.stereo = this.ctx.createStereoPanner();
          this.amp.connect(this.stereo);
          this.stereo.connect(this.ctx.destination);
        } else if (typeof this.ctx.createPanner === 'function') {
          this.nativePan = this.ctx.createPanner();
          this.nativePan.panningModel = 'equalpower';
          this.amp.connect(this.nativePan);
          this.nativePan.connect(this.ctx.destination);
        } else this.amp.connect(this.ctx.destination);
        this.ambient.start();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume()?.catch?.(() => {});
    } catch {
      this.unavailable = true;
      this.dispose();
    }
  }

  mix(position: Tile, yaw: number, source: Tile, speaking: boolean): void {
    this.voice = speaking;
    if (!this.amp || !this.ctx) return;
    const { gain, pan } = spatialMix(position, yaw, source);
    const now = this.ctx.currentTime;
    const gainValue = (0.025 + gain * 0.22) * (speaking ? 0.065 : 1);
    if (Math.abs(gainValue - this.lastGain) > 0.0025) {
      this.lastGain = gainValue;
      if (typeof this.amp.gain.setTargetAtTime === 'function') this.amp.gain.setTargetAtTime(gainValue, now, speaking ? 0.038 : 0.18);
      else this.amp.gain.value = gainValue;
    }
    if (Math.abs(pan - this.lastPan) > 0.025) {
      this.lastPan = pan;
      if (this.stereo && typeof this.stereo.pan.setTargetAtTime === 'function') this.stereo.pan.setTargetAtTime(pan, now, 0.09);
      else if (this.stereo) this.stereo.pan.value = pan;
      else this.nativePan?.setPosition?.(pan, 0, -1);
    }
  }

  footfall(material: Footing): void {
    const index = this.stepIndex++ % STEP_RATES.length;
    this.play(material, (index % 2 ? 0.22 : 0.25) * (this.voice ? 0.19 : 1), STEP_RATES[index]);
  }
  contact(kind: Interaction): void {
    const weight = this.voice ? 0.24 : 1;
    this.play(kind === 'door' ? 'latch' : 'touch', (kind === 'inspect' ? 0.12 : 0.18) * weight);
    if (kind !== 'inspect') this.play('cloth', 0.075 * weight, 1, 0.036);
  }
  bell(): void { this.play('bell', this.voice ? 0.07 : 0.17); }

  private play(key: Sound, volume: number, rate = 1, delay = 0): void {
    if (!this.ctx) return;
    const source = this.ctx.createBufferSource();
    const audio = this.ctx.createGain();
    source.buffer = this.sound(key);
    if (source.playbackRate) source.playbackRate.value = rate;
    audio.gain.value = volume;
    source.connect(audio);
    audio.connect(this.ctx.destination);
    source.onended = () => { source.disconnect(); audio.disconnect(); };
    source.start(this.ctx.currentTime + delay);
  }

  private sound(key: Sound): AudioBuffer {
    const cached = this.buffers.get(key);
    if (cached) return cached;
    const ambient = key === 'room' || key === 'outside';
    const rate = 22050;
    const length = Math.floor(rate * (ambient ? 4 : 0.27));
    const fade = ambient ? Math.floor(rate * 0.18) : 0;
    const buffer = this.ctx!.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    let seed = (key.charCodeAt(0) * 97 + 37) % 65521, filtered = 0;
    for (let i = 0; i < length + fade; i++) {
      seed = (seed * 16807) % 2147483647;
      const noise = seed / 1073741823.5 - 1, time = i / rate;
      filtered += (noise - filtered) * (key === 'grass' || key === 'outside' ? 0.12 : 0.32);
      const attack = Math.min(1, time * (key === 'cloth' ? 65 : 245));
      const decay = Math.exp(-time * (key === 'bell' ? 12 : key === 'metal' || key === 'cloth' ? 21 : 34));
      const tone = (hz: number) => Math.sin(time * Math.PI * 2 * hz);
      const sample = ambient ? (key === 'room'
        ? tone(54) * 0.075 + tone(116) * 0.04 + filtered * 0.16
        : filtered * (0.31 + tone(1.4) * 0.16))
        : (key === 'wood' ? (tone(86) * 0.4 + filtered * 0.45)
          : key === 'metal' ? (tone(242) * 0.20 + tone(567) * 0.12 + filtered * 0.3)
            : key === 'grass' ? (filtered * 0.42 + noise * 0.11)
              : key === 'touch' ? (tone(141) * 0.27 + tone(260) * 0.13 + filtered * 0.18)
                : key === 'latch' ? (tone(177) * 0.28 + tone(318) * 0.14 + filtered * 0.23)
                  : key === 'bell' ? tone(440) * 0.35 + tone(657) * 0.08
                    : key === 'cloth' ? filtered * 0.29 : tone(112) * 0.26 + filtered * 0.48) * attack * decay;
      if (i < length) data[i] = sample;
      else {
        const offset = i - length, blend = offset / fade;
        data[offset] = sample * (1 - blend) + data[offset] * blend;
      }
    }
    this.buffers.set(key, buffer);
    return buffer;
  }

  dispose(): void {
    try { this.ambient?.stop(); } catch { /* It may have been suspended by the host. */ }
    try { void this.ctx?.close()?.catch?.(() => {}); } catch { /* Older hosts own the audio context lifetime. */ }
    this.ctx = undefined;
    this.ambient = undefined;
    this.amp = undefined;
    this.stereo = undefined;
    this.nativePan = undefined;
    this.lastGain = -1;
    this.lastPan = -2;
    this.buffers.clear();
  }
}
