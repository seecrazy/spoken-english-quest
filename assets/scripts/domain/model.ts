export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = typeof LEVELS[number];
export const STAGES_PER_LEVEL: Record<Level, number> = { A1: 20, A2: 20, B1: 40, B2: 80, C1: 80, C2: 160 };
export const STAGE_COUNT = LEVELS.reduce((count, level) => count + STAGES_PER_LEVEL[level], 0);
export const VARIANT_COUNT = LEVELS.reduce((count, level) => count + STAGES_PER_LEVEL[level] * (level.startsWith('A') ? 2 : 3), 0);

export function validStage(level: Level, id: number): boolean {
  return LEVELS.includes(level) && Number.isInteger(id) && id >= 1 && id <= STAGES_PER_LEVEL[level];
}
export type Quality = 'good' | 'ok';
export type DialogueEmotion = 'calm' | 'curious' | 'friendly' | 'serious' | 'sad' | 'surprised';
export const ROUND_LIMIT: Record<Level, number> = { A1: 5, A2: 8, B1: 12, B2: 15, C1: 18, C2: 20 };

export interface PhraseSet {
  label: string;
  any: string[];
  followingWords?: number;
  affirmative?: true;
}
export interface Expectation {
  minSeconds: number;
  phrases?: PhraseSet[];
  groups?: string[];
  structures?: PhraseSet[];
  connectors?: PhraseSet[];
  complexForms?: PhraseSet[];
  maxSilence?: number;
  digits?: { length: number; label: string };
}
export interface NpcLine {
  speaker: 'npc';
  line: string;
  audio: string;
  recorded?: string;
  spokenFallback?: { audio: string; line: string };
  briefing?: string;
  interruptible?: boolean;
  expression?: DialogueEmotion;
}
export interface PlayerLine {
  speaker: 'player';
  expect: Expectation;
  hint: string;
  example?: string;
}
export type Line = NpcLine | PlayerLine;
export type NpcNode = NpcLine & { next: string | null };
export type PlayerNode = PlayerLine & {
  onPass: string | Record<Quality, string>;
  alternate?: { whenMatched: string[]; example: string; next: string };
};
export type DialogNode = NpcNode | PlayerNode;
export interface Graph {
  entry: string;
  nodes: Record<string, DialogNode>;
}
export interface Variant {
  id: string;
  location: string;
  character: string;
  theme: string;
  difficulty: 'easy' | 'normal' | 'hard';
  rounds: number;
  dialog: Line[] | Graph;
  followUp?: true | { topic: string; action: string };
}
export interface Scene {
  revision: number;
  level: Level;
  id: number;
  title: string;
  objective: string;
  synonymGroups: Record<string, PhraseSet>;
  variants: Variant[];
}
export interface CatalogEntry {
  title: string;
  objective: string;
  locations: string[];
  themes: string[];
  playable: boolean;
}
export type Catalog = Record<Level, CatalogEntry[]>;
export interface VoiceSample {
  text: string;
  duration: number;
  silenceRatio?: number;
}
