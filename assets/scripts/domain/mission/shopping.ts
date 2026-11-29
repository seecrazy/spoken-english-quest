import { englishWords } from './coffee';
import type { Cue, Reply } from './coffee';
import type { ShoppingId, Target } from './maps';
import type { Stars } from '../session';

const stages = ['ask', 'quote', 'confirm', 'pay', 'bag', 'done'] as const;
type Product = 'regular' | 'alternative';
type Quantity = 1 | 2;
export interface ShoppingState {
  kind: 'shopping';
  id: ShoppingId;
  stage: typeof stages[number];
  product?: Product;
  quantity?: Quantity;
  looked: boolean;
  usedHint: boolean;
}

export const SHOPPING = {
  store: {
    goal: 'Buy a bottle of water for $2, then collect it.', budget: 2, need: 1, item: 'a bottle of water',
    prices: { regular: 2, alternative: 4 }, stock: 'Water · $2     Juice · $4',
    opening: 'Can I help you? Are you looking at the bottle of water?',
    question: 'How much is the water?', otherQuestion: 'How much is the juice?',
    reply: 'It’s two dollars. Did you hear the price?', confirm: 'Would you like to buy it?',
  },
  market: {
    goal: 'Buy two bags of apples for $6, then collect them.', budget: 6, need: 2, item: 'two bags of apples',
    prices: { regular: 3, alternative: 4 }, stock: 'Apples · $3/bag     Large bags · $4/bag',
    opening: 'Hello! Feel free to look at the apples.',
    question: 'How much are the apples?', otherQuestion: 'How much are the large bags?',
    reply: 'They’re three dollars a bag. Do you want one bag or two?', confirm: 'Would you like anything else today?',
  },
} as const;

export function startShopping(id: ShoppingId): ShoppingState {
  return { kind: 'shopping', id, stage: 'ask', looked: false, usedHint: false };
}

export function shoppingTotal(state: ShoppingState): number {
  return state.product ? SHOPPING[state.id].prices[state.product] * (state.quantity ?? 1) : 0;
}

function matchesList(state: ShoppingState): boolean {
  return state.product === 'regular' && state.quantity === SHOPPING[state.id].need;
}

export function validShopping(state: ShoppingState, id: ShoppingId): boolean {
  if (state.id !== id || state.stage === 'done' || !stages.includes(state.stage) ||
    typeof state.usedHint !== 'boolean' || typeof state.looked !== 'boolean') return false;
  if (state.stage === 'ask') return state.product === undefined && state.quantity === undefined;
  if (state.product !== 'regular' && state.product !== 'alternative') return false;
  if (state.stage === 'quote') return state.quantity === undefined;
  if (state.stage === 'confirm') return state.quantity === 1 || (id === 'market' && state.quantity === 2);
  return matchesList(state);
}

export function shoppingSpeechOpen(state: ShoppingState, target?: Target): boolean {
  return target === 'vendor' && state.stage !== 'bag' && state.stage !== 'done';
}

export function shoppingAction(state: ShoppingState, target: Target, commit = false): Reply {
  const shop = SHOPPING[state.id];
  if (target === 'shelf') {
    state.looked = true;
    return { line: shop.stock, note: 'Check the tags anytime. Ask the clerk for a price.' };
  }
  if (target === 'bag') {
    if (state.stage === 'bag' && commit) state.stage = 'done';
    return state.stage === 'bag' || state.stage === 'done'
      ? { line: 'Here is your order.', note: 'Payment received. Collect your order.' }
      : { line: 'Order pickup', note: 'Pay at the counter first.' };
  }
  if (target !== 'vendor') return { line: '', note: '' };
  if (state.stage === 'ask') return { line: shop.opening, note: 'Ask how much the item costs.' };
  if (state.stage === 'quote') {
    const price = shoppingTotal(state);
    return {
      line: state.product === 'regular' ? shop.reply : state.id === 'market' ? 'Four dollars a bag. How many bags?' : 'It’s four dollars. Can you repeat the price?',
      note: state.id === 'market' ? `$${price} per bag. Tell the vendor how many you need.` : 'Listen and say the price back.',
    };
  }
  if (state.stage === 'confirm') return { line: shop.confirm, note: `Total: $${shoppingTotal(state)}. Confirm you want to buy it.` };
  if (state.stage === 'pay' && commit) state.stage = 'bag';
  return state.stage === 'bag'
    ? { line: 'Thank you! Your order is ready for pickup.', note: 'Payment received. Go to pickup.' }
    : { line: 'You can pay now.', note: 'Order confirmed. Pay, or ask for a different price.' };
}

