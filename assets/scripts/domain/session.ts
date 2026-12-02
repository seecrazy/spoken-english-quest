import { FOLLOW_UP_ENTRY, loadDialog } from './dialog';
import { judge } from './judge';
import type { DialogNode, Graph, Level, PlayerNode, Quality, Scene, Variant, VoiceSample } from './model';

export type Stars = 1 | 2 | 3;
export interface Response {
  node: string;
  quality: Quality;
  matches: string[];
  alternate?: true;
}
export interface Checkpoint {
  scene: string;
  revision: number;
  variant: string;
  node: string | null;
  path: string[];
  responses: Response[];
  retries: number;
}

export function sceneKey(level: Level, id: number): string {
  return `${level}_${id}`;
}

function nextAfter(node: PlayerNode, { quality, alternate }: Response): string {
  if (alternate && node.alternate) return node.alternate.next;
  return typeof node.onPass === 'string' ? node.onPass : node.onPass[quality];
}

export class Session {
  readonly graph: Graph;
  readonly scene: Scene;
  readonly variant: Variant;
  private state: Checkpoint;

  constructor(scene: Scene, variant: Variant, saved?: Checkpoint) {
    this.scene = scene;
    this.variant = variant;
    this.graph = loadDialog(variant);
    this.state = {
      scene: sceneKey(scene.level, scene.id), revision: scene.revision, variant: variant.id,
      node: this.graph.entry, path: [this.graph.entry], responses: [], retries: 0,
    };
    if (saved) saved = this.upgradeCheckpoint(saved);
    if (saved && this.canRestore(saved)) {
      this.state = { ...saved, path: saved.path.slice(), responses: saved.responses.map((response) => ({
        ...response, matches: response.matches.filter((match) => typeof match === 'string'),
      })) };
    }
  }

  get node(): DialogNode | undefined {
    return this.state.node === null ? undefined : this.graph.nodes[this.state.node];
  }

  get result(): { stars: Stars; responses: Response[]; retries: number; path: string[] } | undefined {
    if (this.state.node !== null || this.state.responses.length !== this.variant.rounds) return undefined;
    const { retries, responses, path } = this.state;
    const stars = retries === 0 && responses.some(({ quality }) => quality === 'good') ? 3 : retries <= 2 ? 2 : 1;
    return { stars, responses: responses.slice(), retries, path: path.slice() };
  }

  snapshot(): Checkpoint {
    return { ...this.state, path: this.state.path.slice(), responses: this.state.responses.slice() };
  }

  advanceNpc(): void {
    if (this.node?.speaker === 'npc') this.advance(this.node.next);
  }

  respond(sample: VoiceSample) {
    const node = this.node;
    if (node?.speaker !== 'player' || this.state.node === null) throw new Error('No response expected');
    const verdict = judge(this.scene.level, sample, node.expect, this.scene.synonymGroups);
    if (verdict.pass) this.advancePlayer(verdict.quality, verdict.matches);
    else this.state.retries++;
    return verdict;
  }

  advancePractice(): void {
    if (this.node?.speaker === 'player') this.advancePlayer('ok', []);
  }

  private advancePlayer(quality: Quality, matches: string[]): void {
    const node = this.node;
    if (node?.speaker !== 'player' || this.state.node === null) return;
    const response: Response = { node: this.state.node, quality, matches };
    if (node.alternate?.whenMatched.some((phrase) => matches.includes(phrase))) response.alternate = true;
    this.state.responses.push(response);
    this.advance(nextAfter(node, response));
  }

  private advance(next: string | null): void {
    this.state.node = next;
    if (next !== null) this.state.path.push(next);
  }

  private upgradeCheckpoint(saved: Checkpoint): Checkpoint {
    if (saved.revision !== 1 || this.scene.revision !== 2 || !this.variant.followUp || !Array.isArray(saved.path)) return saved;
    const last = saved.path[saved.path.length - 1];
    const node = last === undefined ? undefined : this.graph.nodes[last];
    if (node?.speaker === 'npc' && node.next === null && (saved.node === last || saved.node === null)) {
      return { ...saved, revision: this.scene.revision, node: FOLLOW_UP_ENTRY, path: [...saved.path.slice(0, -1), FOLLOW_UP_ENTRY] };
    }
    return { ...saved, revision: this.scene.revision };
  }

  private canRestore(saved: Checkpoint): boolean {
    if (saved.scene !== this.state.scene || saved.revision !== this.scene.revision ||
      saved.variant !== this.variant.id || !Array.isArray(saved.path) || !Array.isArray(saved.responses) ||
      saved.path.length === 0 || saved.path[0] !== this.graph.entry ||
      !Number.isSafeInteger(saved.retries) || saved.retries < 0) return false;
    let responseIndex = 0;
    for (let i = 0; i < saved.path.length; i++) {
      const id = saved.path[i];
      const node = this.graph.nodes[id];
      if (!node) return false;
      if (i === saved.path.length - 1) {
        if (saved.node === null) {
          return node.speaker === 'npc' && node.next === null &&
            responseIndex === saved.responses.length && responseIndex === this.variant.rounds;
        }
        return saved.node === id && responseIndex === saved.responses.length;
      }
      let expected: string | null;
      if (node.speaker === 'npc') expected = node.next;
      else {
        const response = saved.responses[responseIndex++];
        if (!response || response.node !== id || !Array.isArray(response.matches) ||
          !response.matches.every((match) => typeof match === 'string' ||
            (match && typeof match === 'object' && Object.keys(match).length === 0)) ||
          (response.quality !== 'good' && response.quality !== 'ok') ||
          (response.alternate !== undefined && (response.alternate !== true ||
            !node.alternate?.whenMatched.some((phrase) => response.matches.includes(phrase))))) return false;
        expected = nextAfter(node, response);
      }
      if (expected !== saved.path[i + 1]) return false;
    }
    return false;
  }
}
