import type { Graph, Variant } from './model';

export function loadDialog(variant: Variant): Graph {
  if (!Array.isArray(variant.dialog)) return variant.dialog;
  const lines = variant.dialog;
  const nodes: Graph['nodes'] = {};
  lines.forEach((line, index) => {
    const next = index + 1 < lines.length ? `n${index + 1}` : null;
    if (line.speaker === 'npc') nodes[`n${index}`] = { ...line, next };
    else {
      if (next === null) throw new Error(`Missing NPC ending in ${variant.id}`);
      nodes[`n${index}`] = { ...line, onPass: next };
    }
  });
  return { entry: 'n0', nodes };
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
