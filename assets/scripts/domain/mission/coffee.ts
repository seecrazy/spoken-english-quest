import type { CoffeeId, Target } from './maps';
import type { Stars } from '../session';

const DRINKS = { latte: 'latte', americano: 'americano', tea: 'tea' } as const;
const SIZES = { small: 'small', medium: 'medium', large: 'large' } as const;
const TEMPS = { iced: 'iced', hot: 'hot' } as const;
export interface Order { drink: keyof typeof DRINKS; size: keyof typeof SIZES; temp: keyof typeof TEMPS }
type Draft = Partial<Order>;
export interface Ticket { number: number; order: Order; phase: 'brewing' | 'ready' | 'claimed' | 'carried' | 'delivered' }
export interface CoffeeState {
  kind: 'coffee';
  draft: Draft;
  ticket?: Ticket;
  nextNumber: number;
  edits: boolean;
  completeUtterance: boolean;
  verifiedPickup: boolean;
  usedHint: boolean;
  otherCup?: true;
}

export const CAFE_SERVICE = { prices: { latte: 4, americano: 3, tea: 2 }, milk: 'Regular milk is available. We are out of oat milk.',
  payment: 'You can pay by card or in cash.' } as const;

export const COFFEE: Record<CoffeeId, { goal: Order; friend: string; cashier: string }> = {
  cafe: { goal: { drink: 'latte', size: 'small', temp: 'iced' }, friend: 'Avery', cashier: 'Lily' },
  airport: { goal: { drink: 'americano', size: 'medium', temp: 'hot' }, friend: 'Alex', cashier: 'Morgan' },
};

export interface Reply { line: string; note: string; replay?: true }
export interface Cue { label: string; speech: string }

const fields = ['drink', 'size', 'temp'] as const;
const variants: Record<keyof Order, [string, Order[keyof Order]][]> = {
  drink: [['latte', 'latte'], ['americano', 'americano'], ['tea', 'tea']],
  size: [['small', 'small'], ['smallest', 'small'], ['medium', 'medium'], ['regular', 'medium'], ['large', 'large'], ['largest', 'large']],
  temp: [['iced', 'iced'], ['ice', 'iced'], ['cold', 'iced'], ['chilled', 'iced'], ['hot', 'hot']],
};

export const startCoffee = (): CoffeeState => ({
  kind: 'coffee', draft: {}, nextNumber: 12, edits: false, completeUtterance: false,
  verifiedPickup: false, usedHint: false,
});
export const describe = (order: Draft): string =>
  `${order.size ? SIZES[order.size] : '·'} ${order.temp ? TEMPS[order.temp] : '·'} ${order.drink ? DRINKS[order.drink] : '·'}`;
export function validOrder(order: unknown, requireAll: boolean): order is Draft {
  if (!order || typeof order !== 'object') return false;
  const value = order as Draft;
  const values = [value.drink, value.size, value.temp];
  return [DRINKS, SIZES, TEMPS].every((group, index) => {
    const field = values[index];
    return field === undefined ? !requireAll : Object.prototype.hasOwnProperty.call(group, field);
  });
}

export const englishOrder = (order: Order): string => `${order.size} ${order.temp} ${order.drink}`;
export const exactOrder = (a: Order, b: Order): boolean => fields.every((field) => a[field] === b[field]);
export const alternateCup = (order: Order): Order => ({ ...order, temp: order.temp === 'iced' ? 'hot' : 'iced' });
export const englishWords = (speech: string): string => speech.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9' ]/g, ' ').replace(/ +/g, ' ').trim();

const line = (speech: string, note: string): Reply => ({ line: speech, note });

function complete(draft: Draft): draft is Order {
  return Boolean(draft.drink && draft.size && draft.temp);
}

