import { AudioClip, AudioSource, Node, resources } from 'cc';
import { damp } from '../domain/mission/performance';

export class Soundtrack {
  private readonly audio: AudioSource;
  private selection?: string;
  private generation = 0;
  private volume = 0.115;

  constructor(node: Node) {
    this.audio = node.addComponent(AudioSource);
    this.audio.loop = true;
    this.audio.volume = this.volume;
  }

  duck(dt: number, voice: boolean): void {
    this.volume = damp(this.volume, voice ? 0.012 : 0.115, dt, voice ? 20 : 5);
    if (Math.abs(this.audio.volume - this.volume) > 0.001) this.audio.volume = this.volume;
  }

  music(name?: string): void {
    if (name === this.selection) return;
    this.selection = name;
    const generation = ++this.generation;
    this.audio.stop();
    if (!name) return;
    resources.load(`sound/${name}`, AudioClip, (error, clip) => {
      if (error || generation !== this.generation || !this.audio.isValid) return;
      this.audio.clip = clip;
      this.audio.play();
    });
  }

  play(name: 'passed' | 'retry' | 'tap' | 'ferry' | 'lift' | 'bridge' | 'seal' | 'light'): void {
    resources.load(`sound/${name}`, AudioClip, (error, clip) => {
      if (!error && this.audio.isValid) this.audio.playOneShot(clip, 0.32);
    });
  }
}
