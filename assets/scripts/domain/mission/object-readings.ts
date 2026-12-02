import { alternateCup, CAFE_SERVICE, englishOrder } from './coffee';
import { PLANS } from './meeting';
import { distance } from './maps';
import { NAVIGATION, navigationRoute, STREET_DETOUR } from './navigation';
import { SHOPPING, shoppingTotal } from './shopping';
import type { MissionSession } from './session';
import type { ObjectId, PropReading, WorldProp } from './world-props';
import { missionObjects } from './world-props';

export function missionReading(session: MissionSession, prop: WorldProp, discover: boolean): PropReading {
  const { world } = session;
  const reading: PropReading = { title: prop.title, lines: prop.fact ? [prop.fact] : [], phrase: prop.phrase };
  if (world.kind === 'coffee') {
    const ticket = world.ticket;
    const order = ticket ? englishOrder(ticket.order) : '';
    switch (prop.id) {
      case 'object:specials':
        return { ...reading, lines: [CAFE_SERVICE.milk], phrase: 'Do you have oat milk?' };
      case 'object:terminal':
        return { ...reading, lines: [ticket ? `Order #${ticket.number} · Total $${CAFE_SERVICE.prices[ticket.order.drink]}`
          : 'The total appears here after your order is confirmed.', CAFE_SERVICE.payment], phrase: 'Can I pay by card?' };
      case 'object:receipt':
        return { ...reading, lines: ticket ? [`Order #${ticket.number}`, order] : ['A receipt appears here after you confirm your order.'],
          phrase: ticket ? `I’m here for order ${ticket.number}.` : 'Could I have a receipt?' };
      case 'object:queue':
        return { ...reading, lines: [ticket ? `#${ticket.number} · ${ticket.phase === 'brewing' ? 'Preparing' : ticket.phase === 'ready' ||
          ticket.phase === 'claimed' ? 'Ready' : world.otherCup ? 'Check your receipt' : 'Collected'}` : 'Waiting for a confirmed order.'],
          phrase: ticket ? `Is order ${ticket.number} ready?` : 'How will I know when it is ready?' };
      case 'object:bell':
        return { ...reading, lines: [ticket?.phase === 'ready' ? 'Pickup is open. Tell the barista your order number.'
          : 'The bell lets the barista know you need help.'], phrase: 'Excuse me, could you help me?' };
      case 'object:other-cup':
        return { ...reading, lines: ticket ? [`Cup label · ${englishOrder(alternateCup(ticket.order))}`,
          `Your receipt · #${ticket.number} · ${order}`] : ['The spare cup is for a different order. Check its label before taking it.'],
          phrase: ticket ? `Sorry, I ordered it ${ticket.order.temp}.` : 'Is this my drink?',
          action: ticket?.phase === 'claimed' && !world.edits ? 'Take this cup' : undefined };
    }
  }
  if (world.kind === 'navigation') {
    if (prop.id === 'object:roadworks' && world.works) {
      if (discover) world.works.seen = true;
      return { ...reading, lines: ['Lane closed · Bakery', STREET_DETOUR.notice], phrase: STREET_DETOUR.question };
    }
    if (prop.id === 'object:directory') {
      const route = navigationRoute(world);
      return { ...reading, lines: [`Destination · ${NAVIGATION[world.id].destination}`, `Look for ${route.landmark}.`,
        world.stage === 'ask' || world.stage === 'turn' ? 'Ask someone to confirm which way to turn.' : `Saved direction · ${route.direction}`], phrase: route.question };
    }
  }
  if (world.kind === 'meeting') {
    const full = PLANS['full-friday'], pilot = PLANS['pilot-friday'], later = PLANS['full-tuesday'];
    const plan = PLANS[world.plan];
    switch (prop.id) {
      case 'object:staffing':
        if (discover) world.staffing = true;
        return { ...reading, lines: [`Friday capacity · ${full.capacity} tickets`, `Full launch · ${full.demand} tickets`,
          `Pilot · ${pilot.demand} tickets`], phrase: 'Friday can handle twelve tickets, so a small pilot would fit.' };
      case 'object:client':
        if (discover) world.customer = true;
        return { ...reading, lines: ['Customers expect a Friday update, even if the launch moves.'],
          phrase: 'We can send customers a progress update on Friday.' };
      case 'object:calendar':
        if (discover) world.calendar = true;
        return { ...reading, lines: [`Tuesday capacity · ${later.capacity} tickets`, world.review ? `Next review · ${world.review}` : 'Review day · To be agreed'],
          phrase: 'We could launch on Tuesday, when extra staff are available.' };
      case 'object:estimates':
        return { ...reading, lines: [`Current proposal · ${plan.label}`, `Expected ${plan.demand} tickets · capacity ${plan.capacity}`],
          phrase: 'The workload would be higher than the available capacity.' };
      case 'object:projector':
      case 'object:signoff':
        return { ...reading, lines: [`Current proposal · ${plan.label}`, `Staffing · ${world.supports ? 'Agreed' : 'Needs agreement'}`,
          `Client update · ${world.announces ? 'Agreed' : 'Needs agreement'}`],
          phrase: world.supports && world.announces ? 'Could you sign off on the plan?' : 'What still needs to be agreed?' };
    }
  }
  if (world.kind === 'shopping') {
    const facts = SHOPPING[world.id];
    switch (prop.id) {
      case 'object:price-card':
      case 'object:stock':
        if (discover) world.looked = true;
        return { ...reading, lines: [facts.stock], phrase: facts.question };
      case 'object:budget':
        return { ...reading, lines: [`Shopping list · ${facts.item}`, `Budget · $${facts.budget}`], phrase: `I’d like ${facts.item}, please.` };
      case 'object:payment':
      case 'object:receipt':
        return { ...reading, lines: [world.product ? `Total · $${shoppingTotal(world)}` : 'No item has been confirmed.',
          world.stage === 'bag' ? 'Payment received. Collect your order.' : 'Confirm your purchase with the clerk.'], phrase: 'Can I pay by card?' };
    }
  }
  return reading;
}

export function takeMissionObject(session: MissionSession, id: ObjectId): boolean {
  const { world } = session;
  if (id !== 'object:other-cup' || world.kind !== 'coffee' || world.edits || world.ticket?.phase !== 'claimed') return false;
  const prop = missionObjects(session.id).find((object) => object.id === id);
  if (!prop || distance(session.position, prop) > 1) return false;
  world.ticket.phase = 'carried';
  world.otherCup = true;
  session.reply = { line: '', note: 'This cup has a different label. Check your receipt or show it to your friend.' };
  return true;
}
