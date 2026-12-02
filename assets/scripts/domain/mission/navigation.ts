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
  works?: { seen: boolean; turned?: true; namedShop?: true };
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

export const STREET_DETOUR = {
  landmark: 'Flower Shop', direction: 'Turn right', target: 'detour',
  notice: 'The lane by the bakery is closed. Ask Maya about the way around.',
  question: 'Excuse me, how do I get to the library with this road closed?',
  answer: 'The lane by the bakery is closed. Turn right and go past the flower shop.',
  turn: 'Which way will you turn, and which shop will you pass?',
  remaining: 'Right is correct. Which shop will you pass?',
  remainingTurn: 'Yes, you pass the flower shop. Which way will you turn?',
  closing: 'That’s right. Do you need me to repeat anything?',
} as const;

export function navigationRoute(state: NavigationState) {
  return state.works ? STREET_DETOUR : { ...NAVIGATION[state.id], target: 'landmark' as const };
}

export function startNavigation(id: NavigationId): NavigationState {
  return { kind: 'navigation', id, stage: 'ask', detour: false, usedHint: false,
    ...(id === 'street' ? { works: { seen: false } } : {}) };
}

export function validNavigation(world: NavigationState, id: NavigationId): boolean {
  return world.id === id && world.stage !== 'done' && stages.includes(world.stage) &&
    typeof world.detour === 'boolean' && typeof world.usedHint === 'boolean' &&
    (world.works === undefined || (id === 'street' && typeof world.works?.seen === 'boolean' &&
      (world.works.turned === undefined || world.works.turned === true) &&
      (world.works.namedShop === undefined || world.works.namedShop === true) && (world.stage === 'ask' || world.works.seen)));
}

export function navigationSpeechOpen(state: NavigationState, target?: Target): boolean {
  return target === 'guide' && state.works?.seen !== false &&
    (state.stage === 'ask' || state.stage === 'turn' || state.stage === 'close');
}

export function navigationAction(state: NavigationState, target: Target, commit = false): Reply {
  const map = NAVIGATION[state.id];
  const route = navigationRoute(state);
  if (target === 'roadworks' && state.works) {
    state.works.seen = true;
    return { line: '', note: STREET_DETOUR.notice };
  }
  if (target === 'guide') {
    if (state.works?.seen === false) return { line: '', note: 'Check the roadworks notice first.' };
    if (state.stage === 'ask') return { line: map.opening, note: 'Ask where you need to go.' };
    if (state.works && state.stage === 'turn') return {
      line: state.works.turned ? STREET_DETOUR.remaining : state.works.namedShop ? STREET_DETOUR.remainingTurn
        : `${STREET_DETOUR.answer} ${STREET_DETOUR.turn}`,
      note: state.works.turned ? 'Name the shop on the open route.' : state.works.namedShop ? 'Confirm which way to turn.'
        : 'Confirm the turn and name the shop on the open route.',
    };
    if (state.stage === 'turn') return { line: map.answer, note: 'Say which way to turn.' };
    if (state.stage === 'close') return { line: map.closing, note: 'Thank them or ask them to repeat.' };
    return { line: route.answer, note: 'The route is saved. Keep walking.' };
  }
  if (target === route.target) {
    if (state.stage === 'landmark' && commit) state.stage = 'destination';
    return state.stage === 'destination'
      ? { line: route.landmark, note: `Landmark checked. Follow the signs to ${map.destination}.` }
      : { line: route.landmark, note: state.stage === 'landmark' ? 'Check the sign to confirm the landmark.' : 'Ask for directions first.' };
  }
  if (target === 'landmark' || target === 'detour') {
    if (state.stage === 'landmark' && (!state.works || commit)) state.detour = true;
    return { line: target === 'landmark' ? map.landmark : state.id === 'street' ? 'Flower Shop' : 'Cinema entrance',
      note: state.works ? 'This lane is closed. Follow the route past the flower shop.' : 'This is a different landmark. Check your directions.' };
  }
  if (target === 'destination') {
    if (state.stage === 'destination' && commit) state.stage = 'done';
    return { line: state.id === 'street' ? 'Library' : 'Exit', note: state.stage === 'destination' || state.stage === 'done'
      ? `You reached ${map.destination}.` : `Follow the directions and check ${route.landmark} first.` };
  }
  return { line: '', note: '' };
}

