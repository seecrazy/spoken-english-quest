import { englishWords } from './coffee';
import type { Cue, Reply } from './coffee';
import type { NavigationId, Target } from './maps';
import type { Stars } from '../session';

const stages = ['ask', 'turn', 'close', 'landmark', 'destination', 'done'] as const;
export interface NavigationState {
  kind: 'navigation';
  id: NavigationId;
  stage: typeof stages[number];
  detour: boolean;
  usedHint: boolean;
}

export const NAVIGATION = {
  street: {
    goal: 'Ask for directions and reach the library.', placeWord: 'library', turn: 'left', direction: 'Turn left',
    landmark: 'Bakery', destination: 'Library', opening: 'You look a little lost. Can I help?',
    answer: 'The library is just past the bakery. Go straight, then turn left. Which way do you turn?',
    closing: 'That’s right. Do you need me to repeat anything?', bye: 'You’re welcome. Enjoy your visit.',
    question: 'Excuse me, where is the library?',
  },
  mall: {
    goal: 'Ask for directions and leave through the exit by the elevator.', placeWord: 'exit', turn: 'right', direction: 'Turn right',
    landmark: 'Elevator', destination: 'Mall Exit', opening: 'Hi! This is the information desk. What are you looking for?',
    answer: 'The exit is on your right, next to the elevator. Which side is it on?',
    closing: 'Exactly. Is there anything else I can help with?', bye: 'You’re welcome. Have a nice day.',
    question: 'Excuse me, where is the exit?',
  },
} as const;

export function startNavigation(id: NavigationId): NavigationState {
  return { kind: 'navigation', id, stage: 'ask', detour: false, usedHint: false };
}

export function validNavigation(world: NavigationState, id: NavigationId): boolean {
  return world.id === id && world.stage !== 'done' && stages.includes(world.stage) &&
    typeof world.detour === 'boolean' && typeof world.usedHint === 'boolean';
}

export function navigationSpeechOpen(state: NavigationState, target?: Target): boolean {
  return target === 'guide' && (state.stage === 'ask' || state.stage === 'turn' || state.stage === 'close');
}

export function navigationAction(state: NavigationState, target: Target, commit = false): Reply {
  const map = NAVIGATION[state.id];
  if (target === 'guide') {
    if (state.stage === 'ask') return { line: map.opening, note: 'Ask where you need to go.' };
    if (state.stage === 'turn') return { line: map.answer, note: 'Say which way to turn.' };
    if (state.stage === 'close') return { line: map.closing, note: 'Thank them or ask them to repeat.' };
    return { line: map.answer, note: 'The route is saved. Keep walking.' };
  }
  if (target === 'detour') {
    if (state.stage === 'landmark') state.detour = true;
    return { line: state.id === 'street' ? 'Flower shop' : 'Cinema entrance', note: 'This is a different landmark. Check your directions.' };
  }
  if (target === 'landmark') {
    const sign = state.id === 'street' ? 'Bakery' : 'Elevator';
    if (state.stage === 'landmark' && commit) state.stage = 'destination';
    return state.stage === 'destination'
      ? { line: sign, note: `Landmark checked. Follow the signs to ${map.destination}.` }
      : { line: sign, note: state.stage === 'landmark' ? 'Check the sign to confirm the landmark.' : 'Ask for directions first.' };
  }
  if (target === 'destination') {
    if (state.stage === 'destination' && commit) state.stage = 'done';
    return { line: state.id === 'street' ? 'Library' : 'Exit', note: state.stage === 'destination' || state.stage === 'done'
      ? `You reached ${map.destination}.` : `Follow the directions and check ${map.landmark} first.` };
  }
  return { line: '', note: '' };
}

export function navigationSpeech(state: NavigationState, speech: string): Reply {
  const words = englishWords(speech);
  const map = NAVIGATION[state.id];
  if (state.stage === 'ask') {
    if (!new RegExp(`\\b${map.placeWord}\\b`).test(words) ||
      !/\b(where|how (?:can|do) i (?:get|find)|looking for|find|which way)\b/.test(words)) {
      return { line: map.opening, note: `Try asking where ${map.destination} is.` };
    }
    state.stage = 'turn';
    return navigationAction(state, 'guide');
  }
  if (state.stage === 'turn') {
    const turn = words.split(/\b(?:actually|i mean)\b/).pop() ?? '';
    if (!new RegExp(`\\b${map.turn}\\b`).test(turn) || /\bleft\b.*\bright\b|\bright\b.*\bleft\b|\b(?:not|don't|do not)\b/.test(turn)) {
      return { line: map.answer, note: 'Listen again, then say just one direction.' };
    }
    state.stage = 'close';
    return navigationAction(state, 'guide');
  }
  if (state.stage === 'close') {
    if (/\b(?:repeat|say that again)\b|^yes\b/.test(words)) {
      return { line: map.answer, note: 'When you have the directions, thank them and follow the route.', replay: true };
    }
    if (/\b(?:thanks|thank you|got it|i see|no thank)\b/.test(words)) {
      state.stage = 'landmark';
      return { line: map.bye, note: `Route saved. Find ${map.landmark}, then go to ${map.destination}.` };
    }
  }
  return { line: map.closing, note: 'Say thank you or ask them to repeat.' };
}

export function navigationCues(state: NavigationState): Cue[] {
  const map = NAVIGATION[state.id];
  if (state.stage === 'ask') return [{ label: 'Ask for directions', speech: map.question }];
  if (state.stage === 'turn') return [{ label: 'Confirm which way you will turn', speech: `I turn ${map.turn}.` }];
  return [{ label: 'Thank them', speech: 'Thank you!' }, { label: 'Ask for a repeat', speech: 'Could you repeat that, please?' }];
}

export function navigationStars(state: NavigationState): Stars | undefined {
  return state.stage === 'done' ? state.detour ? 1 : state.usedHint ? 2 : 3 : undefined;
}
