import type { Camera, Node } from 'cc';
import { fieldPlan } from '../../domain/mission/field';
import type { FieldTarget } from '../../domain/mission/field';
import type { SpeechFrame } from '../../domain/mission/performance';
import type { Settings } from '../../domain/progress';
import { fieldObjects } from '../../domain/mission/world-props';
import type { ObjectId } from '../../domain/mission/world-props';
import { FirstPersonStage } from './stage';

export const FIELD_VIEW_TOP = 199;
export const FIELD_VIEW_HEIGHT = 695;

export class FirstPersonField {
  readonly plan;
  private readonly stage: FirstPersonStage<FieldTarget | ObjectId>;

  constructor(parent: Node, camera: Camera, theme: string, variant: string, actor: string,
    settings: Settings, reduced: boolean, canWalk: () => boolean, interact: (target: FieldTarget) => void,
    context: () => { objective: string; detail?: string; hint?: string; topic?: string; next?: string; advanced: boolean }) {
    this.plan = fieldPlan(theme, variant);
    const props = fieldObjects(theme, this.plan, variant);
    const host = this.plan.spots.find(({ id }) => id === 'speak');
    this.stage = new FirstPersonStage<FieldTarget | ObjectId>(parent, {
      uiCamera: camera, grid: this.plan, start: this.plan.start, face: host, theme, top: FIELD_VIEW_TOP, height: FIELD_VIEW_HEIGHT,
      reduced, sensitivity: settings.lookSensitivity ?? 'normal', sound: settings.sound,
      canWalk, moved: () => {}, interact: (spot) => { if (!spot.prop) interact(spot.id as FieldTarget); }, guideList: true,
      exploration: { scope: variant, read: (prop) => {
        const current = context();
        if (prop.task === 'objective') {
          return { title: prop.title, lines: [current.objective], phrase: current.hint ?? prop.phrase };
        }
        if (prop.task === 'evidence') {
          const facts = [current.detail || current.topic || current.objective];
          if (current.advanced && current.next) facts.push(`Possible next step · ${current.next}`);
          return { title: prop.title, lines: facts, phrase: current.advanced ?
            'The evidence suggests … However, we should also consider …' : current.hint ?? prop.phrase };
        }
        return { title: prop.title, lines: [prop.fact ?? ''], phrase: prop.phrase };
      } },
      spots: [...this.plan.spots.map((spot) => ({
        ...spot, label: spot.id === 'brief' ? this.plan.brief : actor,
        actor: spot.id === 'speak' ? actor : undefined,
        counterOffset: spot.id === 'speak' && this.plan.style === 'counter' ? 1.81 : undefined,
      })), ...props.map((prop) => ({ ...prop, label: prop.title, prop }))],
    });
    this.stage.setGuidance('speak');
  }

  update(dt: number, engaged: boolean, voice: SpeechFrame | undefined, busy: boolean): void {
    this.stage.update(dt, { target: engaged ? 'speak' : undefined, voice, busy });
  }
  suspend(): void { this.stage.suspend(); }
  dispose(): void { this.stage.dispose(); }
}
