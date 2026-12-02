import type { FieldPlan } from './field';
import type { MissionId, Tile } from './maps';

export type ObjectId = `object:${string}`;
export type Fixture = 'sign' | 'paper' | 'terminal' | 'bell' | 'lamp' | 'seat' | 'door' | 'shelf' | 'clock' | 'cup' | 'roadworks';
export interface WorldProp extends Tile {
  id: ObjectId;
  title: string;
  fixture: Fixture;
  height: number;
  offsetX?: number;
  offsetZ?: number;
  yaw?: number;
  fact?: string;
  phrase?: string;
  task?: 'objective' | 'evidence';
  stand?: boolean;
}
export interface PropReading {
  title: string;
  lines: string[];
  phrase?: string;
  action?: string;
}

export function roadworksNotice(at: Tile): WorldProp {
  return { ...at, id: 'object:roadworks', title: 'Roadworks notice', fixture: 'roadworks', height: 0 };
}

export function objectVerb(prop: WorldProp): string {
  switch (prop.fixture) {
    case 'bell': return 'Ring';
    case 'lamp': return 'Check';
    case 'door': return 'Open';
    case 'seat': return 'Sit at';
    case 'cup': return 'Inspect';
    default: return 'Check';
  }
}

type Placed = [key: string, title: string, fixture: Fixture, x: number, y: number, height: number,
  fact?: string, phrase?: string, offsetX?: number, offsetZ?: number, yaw?: number];
const place = ([key, title, fixture, x, y, height, fact, phrase, offsetX, offsetZ, yaw]: Placed): WorldProp =>
  ({ id: `object:${key}`, title, fixture, x, y, height, fact, phrase, offsetX, offsetZ, yaw });

const cafe: Placed[] = [
  ['table-card', 'Table card', 'paper', 3, 7, 0.76, 'Seat 3 is reserved for Avery. Orders can be brought to this table.', 'Is this seat taken?'],
  ['seat', 'Window seat', 'seat', 2, 7, 0, 'The window seat is free.', 'May I sit here?', 0, 0.49],
  ['entry-door', 'Entry door', 'door', 8, 10, 0, 'The door opens towards the seating area.', 'Could you hold the door, please?', -0.25, 0, 90],
  ['specials', 'Today’s specials', 'sign', 3, 4, 1.05],
  ['terminal', 'Card terminal', 'terminal', 6, 4, 1.04],
  ['receipt', 'Receipt holder', 'paper', 7, 4, 1.02],
  ['bell', 'Service bell', 'bell', 8, 4, 1.02],
  ['queue', 'Order number light', 'lamp', 10, 4, 1.02],
  ['other-cup', 'Other drink on the tray', 'cup', 10, 4, 1.04, undefined, undefined, 0, 0.26],
];

const airport: Placed[] = [
  ['terminal', 'Card terminal', 'terminal', 3, 4, 1.03],
  ['specials', 'Milk availability', 'sign', 5, 4, 1.03],
  ['receipt', 'Receipt holder', 'paper', 6, 4, 1.03],
  ['bell', 'Service bell', 'bell', 7, 4, 1.03],
  ['queue', 'Order number light', 'lamp', 8, 4, 1.04, undefined, undefined, 0.38],
  ['other-cup', 'Other drink on the tray', 'cup', 7, 4, 1.03, undefined, undefined, 0.30, 0.17],
  ['seat', 'Gate seating', 'seat', 8, 8, 0, 'This seat is available near the coffee bar.', 'Is this seat free?'],
  ['departures', 'Flight information', 'sign', 10, 7, 0.62, 'Check the gate and boarding time on your boarding pass.', 'Where can I check my gate?'],
];

