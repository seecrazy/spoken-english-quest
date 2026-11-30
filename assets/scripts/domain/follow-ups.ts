import { BASIC_FOLLOW_UPS, FOLLOW_UP_PROMPTS, FOLLOW_UP_RECORDINGS } from './follow-up-prompts';
import type { Level, NpcLine, PlayerLine, Variant } from './model';

type Prompt = keyof typeof FOLLOW_UP_PROMPTS;
type FollowUp = [NpcLine, PlayerLine];
type Answer = { hint: string; example: string; phrases: string[]; context?: string[] };

function basicAnswers(variant: Variant): Partial<Record<Prompt, Answer>> {
  const [example, phrase] = BASIC_FOLLOW_UPS[variant.id];
  const second = variant.id.endsWith('_B');
  return {
    detail: { hint: 'Ask one more question about this conversation.', example, phrases: [phrase] },
    clarify: {
      hint: second ? 'Ask the speaker to speak more slowly.' : 'Ask the speaker to repeat the information.',
      example: second ? 'Could you speak more slowly, please?' : 'Sorry, could you repeat that last part?',
      phrases: second ? ['more slowly', 'a bit slower'] : ['say that again', 'repeat that', 'one more time'],
    },
    confirm: {
      hint: 'Ask the speaker to show you the information in writing.',
      example: 'Could you write that down for me, please?',
      phrases: ['write that down', 'write it down', 'put it in writing'],
    },
    farewell: {
      hint: 'Thank the speaker before you leave.',
      example: second ? 'Thanks for your time. See you later!' : 'Thank you for your help. Have a nice day!',
      phrases: ['thank you', 'thanks', 'i appreciate it'],
    },
  };
}

function advancedAnswers(topic: string, action: string): Partial<Record<Prompt, Answer>> {
  return {
    question: {
      hint: `Ask a specific question about ${topic} before you agree.`,
      example: `Could you tell me who is affected by ${topic} and what they have already tried?`,
      phrases: ['could you tell me', 'could you explain', 'what do we need to know', 'what do we know'],
      context: [topic],
    },
    assumption: {
      hint: `Name one assumption about ${topic} and how to check it.`,
      example: `We are assuming everyone has the same information about ${topic}. I would ask two people involved to explain what they were told.`,
      phrases: ['we are assuming', "we're assuming", 'the assumption is', 'that assumes'],
      context: [topic],
    },
    risk: {
      hint: `Explain one risk of the proposal to ${action}.`,
      example: `One risk is that we ${action} before checking the impact on ${topic}.`,
      phrases: ['one risk is', 'the risk is', 'could go wrong', 'might cause'],
      context: [topic],
    },
    downside: {
      hint: `Say who may be affected by a decision about ${topic} and suggest a safeguard.`,
      example: `People who are less familiar with ${topic} could be left out, so we should give them time to raise concerns.`,
      phrases: ['so we should', 'we can help by', 'to protect them', 'we could help'],
      context: [topic],
    },
    alternative: {
      hint: `Offer a fallback if it is impossible to ${action}.`,
      example: `If we cannot ${action}, we could keep the current arrangement for now and use one small test to learn more about ${topic}.`,
      phrases: ['we could', 'an alternative would be', 'we can try', 'another option is'],
      context: [topic],
    },
    owner: {
      hint: 'Nominate a person or group to take responsibility.',
      example: `The team lead could take responsibility for the next step and report back on ${topic}.`,
      phrases: ['take responsibility', 'should take the lead', 'could take the lead', 'should be responsible'],
    },
    check: {
      hint: `Give a practical way to check whether the plan helps with ${topic}.`,
      example: `We can check the effect on ${topic} by comparing how often the problem occurs before and after the change.`,
      phrases: ['we can check', 'we could check', 'we will know', 'we should measure'],
      context: [topic],
    },
    evidence: {
      hint: `Name evidence that might change your view on ${topic}.`,
      example: `I would change my mind if an independent review of ${topic} found cases that the original evidence missed.`,
      phrases: ['i would change my mind if', "i'd change my mind if", 'would reconsider if', 'evidence that would'],
      context: [topic],
    },
    revise: {
      hint: `State when the group should review its decision about ${topic}.`,
      example: `We should review the decision about ${topic} once the affected people have had time to respond.`,
      phrases: ['we should review', 'we could revisit', 'we should reconsider', 'we will review'],
      context: [topic],
    },
    conclude: {
      hint: `Give a qualified conclusion about ${topic}, using a condition such as Only if.`,
      example: `Only if we record the remaining objections can we draw a firm conclusion about ${topic}.`,
      phrases: ['only if', 'provided that', 'as long as', 'unless', 'were we to'],
      context: [topic],
    },
  };
}

const core: Prompt[] = ['question', 'risk', 'owner', 'check'];
const extended: Prompt[] = ['question', 'assumption', 'risk', 'alternative', 'owner', 'check', 'revise', 'conclude'];
const full: Prompt[] = ['question', 'assumption', 'risk', 'downside', 'alternative', 'owner', 'check', 'evidence', 'revise', 'conclude'];
const voiceAlias: Record<string, string> = { Sam: 'Tom', Alex: 'Tom', Jordan: 'Morgan', Priya: 'Maya' };
const seconds: Record<Level, number> = { A1: 0.65, A2: 0.9, B1: 1.5, B2: 2.3, C1: 2.6, C2: 3 };

export function followUpTurns(variant: Variant): FollowUp[] {
  const config = variant.followUp;
  if (!config) return [];
  const level = variant.id.slice(0, 2) as Level;
  const voice = (voiceAlias[variant.character] ?? variant.character).toLowerCase();
  const profile = level === 'A1' || level === 'A2' || level === 'B1' ? level.toLowerCase() : 'upper';
  const prompts: Prompt[] = config === true
    ? ['detail', 'clarify', ...(variant.rounds === 8 ? ['confirm' as const] : []), 'farewell']
    : variant.rounds === 8 ? core : variant.rounds === 12 ? extended : full;
  const answers = config === true ? basicAnswers(variant) : advancedAnswers(config.topic, config.action);
  return prompts.map((key): FollowUp => {
    const { hint, example, phrases, context } = answers[key]!;
    const expression = { label: hint.replace(/[.?!]$/, ''), any: phrases, followingWords: key === 'conclude' ? 2 : 0 };
    const expect = {
      minSeconds: seconds[level],
      ...(key === 'conclude' && level === 'C2' ? { complexForms: [expression] } : { phrases: [expression] }),
      ...(context ? { structures: [{ label: 'Refer to the current case', any: context }] } : {}),
    };
    return [
      {
        speaker: 'npc', line: FOLLOW_UP_PROMPTS[key], audio: `cue:followup-${profile}-${voice}-${key}`,
        spokenFallback: FOLLOW_UP_RECORDINGS[key], briefing: FOLLOW_UP_PROMPTS[key],
      },
      { speaker: 'player', hint, example, expect },
    ];
  });
}