/** Keep a clear self-correction and decline ambiguous or explicitly negated fields. */
function parseFields(text: string): { draft: Draft; conflicts: (keyof Order)[]; excluded: Draft } {
  const draft: Draft = {};
  const excluded: Draft = {};
  const chunks = text.split(/\b(?:actually|i mean|rather|instead make it)\b/);
  const conflicts: (keyof Order)[] = [];
  for (const field of fields) {
    for (const chunk of chunks.slice().reverse()) {
      const denies = (word: string) =>
        new RegExp(`\\b(?:not|no|without|don't want|do not want)(?: it| a| the)? ${word}\\b`).test(chunk);
      const found = new Set(variants[field].filter(([word]) => {
        const positive = new RegExp(`\\b${word}\\b`);
        return positive.test(chunk) && !denies(word);
      }).map(([, value]) => value));
      if (found.size > 1) { conflicts.push(field); break; }
      const one = found.values().next().value;
      if (one) { Object.assign(draft, { [field]: one }); break; }
      const rejected = variants[field].find(([word]) => denies(word));
      if (rejected) { Object.assign(excluded, { [field]: rejected[1] }); break; }
    }
  }
  return { draft, conflicts, excluded };
}

function prompt(draft: Draft): Reply {
  const known = [draft.size, draft.temp, draft.drink].filter(Boolean).join(' · ');
  const prefix = known ? `Noted ${known}. ` : '';
  if (!draft.drink) return line('What would you like to drink?', prefix + 'Choose a latte, americano, or tea.');
  if (!draft.size) return line('Sure. What size would you like?', prefix + 'Tell me the cup size.');
  if (!draft.temp) return line('Would you like it hot or iced?', prefix + 'Tell me the temperature.');
  return line(`A ${englishOrder(draft as Order)}. Is that right?`, 'Say “Yes, please,” or repeat the order to confirm.');
}

