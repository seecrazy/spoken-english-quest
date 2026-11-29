import type { Camera, Node } from 'cc';
import { fieldPlan } from '../../domain/mission/field';
import type { FieldTarget } from '../../domain/mission/field';
import type { SpeechFrame } from '../../domain/mission/performance';
import type { Settings } from '../../domain/progress';
import { FirstPersonStage } from './stage';

export class FirstPersonField {
  readonly plan;
  private readonly stage: FirstPersonStage<FieldTarget>;

  constructor(parent: Node, camera: Camera, theme: string, variant: string, actor: string,
    settings: Settings, reduced: boolean, canWalk: () => boolean, interact: (target: FieldTarget) => void) {
    this.plan = fieldPlan(theme, variant);
    this.stage = new FirstPersonStage(parent, {
      uiCamera: camera, grid: this.plan, start: this.plan.start, theme, top: 199, height: 625,
      reduced, sensitivity: settings.lookSensitivity ?? 'normal', sound: settings.sound,
      canWalk, moved: () => {}, interact: (spot) => interact(spot.id),
      spots: this.plan.spots.map((spot) => ({
        ...spot, label: spot.id === 'brief' ? this.plan.brief : spot.id === 'deliver' ? this.plan.deliver : actor,
        actor: spot.id === 'speak' ? actor : undefined,
        counterOffset: spot.id === 'speak' && this.plan.style === 'counter' ? 1.81 : undefined,
      })),
    });
    this.setGoal('brief');
  }

  setGoal(id: FieldTarget): void { this.stage.setGuidance(id); }
  complete(): void { this.stage.setOrder(undefined, 'collected'); }
  update(dt: number, engaged: boolean, voice: SpeechFrame | undefined, busy: boolean): void {
    this.stage.update(dt, { target: engaged ? 'speak' : undefined, voice, busy });
  }
  suspend(): void { this.stage.suspend(); }
  dispose(): void { this.stage.dispose(); }
}
