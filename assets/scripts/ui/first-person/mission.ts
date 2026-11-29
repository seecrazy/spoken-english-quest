import type { Target } from '../../domain/mission/maps';
import type { MissionSession } from '../../domain/mission/session';
import type { FirstPersonStage } from './stage';

export function refreshMissionStage(view: FirstPersonStage<Target>, session: MissionSession, rejected: boolean): void {
  const world = session.world;
  let objective: Target;
  switch (world.kind) {
    case 'coffee': {
      const ticket = world.ticket;
      const phase = ticket?.phase;
      view.setOrder('pickup', phase === 'claimed' ? 'ready' : phase, ticket?.order.temp === 'iced', 'friend');
      objective = world.edits || rejected || !ticket ? 'counter' : phase === 'carried' ? 'friend' : 'pickup';
      break;
    }
    case 'navigation':
      objective = world.stage === 'landmark' ? 'landmark' : world.stage === 'destination' ? 'destination' : 'guide';
      view.setDoor(world.stage === 'destination' || world.stage === 'done');
      break;
    case 'shopping':
      objective = world.stage === 'bag' ? 'bag' : world.looked ? 'vendor' : 'shelf';
      view.setOrder('bag', world.stage === 'bag' ? 'ready' : world.stage === 'done' ? 'collected' : undefined);
      break;
    case 'meeting':
      objective = !world.staffing ? 'support' : world.plan === 'full-friday' ? 'board'
        : !world.supports ? 'support' : !world.announces ? 'comms' : 'lead';
      break;
  }
  view.setGuidance(session.stars ? undefined : objective);
}
