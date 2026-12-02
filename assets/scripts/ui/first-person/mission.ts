import { alternateCup, COFFEE } from '../../domain/mission/coffee';
import { meetingDecision } from '../../domain/mission/meeting';
import { navigationRoute } from '../../domain/mission/navigation';
import type { CoffeeId, Target } from '../../domain/mission/maps';
import type { MissionSession } from '../../domain/mission/session';
import type { ObjectId } from '../../domain/mission/world-props';
import type { FirstPersonStage } from './stage';

export function refreshMissionStage(view: FirstPersonStage<Target | ObjectId>, session: MissionSession, rejected: boolean): void {
  const world = session.world;
  let objective: Target;
  switch (world.kind) {
    case 'coffee': {
      const ticket = world.ticket;
      const phase = ticket?.phase;
      const order = ticket && world.otherCup ? alternateCup(ticket.order) : ticket?.order;
      view.setOrder('pickup', phase === 'claimed' ? 'ready' : phase, order?.temp === 'iced', 'friend');
      view.setObjectState('object:queue', { light: phase === 'ready' || phase === 'claimed' });
      const expected = ticket?.order ?? COFFEE[session.id as CoffeeId].goal;
      view.setObjectState('object:other-cup', { shown: !world.otherCup, iced: alternateCup(expected).temp === 'iced' });
      objective = world.edits || world.otherCup || rejected || !ticket ? 'counter' : phase === 'carried' ? 'friend' : 'pickup';
      break;
    }
    case 'navigation':
      objective = world.stage === 'landmark' ? navigationRoute(world).target : world.stage === 'destination' ? 'destination'
        : world.works?.seen === false ? 'roadworks' : 'guide';
      view.setDoor(world.stage === 'done');
      break;
    case 'shopping':
      objective = world.stage === 'bag' ? 'bag' : world.looked ? 'vendor' : 'shelf';
      view.setOrder('bag', world.stage === 'bag' ? 'ready' : world.stage === 'done' ? 'collected' : undefined);
      break;
    case 'meeting':
      view.setDecisionBoard(meetingDecision(world));
      objective = !world.staffing ? 'support' : world.plan === 'full-friday' ? 'board'
        : !world.supports ? world.plan === 'full-tuesday' && !world.calendar ? 'lead' : 'support' : !world.announces ? 'comms' : 'lead';
      break;
  }
  view.setGuidance(session.stars ? undefined : objective);
}
