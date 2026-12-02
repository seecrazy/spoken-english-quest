import type { MissionId, Target } from '../domain/mission/maps';
import type { NpcLine } from '../domain/model';
import { PILOT_VOICES } from '../domain/follow-up-prompts';
import { STREET_DETOUR } from '../domain/mission/navigation';

interface VoiceLine {
  line: string;
  audio: string;
}

export const RECORDED_CUES: Record<string, string> = {
  'confirm': 'Can you confirm?',
  'take': 'Here you are.',
  'thanks-avery': 'Thanks.',
  'okay-avery': 'Is that okay?',
  'okay-sam': 'Okay.',
  'bag-count': 'Do you want one bag or two?',
  'what-do-you-think': 'What do you think?',
  'okay-jordan': 'Okay.',
  'see-priya': 'I see.',
  'wait-lily': 'Your coffee will be ready in a minute.',
  'ask-lily': 'What would you like to drink?',
  'c2-intro-a': 'The decision depends on how we frame this.',
  'c2-intro-b': 'Let us pin down what is at stake.',
  'c2-intro-c': 'We have time for one precise account.',
  'c2-next-b': 'What would be a practical next step?',
  'c2-next-a': 'How would you handle the situation?',
  'c2-next-c': 'Let us move to action.',
  'repair-lily': 'Sorry, I didn’t quite follow. Could you say that another way?',
  'repair-tom': 'Sorry, I didn’t quite follow. Could you say that another way?',
  'repair-maya': 'Sorry, I didn’t quite follow. Could you say that another way?',
  'repair-morgan': 'Sorry, I didn’t quite follow. Could you say that another way?',
  'repair-avery': 'Sorry, I didn’t quite follow. Could you say that another way?',
};

function cue(name: string): VoiceLine {
  return { audio: `cue:${name}`, line: RECORDED_CUES[name] };
}

function clip(audio: string, line: string): VoiceLine { return { audio, line }; }

const repairVoices: Record<string, string> = {
  Lily: 'lily', Tom: 'tom', Maya: 'maya', Morgan: 'morgan', Avery: 'avery',
  Alex: 'tom', Sam: 'tom', Jordan: 'morgan', Priya: 'maya',
};

export function dialogueRepair(character: string): VoiceLine {
  return cue(`repair-${repairVoices[character] ?? 'tom'}`);
}

export const pilotVoice = (id: MissionId, line: string): VoiceLine | undefined =>
  PILOT_VOICES.find((entry) => entry.mission === id && entry.line === line);

/** Signs, menus, posted facts and objects remain readable as world information. */
export function missionVoice(id: MissionId, target: Target, line: string, exact: ReadonlyMap<string, string>): VoiceLine | undefined {
  if (!line || ['menu', 'shelf', 'detour', 'landmark', 'destination'].includes(target)) return;
  const recording = exact.get(line);
  if (recording) return clip(recording, line);

  if (id === 'street' && target === 'guide') {
    if (line.startsWith(STREET_DETOUR.answer) || line === STREET_DETOUR.remaining || line === STREET_DETOUR.remainingTurn) return cue('confirm');
  }

  if (id === 'cafe' || id === 'airport') {
    if (target === 'counter') {
      if (/^(?:Regular milk|You can pay by card|A latte is four dollars|What did you order)/.test(line)) return;
      if (line === 'Here is the right drink.') return cue('take');
      if (/^Order \d+\./.test(line)) return id === 'cafe' ? cue('wait-lily')
        : clip('A1_04_B_4', 'Got it. I’ll make your drink now.');
      if (/^Sure\. What size|^What size/.test(line)) return clip('A1_04_A_2', 'Sure. What size would you like?');
      if (/hot or iced|iced or hot/i.test(line)) return clip('A1_04_B_2', 'Would you like it hot or iced?');
      if (/Is that right\?|original order|on the ticket/.test(line)) return cue('confirm');
      if (line === 'What would you like to drink?') return id === 'cafe'
        ? clip('A1_04_A_1', 'Hi there! What would you like to drink?')
        : clip('A1_04_B_1', 'Good morning! What can I get you for your flight?');
      return cue('ask-lily');
    }
    if (target === 'pickup') {
      if (/prepared/.test(line)) return cue('wait-lily');
      if (/^Here/.test(line)) return cue('take');
      if (/number/.test(line)) return cue('confirm');
      return;
    }
    if (target === 'friend') {
      if (/Thanks/.test(line)) return cue('thanks-avery');
      if (/^Is that/.test(line)) return cue('okay-avery');
      // The requested order and any mismatch are printed on the task card.
      return;
    }
  }

  if (id === 'store' || id === 'market') {
    if (target === 'bag') return /^Here/.test(line) ? cue('take') : undefined;
    if (/^(You can pay|Thank you!)/.test(line)) return cue('okay-sam');
    if (/^(Four dollars a bag|One bag or two)/.test(line)) return cue('bag-count');
    if (/budget|shopping list|Which one|We have/.test(line)) return;
    return cue('confirm');
  }

  if (id === 'meeting') {
    if (line === 'Can you confirm?') return cue('confirm');
    if (line === 'How will we keep clients informed on Friday?') return;
    if (line === 'What makes the workload manageable?') return cue('what-do-you-think');
    if (/^Agreed|^We will review|^Both teams agree/.test(line)) return cue('okay-jordan');
    if (target === 'support') return cue('see-priya');
    if (/^We still need|^Thirty is above/.test(line)) return cue('what-do-you-think');
    if (target === 'board') return cue('what-do-you-think');
    return clip('B2_01_A_4', 'What would you suggest we do before we make the decision?');
  }
  return;
}

/** The long original C2 line can be used as a briefing if its recording is unavailable. */
export function dialogueVoiceFallback(node: NpcLine): VoiceLine | undefined {
  if (node.spokenFallback) return node.spokenFallback;
  if (node.recorded) {
    if (!node.recorded.startsWith('cue:')) return clip(node.recorded, node.line);
    const fallback = cue(node.recorded.slice(4));
    return fallback.line && node.line.startsWith(fallback.line) ? fallback : undefined;
  }
  const pattern = /^C2_\d{2}_([BC])_([14])$/.exec(node.audio);
  if (!pattern) return;
  const name = `c2-${pattern[2] === '1' ? 'intro' : 'next'}-${pattern[1].toLowerCase()}`;
  const fallback = cue(name);
  return node.line.startsWith(fallback.line) ? fallback : undefined;
}
