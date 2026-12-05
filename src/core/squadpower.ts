// Squad Power and Recommended Power (ID-098, design §11 Farming): one number for the
// squad's strength, and one for what each horde-only horde asks, so a stuck player can
// see how far short they are. Advice only: it never blocks a start. Pure.
import { INJURY_BAND, POWER, SQUAD_CAP, TIMED } from './data.ts';
import type { GameState } from './game.ts';
import { fitFor, hordeKindHp, squadOf, squadSpec, survivorPower } from './hordeonly.ts';
import { speedScale, timedSeconds } from './timedhorde.ts';
import { MODES, modeBosses, type Mode } from './modes.ts';
import { classOf, fitOfSquad, type Fit } from './traits.ts';

// One survivor's share lives in hordeonly.ts, where "Best squad" (ID-154) ranks by it; so does
// the horde's HP by kind (ID-237), which the Fit pill and the tools read.
export { hordeKindHp, survivorPower };

/** Squad Power (ID-098): every squad survivor's `survivorPower`, summed, rounded. */
export const squadPower = (game: Pick<GameState, 'roster'>): number =>
  Math.round(squadOf(game).reduce((sum, d) => sum + survivorPower(d), 0));

/**
 * The enemy HP horde-only Horde `n` brings on the clock (ID-341): `hordeKindHp`'s sum, so the
 * two can never disagree. `n` is the horde's strength; a higher `mode`'s (ID-218) bosses and HP
 * factor are its own; a squad of `size` above `SQUAD_CAP` meets more (ID-224, `squadHpScale`).
 */
export const hordeHp = (n: number, mode: Mode = 'normal', size: number = SQUAD_CAP): number =>
  hordeKindHp(n, mode, size).reduce((sum, [, hp]) => sum + hp, 0);

/**
 * How well the squad's guns fit horde `local` of the mode being played (ID-237, the next new
 * one by default): its effective power over its Squad Power, as a Good, Fair or Poor band and
 * the classes to add. It measures the trait fit only, never the odds of a win (Squad Power and
 * its bands say that). Null on Normal, and for an empty squad.
 */
export function squadFit(
  game: Pick<GameState, 'mode' | 'modes' | 'hordeNumber' | 'roster' | 'slots'>,
  local?: number,
): Fit | null {
  const ctx = fitFor(game, local);
  if (!ctx) return null;
  return fitOfSquad(
    ctx,
    squadOf(game).map((d) => ({
      power: survivorPower(d),
      cls: classOf(squadSpec(d).loadout.primary),
    })),
  );
}

/**
 * Recommended Power for horde-only Horde `n` (ID-098, ID-102): the dmg/s it asks for, its
 * `hordeHp` over the clock's seconds, × `POWER.rec.timed` (more for a boss horde), fitted so a squad at
 * it wins about half the time with the scripted player's cards and skills, an average build
 * (ID-128; with no cards before; the balance test shows it). `n` is the horde's strength; in a
 * higher `mode` (ID-218) it is the effective horde, with that mode's bosses and HP factor. ID-360: a
 * higher mode's plain horde is asked `TIMED.recPlain` times more (its first ten won 1 to 6 of 20 at
 * the old Recommended); a boss horde's `recBoss` is unchanged. This moves the number only, no fight.
 * `size` is the squad that fights it (`squadSize`): above `SQUAD_CAP` it asks more (ID-224).
 */
export function recommendedPower(
  n: number,
  mode: Mode = 'normal',
  size: number = SQUAD_CAP,
): number {
  const isBoss = modeBosses(mode, n - MODES[mode].offset).some((b) => !b.elite);
  // The clock's own fit (ID-341, `POWER.rec.timed`): HP over the clock, walking faster by horde.
  const rec = POWER.rec.timed;
  const modeFactor = isBoss
    ? rec.boss * MODES[mode].recBoss * TIMED.recBoss[mode]
    : TIMED.recPlain[mode];
  const stage = rec.early[n - 1] ?? rec.late * rec.rise ** (n - rec.early.length);
  return Math.round(
    (stage * modeFactor * rec.k * speedScale(n) * hordeHp(n, mode, size)) / timedSeconds(isBoss),
  );
}

/** How Squad Power stands against a horde's Recommended Power (ID-098). */
export type PowerBand = 'ok' | 'close' | 'short';

/** Green at or above Recommended, amber within `POWER.close` below, red further below. */
export function powerBand(power: number, recommended: number): PowerBand {
  if (power >= recommended) return 'ok';
  return power >= recommended * (1 - POWER.close) ? 'close' : 'short';
}

/** How many survivors a win is likely to cost (ID-155): a rough band, never a %. */
export type InjuryBand = 'few' | 'some' | 'heavy';

/**
 * The injury band for Squad Power `power` against Recommended `recommended` (ID-155): few at
 * or above `INJURY_BAND.few` times it, some at or above `INJURY_BAND.some` times, else heavy.
 * Squad Power counts dmg/s only, so this is a band, measured, and only advice.
 */
export function injuryBand(power: number, recommended: number): InjuryBand {
  if (power >= recommended * INJURY_BAND.few) return 'few';
  return power >= recommended * INJURY_BAND.some ? 'some' : 'heavy';
}
