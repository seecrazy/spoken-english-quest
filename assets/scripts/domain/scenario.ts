import type { Scene, Variant } from './model';
import type { MissionId } from './mission/maps';
import { SCENARIO_STARTS } from './scenario-starts';

export interface ScenarioBrief {
  situation: string;
  task: string;
  reference?: { label: string; detail: string };
}

const authored: Readonly<Record<string, ScenarioBrief>> = SCENARIO_STARTS;

export function scenarioBrief(scene: Pick<Scene, 'level' | 'title' | 'objective'>, variant: Variant): ScenarioBrief {
  const intro = authored[variant.id];
  if (intro) return intro;

  const dialog = variant.dialog;
  const opening = Array.isArray(dialog) ? dialog[0] : dialog.nodes[dialog.entry];
  const caseFact = opening?.speaker === 'npc'
    ? opening.briefing || opening.line.split('Here is the situation. ')[1] : undefined;
  const plan = typeof variant.followUp === 'object' ? variant.followUp : undefined;
  if (!caseFact || !plan) {
    return { situation: `You are at ${variant.location}, speaking with ${variant.character}.`, task: scene.objective };
  }

  const evidenceReview = scene.title.endsWith(': evidence review');
  const tasks = {
    A1: scene.objective,
    A2: scene.objective,
    B1: `Explain what is happening with ${plan.topic}, say why it matters and agree on a practical next step.`,
    B2: `Take a position on ${plan.topic}. Support it with a fact from the case and say what would make you reconsider.`,
    C1: `Explain your view of ${plan.topic}, respond to a challenge and state when you would change your plan.`,
    C2: evidenceReview
      ? `Assess what the evidence can tell you about ${plan.topic}, propose a check and limit your conclusion to what it can support.`
      : `Use the facts to take a position on ${plan.topic}. Defend a next step and say what would change your conclusion.`,
  };
  return {
    situation: `${caseFact} ${variant.character} wants your view before the next decision.`,
    task: tasks[scene.level],
    reference: { label: evidenceReview ? 'Check to consider' : 'Option to consider', detail: plan.action },
  };
}

export const MISSION_BRIEFS: Readonly<Record<MissionId, ScenarioBrief>> = {
  cafe: {
    situation: 'Avery is waiting outside and asks you to collect a small iced latte. Lily takes orders at the counter.',
    task: 'Order the drink, confirm its details and use the order number to collect the right cup. Bring it to Avery.',
  },
  airport: {
    situation: 'Alex is waiting by the gate and wants a medium hot americano. Morgan works at the airport coffee bar.',
    task: 'Order the drink, use the order number at pickup and check the cup before giving it to Alex.',
  },
  street: {
    situation: 'You are trying to reach the library. Maya can give directions. Check the crossing notice before asking about the route.',
    task: 'Ask for directions, confirm the turn and landmark, then check the landmark and go through the library door.',
  },
  mall: {
    situation: 'You need to leave the mall. Sam is at the information desk, and the corridors branch near the elevator and cinema.',
    task: 'Ask for the exit, confirm the route and check the right landmark on the way out.',
  },
  store: {
    situation: 'You need to buy bottled water. Sam is at the checkout, and the shelf and shopping list show what you need.',
    task: 'Check the item and budget, ask the price, confirm the purchase, pay and collect your order.',
  },
  market: {
    situation: 'You are shopping for apples on a budget. Maya sells them at the stall, and the display lists the available bag sizes.',
    task: 'Check the price and quantity, agree on what fits your budget, pay and collect the apples.',
  },
  meeting: {
    situation: 'Your team must agree how to launch. Priya knows the staffing limits, Avery knows what customers were promised, and Jordan approves the plan.',
    task: 'Compare plans using those facts, agree on staffing and a customer update, set a review date and ask Jordan to sign off.',
  },
};