const street: Placed[] = [
  ['directory', 'Street directory', 'sign', 5, 11, 0.6],
  ['street-sign', 'Street name sign', 'sign', 4, 8, 0.64, 'This is Willow Street. The shops are on the main road.', 'Excuse me, is this Willow Street?'],
  ['transit', 'Bus timetable', 'sign', 2, 8, 0.62, 'The library is within walking distance from this stop.', 'Is the library within walking distance?', 0, 0.74],
  ['shop-hours', 'Bakery opening hours', 'sign', 3, 8, 1.04, 'The bakery is open today. Its sign faces the main road.', 'What time do you close?', 0, 0.74],
  ['pedestrian', 'Crossing button', 'lamp', 8, 10, 0.85, 'Wait for the green crossing signal.', 'Is it safe to cross here?'],
  ['bench', 'Street bench', 'seat', 9, 9, 0, 'The bench looks onto the main road.', 'Is there a place to sit?', 0, -0.22],
  ['clock', 'Street clock', 'clock', 3, 3, 1.42, 'This clock faces the library entrance.', 'Is the entrance by the clock?', 0, 0.72],
  ['library-hours', 'Library notice', 'sign', 1, 3, 1.10, 'Visitors can use the main entrance. The door has a brass handle.', 'Is this the main entrance?', 0, 0.74],
];

const mall: Placed[] = [
  ['directory', 'Mall directory', 'sign', 3, 9, 0.63],
  ['elevator-sign', 'Elevator sign', 'sign', 8, 5, 0.61, 'Look for the elevator icon beside the exit.', 'Where is the nearest elevator?'],
  ['cinema-times', 'Cinema listings', 'sign', 8, 3, 1.03, 'Film times are listed by screen number.', 'Which screen is it in?', 0, 0.37],
  ['first-floor', 'Floor directory', 'sign', 4, 5, 0.66, 'The floor directory points towards the lift and the shops.', 'Which floor am I on?'],
  ['seat', 'Atrium seat', 'seat', 2, 7, 0, 'This seat is free.', 'Is this seat taken?'],
  ['alarm', 'Help point', 'bell', 6, 5, 1.01, 'Use the help point if you need directions.', 'Could someone help me?'],
  ['clock', 'Atrium clock', 'clock', 1, 3, 1.35, 'The clock is a visible meeting point.', 'Can we meet by the clock?', 0, 0.36],
];

const meeting: Placed[] = [
  ['staffing', 'Support rota', 'paper', 5, 7, 0.75],
  ['client', 'Client commitment', 'paper', 6, 7, 0.75],
  ['calendar', 'Team calendar', 'sign', 7, 4, 0.75],
  ['estimates', 'Workload estimate', 'sign', 4, 6, 0.75],
  ['projector', 'Projector controls', 'terminal', 8, 8, 0.86],
  ['signoff', 'Sign-off folder', 'paper', 9, 9, 0.76],
  ['seat', 'Meeting chair', 'seat', 4, 5, 0, 'The chair faces the planning table.', 'May I sit here?'],
  ['clock', 'Meeting clock', 'clock', 5, 1, 1.43, 'Allow time for objections before asking for sign-off.', 'Can we take two minutes to review this?'],
];

const store: Placed[] = [
  ['price-card', 'Price tags', 'paper', 3, 5, 1.06],
  ['budget', 'Shopping list', 'paper', 4, 7, 0.84],
  ['payment', 'Payment terminal', 'terminal', 10, 8, 1.02],
  ['receipt', 'Receipt holder', 'paper', 9, 8, 1.04],
  ['stock', 'Stock sign', 'sign', 7, 5, 1.04],
  ['bell', 'Service bell', 'bell', 8, 6, 1.01],
  ['basket', 'Shopping basket', 'shelf', 8, 10, 0.62, 'Use the basket for items you plan to buy.', 'May I have a basket?'],
  ['door', 'Shop door', 'door', 2, 10, 0, 'The door leads to the street.', 'Are you still open?'],
];
const market: Placed[] = [
  ['price-card', 'Price tags', 'paper', 9, 3, 1.06],
  ['budget', 'Shopping list', 'paper', 5, 6, 0.84],
  ['payment', 'Payment tray', 'terminal', 3, 4, 1.02],
  ['receipt', 'Receipt stand', 'paper', 2, 4, 1.04],
  ['stock', 'Bag sizes', 'sign', 7, 8, 1.04],
  ['bell', 'Vendor bell', 'bell', 4, 3, 1.01],
  ['basket', 'Produce basket', 'shelf', 3, 8, 0.64, 'Small bags and large bags are displayed separately.', 'Which are the smaller bags?'],
  ['seat', 'Market bench', 'seat', 7, 4, 0, 'A place to stop after shopping.', 'May I sit here?'],
];

