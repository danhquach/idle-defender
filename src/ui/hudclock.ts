// A timed horde's player texts (ID-339, design "Timed hordes" parts 1 and 6): the clock line and
// its bar, the squad screen's rule, the result and defeat words. Every function reads a fight that
// has `timed`; the wave path's texts stay where they were (hud.ts, hudbase.ts, hudsquad.ts).
import type { Breach, HordeState } from '../core/hordetypes.ts';
import { clockOf, clockOut, overtimeOf, timedSeconds } from '../core/timedhorde.ts';
import { THEME_NAME } from './text/index.ts';

/** Seconds as a clock: 62 is "1:02". */
export const mmss = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Whole seconds left on the clock (rounded up, so 0:00 shows only once the clock is out); 0 in overtime. */
export const clockLeft = (s: Pick<HordeState, 'time' | 'timed'>): number =>
  Math.max(0, Math.ceil(s.timed!.seconds - clockOf(s) - 1e-9));

/** Enemies standing, and any in the air from a Fling, as the clock line counts them. */
export const fieldCount = (s: Pick<HordeState, 'enemies' | 'flung'>): number =>
  s.enemies.filter((e) => e.hp > 0).length + (s.flung?.length ?? 0);

/**
 * The corner panel's top line: "0:42 · 31 on the field", "Swarm · 0:18 · 31 on the field" while a
 * surge's enemies stand, and in overtime "Clear the field · 3 left" (the warning colour is the
 * caller's). A theme's name leads, as on the wave line. `compact` is the phone shell's, whose
 * corner has about 100 px for the line (the held cards' strip and the level and Power take the
 * rest): "0:42 · 31 left", "Swarm · 0:18", "0:00 · 3 left".
 */
export function clockLine(s: HordeState, swarm: boolean, compact = false): string {
  const lead = s.theme ? `${THEME_NAME[s.theme]} · ` : '';
  const n = fieldCount(s).toLocaleString('en-US');
  if (clockOut(s)) return `${lead}${compact ? '0:00' : 'Clear the field'} · ${n} left`;
  const time = mmss(clockLeft(s));
  if (compact) return `${lead}${swarm ? `Swarm · ${time}` : `${time} · ${n} left`}`;
  return `${lead}${swarm ? 'Swarm · ' : ''}${time} · ${n} on the field`;
}

/** The thin bar under the line: the clock's share used, full in overtime. */
export function clockFill(s: Pick<HordeState, 'time' | 'timed'>): { value: number; max: number } {
  const max = s.timed!.seconds;
  return { value: Math.min(max, Math.max(0, clockOf(s))), max };
}

/** The bar's spoken form. */
export const clockLabel = (s: HordeState): string =>
  clockOut(s) ? 'Clock out: clear the field' : `Clock: ${mmss(clockLeft(s))} left`;

/** The squad screen's rule for the next horde: "Hold for 1:00." or, with bosses, "Hold for 1:30 and kill every boss." */
export const holdLine = (boss: boolean): string =>
  `Hold for ${mmss(timedSeconds(boss))}${boss ? ' and kill every boss' : ''}.`;

/** The horde picker's chip: the clock the horde runs. */
export const clockChip = (boss: boolean): string => `${mmss(timedSeconds(boss))} clock`;

/** Seconds of the clock a fight held: all of it once in overtime or won. */
export const heldSeconds = (s: Pick<HordeState, 'time' | 'timed' | 'outcome'>): number =>
  s.outcome === 'won'
    ? s.timed!.seconds
    : Math.min(s.timed!.seconds, Math.floor(clockOf(s) + 1e-9));

/** A win's first words: "Held 1:00", and "Held 1:00 · cleared in 0:14 more" when overtime ran. */
export function heldLine(s: Pick<HordeState, 'time' | 'timed'>): string {
  const over = Math.round(overtimeOf(s));
  const held = `Held ${mmss(s.timed!.seconds)}`;
  return over > 0 ? `${held} · cleared in ${mmss(over)} more` : held;
}

/**
 * The result chip: "Held 1:00" on a win, "Held 0:42 of 1:00" on a loss during the clock, and
 * "Held 1:00 · fell in overtime" on a loss after it.
 */
export const heldChip = (s: Pick<HordeState, 'time' | 'timed' | 'outcome'>): string =>
  s.outcome === 'won'
    ? `Held ${mmss(s.timed!.seconds)}`
    : clockOut(s)
      ? `Held ${mmss(s.timed!.seconds)} · fell in overtime`
      : `Held ${mmss(heldSeconds(s))} of ${mmss(s.timed!.seconds)}`;

/** Where the defeat screen says they got in: "at 0:42", or "during overtime" once the clock was out. */
export function gotInAt(
  s: Pick<HordeState, 'time' | 'timed'>,
  breach: Pick<Breach, 'time'>,
): string {
  const at = breach.time ?? clockOf(s);
  return at >= s.timed!.seconds - 1e-9 ? 'during overtime' : `at ${mmss(Math.floor(at + 1e-9))}`;
}

/** The XP bar's end: a fight that has had all its picks (`TIMED.picks`) shows no bar that can never open one. */
export const picksDone = (s: Pick<HordeState, 'level' | 'timed'>): boolean =>
  s.timed !== undefined && s.level - 1 >= s.timed.picks;