const confirmWords = /^(?:yes|yeah|yep|sure|correct|that(?:'s| is) (?:right|correct|fine)|please confirm|sounds good|(?:please )?go ahead|please make it)\b/;
const explicitCancel = /\b(?:keep my order|leave it as it is|cancel the change)\b/;
const correctionWords = /\b(?:sorry|meant|actually|correction|change|instead|make it|i mean)\b/;
const negativeConfirmation = /\b(?:no|not|never|don't|do not|wrong)\b/;
const readbackQuestion = /^(?:is that|was that|did you|do you|are you|how|what|why)\b/;

function pickupNote(ticket: Ticket): string {
  return `Say “Order ${ticket.number}, please,” or name the drink on your ticket.`;
}

export function coffeeSpeech(state: CoffeeState, target: Target, speech: string): Reply {
  const text = englishWords(speech);
  if (!text) return line('', 'That was unclear. Your order is still on the ticket.');
  if (target === 'pickup') {
    const ticket = state.ticket;
    if (!ticket || ticket.phase === 'brewing') return line('It is still being prepared.', 'Wait for the pickup light.');
    if (ticket.phase !== 'ready') return line('You have already collected this one.', 'You already picked up this order.');
    const ids = ['twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const number = String(ticket.number);
    const spokenNumber = ids[ticket.number - 12];
    const mentioned = text.match(/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g) ?? [];
    const matchingNumber = mentioned.length > 0 && mentioned.every((value) => value === number || value === spokenNumber);
    const parsed = parseFields(text);
    const spokenMatches = fields.every((field) => (!parsed.draft[field] || parsed.draft[field] === ticket.order[field]) &&
      parsed.excluded[field] !== ticket.order[field]);
    if (negativeConfirmation.test(text) || (mentioned.length && !matchingNumber) || !spokenMatches || parsed.conflicts.length ||
      (!matchingNumber && parsed.draft.drink !== ticket.order.drink)) {
      return line('What is your order number?', pickupNote(ticket));
    }
    state.verifiedPickup = matchingNumber && parsed.draft.temp === ticket.order.temp;
    ticket.phase = 'claimed';
    return line('Here you go!', 'Tap the cup to take it.');
  }
  if (target !== 'counter') return line('', 'Speak at the counter or pickup station.');

  if (/\b(?:how much|what does it cost|what is the price)\b/.test(text)) {
    const { latte, americano, tea } = CAFE_SERVICE.prices;
    return line('A latte is four dollars, an americano is three, and tea is two.', `Menu prices: latte $${latte} · americano $${americano} · tea $${tea}.`);
  }
  if (/\boat(?: milk)?\b|\b(?:what|which) (?:kind of )?milk\b/.test(text))
    return line(CAFE_SERVICE.milk, 'Confirm that regular milk is okay or choose a drink without milk.');
  if (/\b(?:pay by card|take cards|accept cards|pay in cash)\b/.test(text))
    return line(CAFE_SERVICE.payment, 'The card reader displays the order total.');
  if (state.edits && explicitCancel.test(text)) {
    state.edits = false;
    state.draft = {};
    return line('I will keep your original order.', 'Your earlier order is still active.');
  }
  const { draft, conflicts, excluded } = parseFields(text.replace(/\bregular milk\b/g, 'milk'));
  if (conflicts.length) {
    if (!state.ticket || state.edits) {
      state.draft = { ...state.draft, ...draft };
      for (const field of conflicts) delete state.draft[field];
    }
    const only = conflicts[0];
    return line(only === 'temp' ? 'Iced or hot?' : only === 'size' ? 'What size?' : 'Which drink?',
      'I heard two options. Repeat just one.');
  }
  const active = state.ticket;
  const hasFields = fields.some((field) => draft[field] || excluded[field]);
  if (active && state.otherCup) {
    if (draft.temp !== active.order.temp || fields.some((field) => excluded[field] || (draft[field] && draft[field] !== active.order[field]))) {
      return line('What did you order?', 'Check the receipt and tell the barista the right temperature.');
    }
    delete state.otherCup;
    active.phase = 'ready';
    return line('Here is the right drink.', 'The barista has replaced the cup. Go to pickup and confirm your order number.');
  }
  if (active && !state.edits) {
    if (!hasFields || (!correctionWords.test(text) && !fields.some((field) => excluded[field]))) return line('Your order is on the ticket.', 'To make a change, say “Sorry, I meant…”');
    state.edits = true;
    state.draft = { ...active.order };
  }
  const confirmation = confirmWords.test(text) && (!correctionWords.test(text) || text === 'please make it');
  const readback = complete(draft) && !correctionWords.test(text) && !readbackQuestion.test(text);
  if (complete(state.draft) && !fields.some((field) => excluded[field] || (draft[field] && draft[field] !== state.draft[field])) &&
    !negativeConfirmation.test(text) && (confirmation || readback)) {
    state.ticket = { number: state.nextNumber++, order: { ...state.draft }, phase: 'brewing' };
    state.edits = false;
    state.draft = {};
    state.verifiedPickup = false;
    return line(`Order ${state.ticket.number}. I will make it now.`, 'Your drink is brewing.');
  }
  if (hasFields) {
    state.draft = { ...state.draft, ...draft };
    for (const field of fields) if (excluded[field] && state.draft[field] === excluded[field]) delete state.draft[field];
    if (complete(draft)) state.completeUtterance = true;
    return prompt(state.draft);
  }
  return prompt(state.draft);
}

export function coffeeAction(state: CoffeeState, id: CoffeeId, target: Target, commit = false): Reply {
  const ticket = state.ticket;
  if (target === 'menu') {
    const { latte, americano, tea } = CAFE_SERVICE.prices;
    return line(`Latte $${latte} · Americano $${americano} · Tea $${tea}`, 'Small, medium, or large. Ask about milk or choose hot or iced.');
  }
  if (target === 'counter') {
    if (state.ticket && !state.edits) return line('Need to change your order?', 'Say what to change, then confirm the new drink.');
    if (!state.draft.drink) return id === 'airport'
      ? line('Good morning! What can I get you for your flight?', 'Order a latte, americano, or tea.')
      : line('Hi there! What would you like to drink?', 'Order a latte, americano, or tea.');
    return prompt(state.draft);
  }
  if (target === 'pickup') {
    if (ticket?.phase === 'claimed') {
      if (!commit) return line('Here is your drink.', 'Tap the cup or choose Take cup.');
      ticket.phase = 'carried';
      return line('Take it to your friend.', 'You have the drink. Go deliver it.');
    }
    if (ticket?.phase === 'ready') return line('What is your order number?', pickupNote(ticket));
    return line('', ticket?.phase === 'carried' ? 'You already have the cup.' : 'Wait for the pickup light.');
  }
  const { goal, friend } = COFFEE[id];
  if (ticket?.phase !== 'carried') return line(`I am waiting for my ${englishOrder(goal)}.`, `${friend} is waiting for the drink.`);
  if (!commit) return line('Is that my drink?', `Hand the cup to ${friend}.`);
  if (state.edits) return line('Are you still changing that order?', 'Confirm the changes at the counter first.');
  if (state.otherCup || !exactOrder(ticket.order, goal)) return line(`I asked for a ${englishOrder(goal)}.`, 'This is the wrong drink. Take it back and ask for a correction.');
  ticket.phase = 'delivered';
  return line('Perfect. Thanks!', `Delivered the correct drink to ${friend}.`);
}

export function coffeeCues(state: CoffeeState, id: CoffeeId, target: Target): Cue[] {
  const ticket = state.ticket;
  const { goal } = COFFEE[id];
  if (target === 'pickup' && ticket?.phase === 'ready') {
    return [
      { label: 'Say the order number and temperature', speech: `I am here for order ${ticket.number}, the ${ticket.order.temp} ${ticket.order.drink}.` },
      { label: 'Ask if the drink is yours', speech: `Is that my ${ticket.order.drink}?` },
    ];
  }
  if (target !== 'counter') return [];
  if (ticket && state.otherCup) return [{ label: 'Correct the cup using the receipt', speech: `Sorry, I ordered it ${ticket.order.temp}.` }];
  if (ticket && !state.edits) {
    return [{ label: 'Correct the order', speech: `Sorry, I meant a ${englishOrder(goal)}.` }];
  }
  if (complete(state.draft)) {
    const confirm = { label: 'Confirm the order', speech: 'Yes, please.' };
    const correct = { label: 'Correct the drink', speech: `Actually, a ${englishOrder(goal)}, please.` };
    return exactOrder(state.draft, goal) ? [confirm] : [correct, confirm];
  }
  if (state.draft.drink) {
    if (!state.draft.size) return [
      { label: 'Say the size', speech: `${goal.size}, please.` },
      { label: 'Ask for a large', speech: 'Large, please.' },
    ];
    if (!state.draft.temp) {
      const alternate = goal.temp === 'hot' ? 'iced' : 'hot';
      const suggest = (temp: Order['temp']) => ({
        label: `Ask for it ${temp}`,
        speech: `${temp[0].toUpperCase()}${temp.slice(1)}, please.`,
      });
      return [suggest(goal.temp), suggest(alternate)];
    }
  }
  if (state.draft.size || state.draft.temp) return [{ label: 'Name the drink', speech: `A ${goal.drink}, please.` }];
  const other: Order = { ...goal, temp: goal.temp === 'iced' ? 'hot' : 'iced' };
  return [
    { label: `Order ${describe(goal)}`, speech: `Could I get a ${englishOrder(goal)}?` },
    { label: `Order ${describe(other)}`, speech: `Could I get a ${englishOrder(other)}?` },
    { label: 'Name the drink', speech: `A ${goal.drink}, please.` },
  ];
}

export function coffeeStars(state: CoffeeState): Stars | undefined {
  if (state.ticket?.phase !== 'delivered') return undefined;
  if (!state.verifiedPickup) return 1;
  return state.completeUtterance && !state.usedHint ? 3 : 2;
}