const missions: Record<MissionId, Placed[]> = { cafe, airport, street, mall, meeting, store, market };
const stands = new Set(['directory', 'street-sign', 'transit', 'pedestrian', 'departures', 'elevator-sign', 'alarm',
  'projector', 'signoff', 'budget', 'basket', 'stock']);
export const missionObjects = (id: MissionId): WorldProp[] => missions[id].map((item) => ({ ...place(item), stand: stands.has(item[0]) }));

type Detail = [title: string, fixture: Fixture, fact: string, phrase: string];
const detail: Record<string, Detail[]> = {
  cafe: [
    ['Menu board', 'sign', 'The menu lists the drinks, sizes and temperatures.', 'What sizes do you have?'],
    ['Milk shelf', 'shelf', 'The barista can tell you which milk is available today.', 'What kind of milk do you have?'],
    ['Order receipt', 'paper', 'An order number identifies the tray at pickup.', 'Is this order ready?'],
    ['Service bell', 'bell', 'The bell lets the barista know you are at the counter.', 'Could you help me, please?'],
  ],
  restaurant: [
    ['Daily menu', 'sign', 'The menu lists dishes by course.', 'What do you recommend?'],
    ['Reservation book', 'paper', 'Reservations are listed by name.', 'Do you have a table for two?'],
    ['Allergy notice', 'sign', 'The staff can check ingredients for you.', 'Does this contain nuts?'],
    ['Bill folder', 'terminal', 'The bill lists the dishes served at the table.', 'Could we have the bill?'],
  ],
  hotel: [
    ['Check-in register', 'paper', 'Guests usually check in using the booking name.', 'I have a booking under this name.'],
    ['Room directory', 'sign', 'Room numbers are grouped by floor.', 'Which floor is my room on?'],
    ['Room key tray', 'terminal', 'The key card activates the reader by the door.', 'Could I get another key card?'],
    ['Reception bell', 'bell', 'Ring once to let reception know you are here.', 'Could someone help me check in?'],
  ],
  airport: [
    ['Departure board', 'sign', 'Compare the flight number on a boarding pass with the board.', 'Has the gate changed?'],
    ['Bag gauge', 'shelf', 'Cabin bags have size limits. Ask before boarding.', 'Will this fit in the cabin?'],
    ['Boarding notice', 'paper', 'Passengers usually board in groups.', 'Which group is boarding?'],
    ['Gate scanner', 'terminal', 'Keep your boarding pass ready at the gate.', 'Can I board now?'],
  ],
  clinic: [
    ['Reception form', 'paper', 'Patients check in with their name and appointment time.', 'I am here for an appointment.'],
    ['Waiting list', 'sign', 'Reception calls the next patient when the room is free.', 'How long is the wait?'],
    ['Call button', 'bell', 'The call button lets reception know you need help.', 'Could you help me, please?'],
    ['Pharmacy shelf', 'shelf', 'The pharmacist can explain when to take an item.', 'How often should I use this?'],
  ],
  shop: [
    ['Price label', 'paper', 'Compare the unit price with the price for the whole pack.', 'How much does this cost?'],
    ['Product shelf', 'shelf', 'Similar items are grouped together by use.', 'Do you have a smaller one?'],
    ['Returns board', 'sign', 'Keep the receipt in case you need to return an item.', 'Can I exchange this?'],
    ['Card reader', 'terminal', 'Check the total shown on the card reader.', 'Can I pay by card?'],
  ],
  street: [
    ['Street directory', 'sign', 'Main roads and landmarks are marked on the directory.', 'Could you point me in the right direction?'],
    ['Bus timetable', 'paper', 'Look for the route number next to the destination.', 'Which bus should I take?'],
    ['Crossing button', 'lamp', 'Wait for the green light before crossing.', 'Is it safe to cross here?'],
    ['Opening hours', 'sign', 'Opening hours can differ on weekends.', 'What time do you open?'],
  ],
  campus: [
    ['Noticeboard', 'sign', 'The noticeboard lists rooms and changes for the day.', 'Where is the next class?'],
    ['Library shelf', 'shelf', 'Books are grouped by subject.', 'Where can I find this book?'],
    ['Sign-in sheet', 'paper', 'Use the sign-in sheet to record your name.', 'Should I write my name here?'],
    ['Desk bell', 'bell', 'Ring once when you need help at the desk.', 'Could you show me where to go?'],
  ],
  music: [
    ['Running order', 'paper', 'The running order shows who goes on next.', 'When is it our turn?'],
    ['Sound desk', 'terminal', 'The sound desk controls the level in the room.', 'Could you turn it down a little?'],
    ['Equipment shelf', 'shelf', 'Ask before borrowing equipment from the shelf.', 'May I borrow this?'],
    ['Rehearsal clock', 'clock', 'Check the clock before starting a rehearsal.', 'How much time do we have?'],
  ],
  mall: [
    ['Floor directory', 'sign', 'Shops are grouped by floor and zone.', 'Which floor is the shop on?'],
    ['Opening hours', 'paper', 'The directory lists opening times for each shop.', 'When does it close?'],
    ['Help point', 'bell', 'Ask the information desk if a route is unclear.', 'Where is the nearest exit?'],
    ['Wayfinding display', 'terminal', 'The map marks the nearest lifts and stairs.', 'How do I get to the lift?'],
  ],
  home: [
    ['Household note', 'paper', 'The note records what needs doing around the home.', 'What would you like me to do?'],
    ['Entry shelf', 'shelf', 'Keys and small items are kept by the entrance.', 'Is this where the keys go?'],
    ['Doorbell', 'bell', 'Ring once and wait for someone to answer.', 'Is anyone home?'],
    ['Wall clock', 'clock', 'Check the clock before agreeing to a time.', 'What time works for you?'],
  ],
  meeting: [
    ['Agenda', 'paper', 'The agenda lists what the team needs to decide.', 'Can we start with the main issue?'],
    ['Planning board', 'sign', 'A proposal can be updated after the team reviews it.', 'Could we compare the two options?'],
    ['Projector controls', 'terminal', 'The display can show a proposal for everyone to review.', 'Can you put the plan on the screen?'],
    ['Meeting clock', 'clock', 'Leave time for someone to disagree before closing.', 'Do we have time for another question?'],
  ],
  office: [
    ['Work planner', 'sign', 'Check the planner for the order of today’s work.', 'Which task should we do first?'],
    ['Document tray', 'shelf', 'The tray holds papers that still need a review.', 'Which copy should I use?'],
    ['Desk calendar', 'paper', 'Use the calendar to propose a time or deadline.', 'Can we move this to Tuesday?'],
    ['Desk lamp', 'lamp', 'The lamp can be switched on while you check a document.', 'Could you turn on the light?'],
  ],
};

