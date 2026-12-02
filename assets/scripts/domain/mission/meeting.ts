import type { Target } from './maps';
import type { Stars } from '../session';
import { englishWords } from './coffee';
import type { Cue, Reply } from './coffee';

export type Plan = 'full-friday' | 'pilot-friday' | 'full-tuesday';
export const PLANS: Record<Plan, { label: string; english: string; demand: number; capacity: number }> = {
  'full-friday': { label: 'Full launch · Fri', english: 'a full launch on Friday', demand: 30, capacity: 12 },
  'pilot-friday': { label: 'Pilot · Fri', english: 'a small pilot on Friday', demand: 8, capacity: 12 },
  'full-tuesday': { label: 'Full launch · Tue', english: 'a full launch on Tuesday', demand: 30, capacity: 36 },
};

export interface MeetingState {
  kind: 'meeting';
  plan: Plan;
  staffing: boolean;
  customer: boolean;
  calendar: boolean;
  supports: boolean;
  announces: boolean;
  review?: string;
  compared: boolean;
  usedHint: boolean;
  signed: boolean;
}

export function meetingDecision(state: MeetingState) {
  const plan = PLANS[state.plan];
  return { plan: state.plan, title: plan.label, demand: plan.demand, capacity: plan.capacity,
    supports: state.supports, announces: state.announces, review: state.review, signed: state.signed };
}

export const startMeeting = (): MeetingState => ({
  kind: 'meeting', plan: 'full-friday', staffing: false, customer: false, calendar: false,
  supports: false, announces: false, compared: false, usedHint: false, signed: false,
});
const say = (line: string, note: string): Reply => ({ line, note });

export function meetingAction(state: MeetingState, target: Target): Reply {
  switch (target) {
    case 'support':
      state.staffing = true;
      return say('Friday can handle twelve tickets. Full launch brings thirty. A small pilot brings eight.', 'Staffing figures added to your notes.');
    case 'comms':
      state.customer = true;
      return say('Our customers expect an update on Friday, even if the launch is later.', 'The client commitment is in your notes.');
    case 'lead':
      state.calendar = true;
      if (state.supports && state.announces) return state.review
        ? say('Can you confirm?', `Both teams agree. Review: ${state.review}. Ask Jordan to sign off.`)
        : say('What condition would make you comfortable moving forward?', 'Both teams agree. Say when you will review the decision.');
      return say('Extra staff are booked for Tuesday. We can handle thirty-six tickets then.', 'Tuesday staffing is in your notes. Jordan approves the final plan.');
    case 'board':
      return say(`The current proposal is ${PLANS[state.plan].english}.`, 'State a proposal to the team.');
    default: return say('', 'Speak to a teammate or check the whiteboard.');
  }
}

