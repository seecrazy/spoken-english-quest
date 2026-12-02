import type { Expectation, Level, PhraseSet, Quality, VoiceSample } from './model';

export type Verdict =
  | { pass: true; quality: Quality; matches: string[] }
  | { pass: false; message: string };

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[‘’]/g, "'").match(/[a-z]+(?:'[a-z]+)?|\$?\d+(?:\.\d+)?/g) ?? [];
}

function matchAny(words: string[], set: PhraseSet, affirmative = false): string | undefined {
  return set.any.find((phrase) => {
    const tokens = tokenize(phrase);
    return tokens.length > 0 && words.some((_, start) =>
      start + tokens.length + (set.followingWords ?? 0) <= words.length &&
      tokens.every((token, offset) => words[start + offset] === token) &&
      (!affirmative || !words.slice(0, start + tokens.length).some((word, index) =>
        word === 'no' || word === 'never' || word.endsWith("n't") ||
        (word === 'not' && words[index + 1] !== 'only') || (word === 'instead' && words[index + 1] === 'of'))));
  });
}

function affirmativeClauses(text: string): string[][] {
  const corrected = text.split(/\b(?:actually|i mean|make that|correction)\b/i).pop() ?? text;
  const clauses = corrected.match(/(?:\d+\.\d+|[^.!?,;\n])+/g) ?? [];
  return clauses.flatMap((clause) => clause.split(/\b(?:but|instead(?!\s+of))\b/i)).map(tokenize);
}

const SPOKEN_DIGITS = new Set(['zero', 'oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);

function hasDigitRun(words: string[], length: number): boolean {
  let digits = 0;
  for (const word of [...words, '']) {
    if (/^\d+$/.test(word)) digits += word.length;
    else if (SPOKEN_DIGITS.has(word)) digits++;
    else {
      if (digits === length) return true;
      digits = 0;
    }
  }
  return false;
}

export function judge(
  level: Level,
  sample: VoiceSample,
  expect: Expectation,
  groups: Record<string, PhraseSet>,
): Verdict {
  const words = tokenize(sample.text);
  if (!words.length) return { pass: false, message: 'No English was recognized. Move closer to the microphone and try again.' };
  const minimum = level === 'A1' || level === 'A2' ? Math.min(expect.minSeconds, 0.2) : expect.minSeconds;
  if (!Number.isFinite(sample.duration) || sample.duration < minimum) {
    return { pass: false, message: `Give a fuller reply of at least ${minimum} seconds.` };
  }
  const required = [
    ...(expect.groups ?? []).map((name) => {
      if (!Object.prototype.hasOwnProperty.call(groups, name)) throw new Error(`Unknown phrase group: ${name}`);
      return groups[name];
    }),
    ...(expect.phrases ?? []),
    ...(expect.structures ?? []),
    ...(expect.connectors ?? []),
    ...(expect.complexForms ?? []),
  ];
  const clauses = required.some((set) => set.affirmative) ? affirmativeClauses(sample.text) : [];
  const matches: string[] = [];
  for (const set of required) {
    const hit = set.affirmative ? clauses.map((clause) => matchAny(clause, set, true)).find(Boolean) : matchAny(words, set);
    if (!hit) return { pass: false, message: `${set.label}. Try “${set.any[0]}”.` };
    matches.push(hit);
  }
  if (expect.digits) {
    if (!hasDigitRun(words, expect.digits.length)) {
      return { pass: false, message: expect.digits.label };
    }
    matches.push(`Said ${expect.digits.length} digits`);
  }
  const wordCount = expect.digits ? Math.max(words.length, expect.digits.length) : words.length;
  const maxSilence = expect.maxSilence ?? (level === 'C1' ? 0.35 : undefined);
  if (maxSilence !== undefined && sample.silenceRatio !== undefined && sample.silenceRatio > maxSilence) {
    return { pass: false, message: 'Try saying the whole reply with fewer pauses.' };
  }
  const fluency = sample.silenceRatio === undefined
    ? wordCount / sample.duration >= (level === 'A1' || level === 'A2' ? 1 : 1.2)
    : sample.silenceRatio <= 0.3;
  const expressive = (level !== 'C1' && level !== 'C2') || !expect.connectors?.length
    ? true
    : new Set((expect.connectors ?? []).flatMap((set) =>
      set.any.filter((phrase) => matchAny(words, { ...set, any: [phrase] })))).size >= 2;
  const quality = sample.duration >= Math.max(1.4, expect.minSeconds) && fluency && expressive ? 'good' : 'ok';
  return { pass: true, quality, matches: Array.from(new Set(matches)) };
}