export function fieldObjects(theme: string, plan: FieldPlan, variant: string): WorldProp[] {
  const copy = detail[theme] ?? detail.office;
  const mirror = variant.endsWith('_B');
  const names: Detail[] = [...copy,
    ['Task card', 'paper', 'Use the task card to review why you are here.', 'Could you help me with this?'],
    ['Notice frame', 'sign', 'Use the notice to find out what to ask about.', 'Could you tell me a little more?'],
    ['Service light', 'lamp', 'A green light shows that the station is available.', 'Is this station open?'],
    ['Wall clock', 'clock', 'Use the clock when you need to agree on a time.', 'What time would work for you?'],
  ];
  const slots = [[2, 1], [4, 1], [6, 1], [8, 1], [1, 3], [10, 3], [1, 6], [10, 6]];
  return names.map(([title, fixture, fact, phrase], index) => {
    const [slotX, y] = slots[index], x = mirror ? plan.cols - 1 - slotX : slotX;
    const onSide = index >= 4, left = x === 1;
    return { id: `object:field-${index}`, title: index === 7 && theme === 'music' ? 'Session schedule' : title,
      fixture: index === 7 && theme === 'music' ? 'paper' : fixture, x, y, height: onSide ? 1.18 : 1.06,
      offsetX: onSide ? (left ? -0.67 : 0.67) : 0, offsetZ: onSide ? 0 : -0.69,
      yaw: onSide ? (left ? 90 : -90) : 0, fact, phrase,
      task: index === 4 ? 'objective' : index === 5 ? 'evidence' : undefined };
  });
}