export function navigationSpeech(state: NavigationState, speech: string): Reply {
  const words = englishWords(speech);
  const map = NAVIGATION[state.id];
  if (state.stage === 'ask') {
    if (state.works?.seen === false) return navigationAction(state, 'guide');
    if (!new RegExp(`\\b${map.placeWord}\\b`).test(words) ||
      !/\b(where|how (?:can|do|should) (?:i|we) (?:get|find|reach)|looking for|find|which way|way to|directions to)\b/.test(words)) {
      return { line: map.opening, note: `Try asking where ${map.destination} is.` };
    }
    state.stage = 'turn';
    return navigationAction(state, 'guide');
  }
  if (state.stage === 'turn') {
    const turn = words.split(/\b(?:actually|i mean)\b/).pop() ?? '';
    if (state.works) {
      const right = /^(?:right|east)(?: please)?$|\b(?:(?:turn|take a|go|bear|keep|head|stay|make a|on the|to the) (?:right|east)|(?:right|east) (?:turn|at|past|towards?|by|and))\b/.test(turn);
      const landmark = /\b(?:flower shop|florist)\b/.test(turn);
      if (/\b(?:left|west|not|don't|do not)\b/.test(turn)) {
        delete state.works.turned;
        return { ...navigationAction(state, 'guide'), note: 'The bakery lane is closed. Use the open route to the right.' };
      }
      if (right) state.works.turned = true;
      if (landmark) state.works.namedShop = true;
      if (!state.works.turned || !state.works.namedShop) return navigationAction(state, 'guide');
      state.stage = 'close';
      return navigationAction(state, 'guide');
    }
    if (!new RegExp(`\\b${map.turn}\\b`).test(turn) || /\bleft\b.*\bright\b|\bright\b.*\bleft\b|\b(?:not|don't|do not)\b/.test(turn)) {
      return { line: map.answer, note: 'Listen again, then say just one direction.' };
    }
    state.stage = 'close';
    return navigationAction(state, 'guide');
  }
  if (state.stage === 'close') {
    if (/\b(?:repeat|say that again)\b|^yes\b/.test(words)) {
      return { line: navigationRoute(state).answer, note: 'When you have the directions, thank them and follow the route.', replay: true };
    }
    if (/\b(?:thanks|thank you|got it|i see|no thank)\b/.test(words)) {
      state.stage = 'landmark';
      return { line: map.bye, note: `Route saved. Find ${navigationRoute(state).landmark}, then go to ${map.destination}.` };
    }
  }
  return { line: map.closing, note: 'Say thank you or ask them to repeat.' };
}

export function navigationCues(state: NavigationState): Cue[] {
  const map = NAVIGATION[state.id];
  if (state.works && state.stage === 'ask') return [{ label: 'Ask about the way around', speech: STREET_DETOUR.question }];
  if (state.works && state.stage === 'turn') return [state.works.turned
    ? { label: 'Name the shop you pass', speech: 'I go past the flower shop.' }
    : state.works.namedShop ? { label: 'Confirm which way to turn', speech: 'I turn right.' }
    : { label: 'Confirm the turn and landmark', speech: 'I turn right and go past the flower shop.' }];
  if (state.stage === 'ask') return [{ label: 'Ask for directions', speech: map.question }];
  if (state.stage === 'turn') return [{ label: 'Confirm which way you will turn', speech: `I turn ${map.turn}.` }];
  return [{ label: 'Thank them', speech: 'Thank you!' }, { label: 'Ask for a repeat', speech: 'Could you repeat that, please?' }];
}

export function navigationStars(state: NavigationState): Stars | undefined {
  return state.stage === 'done' ? state.detour ? 1 : state.usedHint ? 2 : 3 : undefined;
}
