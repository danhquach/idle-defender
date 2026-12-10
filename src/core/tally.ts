// Debug mode's damage and kill tally (ID-372): who took how much HP off the enemies and what died,
// kept on the fight only when a debug fight asks for it (`startTally`). Without it every helper
// here is a no-op, so a normal fight, the balance tests and the golden digests never see it. It
// only reads: it draws no RNG and changes no number the simulation uses.
import type { Enemy, HordeState } from './hordetypes.ts';

/** Starts the tally on `s` (debug fights only). */
export function startTally(s: HordeState): void {
  // No prototype: a key such as "constructor" is only a key.
  s.tally = { dealt: Object.create(null) as Record<string, number>, kills: {} };
}

/** `amount` HP taken off an enemy by `by`: a survivor's id, a turret's key, or a source label. */
export function noteDamage(s: HordeState, by: string, amount: number): void {
  const t = s.tally;
  if (!t || !(amount > 0) || by === '__proto__') return;
  t.dealt[by] = (t.dealt[by] ?? 0) + amount;
}

/**
 * Call just before `e`'s HP drops by `amount`: notes what the drop will really remove, never
 * the overkill and nothing from an enemy already at 0.
 */
export function noteHit(s: HordeState, e: Pick<Enemy, 'hp'>, amount: number, by: string): void {
  if (s.tally) noteDamage(s, by, Math.min(Math.max(e.hp, 0), amount));
}

/** One enemy of `kind` killed. */
export function noteKill(s: HordeState, kind: Enemy['kind']): void {
  const t = s.tally;
  if (t) t.kills[kind] = (t.kills[kind] ?? 0) + 1;
}