function proposal(text: string): Plan | undefined {
  const parts = text.split(/\b(?:however|instead|actually|i propose|i suggest|we could|i recommend|we should|let's|let us)\b/).reverse();
  for (const part of parts) {
    const recommend = /(\bno\b|\bnot\b|\bcannot\b|\bcan't\b).{0,16}\b(?:pilot|launch|release)\b/.test(part);
    if (recommend) continue;
    const pilot = /\b(?:pilot|trial|limited rollout|limited release|small rollout|small test)\b/.test(part);
    const launch = /\b(?:launch|release|postpone|move|delay|roll out|hold off|push back)\b/.test(part);
    if (pilot && /\bfriday\b/.test(part)) return 'pilot-friday';
    if (launch && /\btuesday\b/.test(part)) return 'full-tuesday';
    if (launch && /\bfriday\b/.test(part) && !/\b(?:update|review|report|email|tell)\b/.test(part)) return 'full-friday';
  }
  return undefined;
}

export function meetingSpeech(state: MeetingState, target: Target, speech: string): Reply {
  const text = englishWords(speech);
  if (!text) return say('', 'That was unclear. The current plan is still on the board.');
  if (!/^(?:board|support|comms|lead)$/.test(target)) return say('', 'Walk to the whiteboard or to a teammate before speaking.');
  if (/\b(?:show me|what is|what are|how many|tell me)\b/.test(text) && target !== 'board') {
    return meetingAction(state, target);
  }

  const suggested = proposal(text);
  if (suggested && suggested !== state.plan) {
    state.plan = suggested;
    state.supports = false;
    state.compared = false;
    state.review = undefined;
  }
  const plan = PLANS[state.plan];
  const fridayStaffing = /\b(?:8|eight)\b/.test(text) ||
    (/\b(?:12|twelve)\b/.test(text) && /\b(?:capacity|handle|limit|staff)\b/.test(text));
  const contradictsStaffing = /\b(?:pilot|trial)\b.{0,22}\b(?:30|thirty)\b|\b(?:handle|capacity of) (?:30|thirty)\b/.test(text);
  const tuesdayCoverage = /\b(?:36|thirty six)\b|\b(?:extra|additional|more) (?:staff|people|capacity)\b/.test(text);
  const compares = /\b(?:but|however|instead|while|rather than|versus|compared)\b/.test(text) &&
    /\b(?:full|all users|30|thirty(?! six))\b/.test(text) && /\b(?:pilot|trial|tuesday|limited rollout|limited release|small test)\b/.test(text);
  const supported = state.plan === 'pilot-friday' ? state.staffing && fridayStaffing && !contradictsStaffing
    : state.plan === 'full-tuesday' && state.calendar && tuesdayCoverage;
  if (supported) {
    state.supports = true;
    state.compared ||= compares;
  }
  if (state.customer && /\bfriday\b/.test(text) && /\b(?:progress|status|customers?|clients?)\b/.test(text) &&
    /\b(?:send|share|give|email|provide|update|notify)\b/.test(text) && /\b(?:update|status|report|progress)\b/.test(text) &&
    !/\b(?:no update|not send|not update|don't send|won't send)\b/.test(text)) {
    state.announces = true;
  }
  if (/\b(?:review|check in|check back|follow up)\b/.test(text)) {
    const day = text.match(/\b(?:review|check in|check back|follow up)\b.{0,30}\b(monday|tuesday|wednesday|thursday|friday)\b/)?.[1];
    if (day && state.supports && state.announces) state.review = day[0].toUpperCase() + day.slice(1);
  }
  if (target === 'lead' && /^(?:(?:please|let's|could you|can you|would you|can we|could we) )?(?:confirm|sign off|approve|finalize)\b/.test(text) &&
    !/\b(?:not|don't|later|hold off)\b/.test(text)) {
    if (state.supports && state.announces && plan.demand <= plan.capacity) {
      state.signed = true;
      return say('Agreed. I have signed the plan.', 'The project lead approved the plan and updated the board.');
    }
    return say('We still need agreement on staffing and the client update.', 'Get both approvals before asking the lead to sign.');
  }
  if (plan.demand > plan.capacity) return say('Thirty is above our Friday capacity of twelve.', 'Try a pilot or propose launching later.');
  if (!state.supports) return say('What makes the workload manageable?', 'Check with Support and explain how staffing covers the workload.');
  if (!state.announces) return say('How will we keep clients informed on Friday?', 'Check the client commitment with Comms and propose a Friday update.');
  return say(state.review ? `We will review on ${state.review}.` : 'Both teams agree with that plan.',
    'Both approvals are in. Ask the lead to sign, or set a review day first.');
}

export function meetingCues(state: MeetingState, target: Target): Cue[] {
  const approval = { label: 'Ask the lead to approve', speech: 'Please confirm the plan.' };
  const review = { label: 'Set a Wednesday review', speech: 'We should review on Wednesday.' };
  if (target === 'lead' && state.supports && state.announces) return state.review ? [approval] : [review, approval];
  const update = { label: 'Promise a Friday update', speech: 'We will send customers a progress update on Friday.' };
  if (target === 'comms') return [update];
  const staffing = state.plan === 'pilot-friday'
    ? { label: 'Explain pilot workload', speech: 'We expect only eight tickets. Friday can handle twelve.' }
    : { label: 'Explain Tuesday staffing', speech: 'On Tuesday extra staff can handle thirty-six tickets.' };
  if (target === 'support' && state.plan !== 'full-friday') return [staffing];
  if (state.supports && state.customer && !state.announces) return [update];
  if (state.plan !== 'full-friday' && !state.supports &&
    (state.plan === 'pilot-friday' ? state.staffing : state.calendar)) return [staffing];
  return [
    { label: 'Suggest a Friday pilot', speech: 'Full launch would bring thirty tickets; however, we could run a small pilot on Friday with only eight tickets.' },
    { label: 'Suggest a full launch on Tuesday', speech: 'Instead, we should launch on Tuesday, when extra staff can handle thirty-six tickets.' },
    update,
  ];
}

export function meetingStars(state: MeetingState): Stars | undefined {
  if (!state.signed) return undefined;
  if (!state.review) return 1;
  return state.compared && !state.usedHint ? 3 : 2;
}
