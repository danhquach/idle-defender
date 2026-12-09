// A skill key's tap or hold (ID-232, ID-291): pressed and let go inside HOLD_MS it uses the skill (arms the
// Airstrike, calls Gunship Run); held for HOLD_MS it toggles that skill's Auto instead, once, and its release
// then does nothing: a completed hold never uses the skill. Pure of the DOM: the app passes what each does.
import { createHold } from './hold.ts';
import type { SkillId } from '../core/data.ts';

export interface SkillKeysOptions {
  /** How long a press is a hold. */
  ms: number;
  /** Toggles `skill`'s Auto; run once a hold completes. */
  toggle(skill: SkillId): void;
  /** Uses `skill` (a tap). */
  use(skill: SkillId): void;
  /** Whether a hold may toggle now (a fight is on, no dialog open). */
  canToggle(): boolean;
  /** The hold ring round `skill`'s button, on or off. */
  ring(skill: SkillId, on: boolean): void;
}

export interface SkillKeys {
  /** A skill key goes down (not a repeat): a press whose release never came is dropped. */
  down(name: string, skill: SkillId): void;
  /** Key `name` goes up; `live` says a fight is on with no dialog (else a tap uses nothing). */
  up(name: string, live: boolean): void;
  /** The window lost focus: the press is dropped. */
  cancel(): void;
}

export function createSkillKeys(o: SkillKeysOptions): SkillKeys {
  let pressed: { name: string; skill: SkillId } | null = null;
  const hold = createHold(o.ms, () => {
    if (!pressed) return;
    o.ring(pressed.skill, false);
    if (o.canToggle()) o.toggle(pressed.skill);
    // Nothing to set: the release that follows is then no tap either.
    else pressed = null;
  });
  return {
    down(name, skill) {
      hold.cancel();
      if (pressed) o.ring(pressed.skill, false);
      pressed = { name, skill };
      hold.down();
      o.ring(skill, true);
    },
    up(name, live) {
      if (!pressed || name !== pressed.name) return;
      const { skill } = pressed;
      pressed = null;
      const how = hold.up();
      o.ring(skill, false);
      if (how !== 'hold' && live) o.use(skill);
    },
    cancel() {
      if (pressed) o.ring(pressed.skill, false);
      pressed = null;
      hold.cancel();
    },
  };
}
