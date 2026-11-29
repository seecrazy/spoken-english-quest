import type { Level } from './model';

export function contentBundle(level: Level, id: number): string | undefined {
  if ((level === 'A1' && id <= 10) || (level === 'B2' && id === 1)) return undefined;
  const group = id <= 10 ? 1 : id <= 20 ? 2 : 3;
  return `voice_${level.toLowerCase()}_${group}`;
}