const priceWords = ['', 'one', 'two', 'three', 'four'];
export function shoppingSpeech(state: ShoppingState, speech: string): Reply {
  const words = englishWords(speech);
  const shop = SHOPPING[state.id];
  if (/\b(?:how much|what(?:'s| is) the price|what does .+ cost)\b/.test(words)) {
    const regular = state.id === 'store' ? /\bwater\b/.test(words)
      : /\bapples?\b/.test(words.replace(/\blarge (?:bags?(?: of)? |)apples?\b/g, ''));
    const alternative = state.id === 'store' ? /\bjuice\b/.test(words) : /\blarge (?:bags?|apples?)\b/.test(words);
    if (regular && alternative) return { line: 'Which one do you mean?', note: 'Ask about one item at a time.' };
    const generic = /^(?:excuse me |please )?(?:how much(?: is (?:it|this|that)| are (?:these|they|those))?|what(?:'s| is) the price|what does it cost)(?: please)?$/;
    if (!regular && !alternative && !generic.test(words)) {
      return { line: state.id === 'store' ? 'We have water and juice.' : 'We have regular and large bags of apples.', note: 'Ask about an item on the price tag.' };
    }
    state.product = alternative ? 'alternative' : regular ? 'regular' : state.product ?? 'regular';
    state.quantity = undefined;
    state.stage = 'quote';
    return shoppingAction(state, 'vendor');
  }
  if (state.stage === 'ask') return { line: shop.opening, note: 'Try asking how much it costs.' };
  if ((state.stage === 'quote' || state.stage === 'confirm') && state.id === 'market') {
    const last = words.split(/\b(?:actually|i mean|make it)\b/).pop() ?? '';
    const one = /\b(?:one|1) bags?\b|^(?:just )?(?:one|1)(?: please)?$/.test(last);
    const two = /\b(?:two|2) bags?\b|^(?:just )?(?:two|2)(?: please)?$/.test(last);
    if (one && two) return { line: 'One bag or two?', note: 'Say how many bags you want.' };
    if ((one || two) && !/\b(?:not|don't|do not)\b/.test(last)) {
      state.quantity = one ? 1 : 2;
      state.stage = 'confirm';
      return shoppingAction(state, 'vendor');
    }
  }
  if (state.stage === 'quote' && state.id === 'store') {
    const price = shoppingTotal(state);
    const amount = speech.match(/\$\s*(\d+)(?:\.(\d{2}))?\b/);
    const matches = amount ? /^\s*(?:(?:it(?:['’]s| is)|that(?:['’]s| is))\s+)?\$\s*\d+(?:\.\d{2})?[.?!]?\s*$/i.test(speech) && Number(amount[1]) === price && (!amount[2] || amount[2] === '00')
      : new RegExp(`^(?:it(?:'s| is) |that's )?(?:${price}|${priceWords[price]})(?: dollars?)?(?: please)?$`).test(words);
    if (!matches) return { line: shoppingAction(state, 'vendor').line, note: 'Listen again and say the correct price.' };
    state.quantity = 1;
    state.stage = 'confirm';
    return shoppingAction(state, 'vendor');
  }
  if (state.stage === 'confirm') {
    const agrees = /^(?:yes\b|no (?:thanks|thank you)\b)|\b(?:i'll take|i will take|that's all|that is all|nothing else)\b/.test(words);
    if (agrees && !/\b(?:not|don't|do not)\b/.test(words) && (state.id === 'market' || !/^no\b/.test(words))) {
      if (shoppingTotal(state) > shop.budget) return { line: 'That is over your budget.', note: 'Over budget. Ask for a different item or change the quantity.' };
      if (!matchesList(state)) return { line: 'Please check your shopping list.', note: 'The item or quantity does not match your list. You can change the order here.' };
      state.stage = 'pay';
      return shoppingAction(state, 'vendor');
    }
  }
  return shoppingAction(state, 'vendor');
}

export function shoppingCues(state: ShoppingState): Cue[] {
  const shop = SHOPPING[state.id];
  const ask = { label: 'Ask the price', speech: shop.question };
  if (state.stage === 'ask') return [ask, { label: 'Ask about another item', speech: shop.otherQuestion }];
  if (state.stage === 'quote' && state.id === 'store') {
    const price = priceWords[shoppingTotal(state)];
    return [{ label: 'Say the quoted price back', speech: `${price[0].toUpperCase()}${price.slice(1)} dollars.` }];
  }
  const quantities = [{ label: 'Say how many', speech: 'Two bags, please.' }, { label: 'Say how many', speech: 'One bag, please.' }];
  if (state.stage === 'quote') return state.product === 'alternative' ? [ask] : quantities;
  if (state.stage === 'confirm') {
    const reply = { label: 'Confirm purchase', speech: state.id === 'market' ? 'That’s all, thanks.' : 'Yes, please. I’ll take it.' };
    return state.product === 'alternative' ? [ask]
      : state.id === 'market' && state.quantity !== 2 ? [quantities[0]] : [reply];
  }
  return [ask];
}

export function shoppingStars(state: ShoppingState): Stars | undefined {
  return state.stage === 'done' ? state.looked ? state.usedHint ? 2 : 3 : 1 : undefined;
}
