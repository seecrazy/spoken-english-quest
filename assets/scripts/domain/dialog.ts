import { followUpTurns } from './follow-ups';
import type { Graph, Line, Variant } from './model';

export function loadDialog(variant: Variant): Graph {
  const graph = Array.isArray(variant.dialog) ? linearGraph(variant.dialog, variant.id) : variant.dialog;
  return variant.followUp ? appendFollowUps(graph, variant) : graph;
}

function linearGraph(lines: Line[], variantId: string): Graph {
  const nodes: Graph['nodes'] = {};
  lines.forEach((line, index) => {
    const next = index + 1 < lines.length ? `n${index + 1}` : null;
    if (line.speaker === 'npc') nodes[`n${index}`] = { ...line, next };
    else {
      if (next === null) throw new Error(`Missing NPC ending in ${variantId}`);
      nodes[`n${index}`] = { ...line, onPass: next };
    }
  });
  return { entry: 'n0', nodes };
}

export const FOLLOW_UP_ENTRY = 'followup-n1';

function appendFollowUps(graph: Graph, variant: Variant): Graph {
  const turns = followUpTurns(variant);
  const nodes = { ...graph.nodes };
  const endings = Object.entries(nodes).filter(([, node]) => node.speaker === 'npc' && node.next === null);
  if (endings.length !== 1) throw new Error(`Expected one dialogue ending in ${variant.id}`);
  const [ending] = endings[0];

  for (const [id, node] of Object.entries(nodes)) {
    if (node.speaker !== 'player') continue;
    if (typeof node.onPass === 'string') {
      if (node.onPass === ending) nodes[id] = { ...node, onPass: FOLLOW_UP_ENTRY };
    } else if (node.onPass.good === ending || node.onPass.ok === ending) {
      nodes[id] = { ...node, onPass: {
        good: node.onPass.good === ending ? FOLLOW_UP_ENTRY : node.onPass.good,
        ok: node.onPass.ok === ending ? FOLLOW_UP_ENTRY : node.onPass.ok,
      } };
    }
    if (node.alternate?.next === ending) {
      nodes[id] = { ...(nodes[id] as typeof node), alternate: { ...node.alternate, next: FOLLOW_UP_ENTRY } };
    }
  }

  for (const [index, [question, answer]] of turns.entries()) {
    const number = index + 1;
    const response = `followup-p${number}`;
    nodes[`followup-n${number}`] = { ...question, next: response };
    nodes[response] = { ...answer, onPass: number === turns.length ? ending : `followup-n${number + 1}` };
  }
  return { entry: graph.entry, nodes };
}

export interface History {
  cleared: Record<string, number>;
  lastVariant?: string;
}

export function pickVariant(variants: Variant[], history: History, random = Math.random): Variant {
  const fresh = variants.filter(({ id }) => !(id in history.cleared));
  const pool = fresh.length ? fresh : variants;
  const alternatives = pool.filter(({ id }) => id !== history.lastVariant);
  const candidates = alternatives.length ? alternatives : pool;
  if (!candidates.length) throw new Error('Empty variant pool');
  return candidates[Math.floor(random() * candidates.length)];
}
