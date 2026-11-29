import { AudioClip, AudioSource, Node, resources } from 'cc';

export class Soundtrack {
  private readonly audio: AudioSource;
  private selection?: string;
  private generation = 0;

  constructor(node: Node) {
    this.audio = node.addComponent(AudioSource);
    this.audio.loop = true;
    this.audio.volume = 0.115;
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

  play(name: 'passed' | 'retry' | 'tap'): void {
    resources.load(`sound/${name}`, AudioClip, (error, clip) => {
      if (!error && this.audio.isValid) this.audio.playOneShot(clip, 0.32);
    });
  }
}
