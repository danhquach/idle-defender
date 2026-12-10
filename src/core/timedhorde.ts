// A timed horde's maths (ID-336, design "Timed hordes"): the clock, the spawn curve, surges, stages,
// the win, arrivals, the live cap and the XP scale. Pure: imports only data and waves, and types.
// `horde.ts` calls it and holds the state-mutating spawn and advance (`spawnTimed`, `advanceClock`).
import { ENEMIES, type EnemyKind, STEP, SWARM, TIMED, type ThemeId } from './data.ts';
import type { HordeState, TimedClock } from './hordetypes.ts';
import {
  type BossSpec,
  baseScale,
  swarmWave,
  themeScale,
  waveCount,
  waveMix,
  waveSize,
  xpToNext,
} from './waves.ts';

/** Fight-time slack for comparing the clock with a boundary (float drift over thousands of steps). */
const EPS = 1e-9;

/** The clock's length: a boss horde's longer. */
export const timedSeconds = (boss: boolean): number =>
  boss ? TIMED.seconds.boss : TIMED.seconds.horde;

/** The last row of a `from`-keyed table at or below `n`. */
function rowFor<T extends { from: number }>(rows: readonly T[], n: number): T {
  let row = rows[0]!;
  for (const r of rows) if (r.from <= n) row = r;
  return row;
}

/** Enemies a second Horde `n`'s budget is built on (today's average). */
const timedRate = (n: number): number => rowFor(TIMED.rate, n).rate;

/** The factor on a horde's enemy HP, flat through the clock (the mean of today's wave factor). */
export const hpMid = (n: number): number => rowFor(TIMED.hpMid, n).x;

/** Every kind's walk factor at effective Horde `n` (part 4): ×1 to `TIMED.speed.from`, then up to the cap. */
export const speedScale = (n: number): number =>
  Math.min(TIMED.speed.cap, 1 + TIMED.speed.step * Math.max(0, n - TIMED.speed.from));

/** A Brute's and a Horror's armour factor (and its minimum's) at effective Horde `n` (part 4). */
export const armourScale = (n: number): number =>
  (1 + TIMED.armour.step) ** Math.max(0, n - TIMED.armour.from);

/** A fight's walk factor: `speedScale` on a timed horde, 1 on the wave path. */
export const walkOf = (s: Pick<HordeState, 'timed' | 'hordeNumber'>): number =>
  s.timed ? speedScale(s.hordeNumber) : 1;

/** A fight's armour factor: `armourScale` on a timed horde, 1 on the wave path. */
export const armourOf = (s: Pick<HordeState, 'timed' | 'hordeNumber'>): number =>
  s.timed ? armourScale(s.hordeNumber) : 1;

/** The plain enemies a horde sends (`N`): `count` is a theme's, 1 on a plain horde. */
export const timedBudget = (n: number, boss: boolean, count = 1): number =>
  Math.round(timedRate(n) * timedSeconds(boss) * count);

/** A plain enemy's HP on the clock: its kind's × `hpMid` × the horde's scale, rounded once. */
export const timedHp = (kind: EnemyKind, n: number, scale: number): number =>
  Math.round(ENEMIES[kind].hp * hpMid(n) * scale);

/** Surges in Horde `n`: none before `SWARM.from`; a boss horde has one more. */
export function surgeCount(n: number, boss: boolean): number {
  if (n < SWARM.from) return 0;
  return rowFor(TIMED.surge.counts, n).n + (boss ? TIMED.surge.boss : 0);
}

const spans = new Map<string, [from: number, to: number][]>();

/** Each surge's [from, to) in seconds: surge i of c ends at `seconds * i / c`. Memoised, as it is read every step. */
export function surgeSpans(seconds: number, surges: number): [from: number, to: number][] {
  const key = `${seconds}:${surges}`;
  const known = spans.get(key);
  if (known) return known;
  const out: [number, number][] = [];
  for (let i = 1; i <= surges; i++) {
    const to = (seconds * i) / surges;
    out.push([to - TIMED.surge.seconds, to]);
  }
  spans.set(key, out);
  return out;
}

export const inSurge = (seconds: number, surges: number, t: number): boolean =>
  surgeSpans(seconds, surges).some(([from, to]) => t >= from - EPS && t < to - EPS);

/**
 * The spawn curve's weight at `t`: the ramp, times the surge's rate inside a surge (ID-366: the
 * last surge's own, `TIMED.surge.last.rate`).
 */
export function shape(seconds: number, surges: number, t: number): number {
  const { lo, hi, peakAt } = TIMED.ramp;
  const ramp = lo + (hi - lo) * Math.min(1, t / (peakAt * seconds));
  if (!inSurge(seconds, surges, t)) return ramp;
  const last = t >= surgeSpans(seconds, surges)[surges - 1]![0] - EPS;
  return ramp * (last ? TIMED.surge.last.rate : TIMED.surge.rate);
}

/** Memo key of a curve's sums: they read both surge rates as well as the clock. */
const curveKey = (seconds: number, surges: number): string =>
  `${seconds}:${surges}:${TIMED.surge.rate}:${TIMED.surge.last.rate}`;

const totals = new Map<string, number>();

/** The curve's weight summed over the clock's steps, so a horde's rate sums to `N`. */
export function shapeTotal(seconds: number, surges: number): number {
  const key = curveKey(seconds, surges);
  const known = totals.get(key);
  if (known !== undefined) return known;
  let sum = 0;
  const steps = Math.round(seconds / STEP);
  for (let k = 0; k < steps; k++) sum += shape(seconds, surges, k * STEP) * STEP;
  totals.set(key, sum);
  return sum;
}

const shares = new Map<string, number>();

/** The share of a horde's enemies sent inside its surges: the curve's weight there over its total. Memoised. */
export function surgeShare(seconds: number, surges: number): number {
  if (surges === 0) return 0;
  const key = curveKey(seconds, surges);
  const known = shares.get(key);
  if (known !== undefined) return known;
  let sum = 0;
  const steps = Math.round(seconds / STEP);
  for (let k = 0; k < steps; k++) {
    const t = k * STEP;
    if (inSurge(seconds, surges, t)) sum += shape(seconds, surges, t) * STEP;
  }
  const share = sum / shapeTotal(seconds, surges);
  shares.set(key, share);
  return share;
}

/** Enemies a second at clock time `t`; 0 once the clock is out. */
export const spawnRate = (c: TimedClock, t: number): number =>
  t >= c.seconds - EPS
    ? 0
    : ((c.rate ?? c.total) * shape(c.seconds, c.surges, t)) / shapeTotal(c.seconds, c.surges);

/** Whole enemies due from now to `window` seconds on (what is owed plus the curve's), at most those unsent. */
export function dueWithin(c: TimedClock, t: number, window: number): number {
  let sum = c.owed;
  const end = Math.min(t + window, c.seconds);
  for (let u = t; u < end - EPS; u += STEP) sum += spawnRate(c, u) * STEP;
  return Math.min(c.total - c.sent, Math.floor(sum + EPS));
}

/** The fight's clock: its own time plus what a debug jump added. */
export const clockOf = (s: Pick<HordeState, 'time' | 'timed'>): number =>
  s.time + (s.timed?.skip ?? 0);

/** Whether the clock has run out (the horde is in overtime). */
export const clockOut = (s: Pick<HordeState, 'time' | 'timed'>): boolean =>
  s.timed !== undefined && clockOf(s) >= s.timed.seconds - EPS;

/** The stage (1-based) at clock time `t`: the clock cut into `stages` equal parts. */
export const stageAt = (seconds: number, stages: number, t: number): number =>
  Math.min(stages, 1 + Math.floor((t * stages) / seconds + EPS));

/** Whole stages survived: all of them once won or in overtime (a loss's XP share). */
export function stagesHeld(
  s: Pick<HordeState, 'time' | 'timed' | 'waveCount' | 'outcome'>,
): number {
  const c = s.timed!;
  if (s.outcome === 'won' || clockOut(s)) return s.waveCount;
  return Math.floor((clockOf(s) * s.waveCount) / c.seconds + EPS);
}

/** Won: the clock out, the field clear (nobody flung and still to land either), every boss come (and so dead). */
export const timedWon = (
  s: Pick<HordeState, 'time' | 'timed' | 'enemies' | 'bosses' | 'flung'>,
): boolean =>
  clockOut(s) && s.enemies.length === 0 && !s.flung?.length && s.bosses.every((b) => b.id !== null);

/** Seconds past the clock's end. */
export const overtimeOf = (s: Pick<HordeState, 'time' | 'timed'>): number =>
  s.timed ? Math.max(0, clockOf(s) - s.timed.seconds) : 0;

/**
 * When a boss or mini-boss comes, in seconds: the last Horror `TIMED.bossAt` in, each earlier one
 * `TIMED.bossGap` before the next (ID-364), the first no sooner than `TIMED.bossFirst` (the gap
 * squeezes evenly where `count` Horrors do not fit); a mini-boss at a share of the clock, the last
 * wave's later than the middle one's. `index` is the boss's place among the `count` a horde brings.
 */
export function arrivalAt(
  b: Pick<BossSpec, 'elite' | 'stage'>,
  lastWave: number,
  seconds: number,
  index = 0,
  count = 1,
): number {
  if (!b.elite) {
    const gap =
      count > 1 ? Math.min(TIMED.bossGap, (TIMED.bossAt - TIMED.bossFirst) / (count - 1)) : 0;
    return TIMED.bossAt - gap * (count - 1 - index);
  }
  return (b.stage >= lastWave ? TIMED.elite.last : TIMED.elite.mid) * seconds;
}

/** Room under the live cap. */
export const capRoom = (s: Pick<HordeState, 'enemies'>): number =>
  Math.max(0, TIMED.liveCap - s.enemies.length);

const meanXp = (mix: [EnemyKind, number][]): number =>
  mix.reduce((sum, [kind, share]) => sum + share * ENEMIES[kind].xp, 0);

/** XP today's waves of Horde `n` pay in all (swarm waves doubled, their mix too). */
function todayXp(n: number): number {
  let xp = 0;
  for (let w = 1; w <= waveCount(n); w++) {
    const swarm = swarmWave(n, w);
    xp += waveSize(n, w, true) * (swarm ? SWARM.size : 1) * meanXp(waveMix(n, swarm));
  }
  return xp;
}

/** Picks a fight at most offers: the cap (6, boss 9). */
const pickCap = (boss: boolean): number => (boss ? TIMED.picks.boss : TIMED.picks.horde);

/** XP that buys `picks` picks from level 1. */
function xpFor(picks: number): number {
  let xp = 0;
  for (let level = 1; level <= picks; level++) xp += xpToNext(level);
  return xp;
}

/** The picks a timed horde aims at: the cap, or fewer where today's plain XP buys fewer. */
export function picksTarget(n: number, boss: boolean): number {
  const today = todayXp(n);
  let picks = 0;
  while (picks < pickCap(boss) && xpFor(picks + 1) <= today + EPS) picks += 1;
  return picks;
}

/**
 * Each plain kill's XP multiplier: the XP the target picks need over the timed horde's
 * expected plain-kill XP. No surge weighting: Runners and Shamblers both pay 1.
 */
export const xpScale = (n: number, boss: boolean): number =>
  Math.min(xpFor(pickCap(boss)), todayXp(n)) / (timedBudget(n, boss) * meanXp(waveMix(n)));

/** Enemies on the field plus those due within `CARD.wire.window` (a wire row's crowd). */
export const wireCrowd = (
  s: Pick<HordeState, 'time' | 'timed' | 'enemies'>,
  window: number,
): number => s.enemies.length + dueWithin(s.timed!, clockOf(s), window);

/** A new horde's clock; a theme multiplies the budget by its `count` and the XP by its own scale. */
export function newClock(n: number, boss: boolean, theme?: ThemeId): TimedClock {
  const scale = theme ? themeScale(theme, n, false) : null;
  return {
    seconds: timedSeconds(boss),
    total: timedBudget(n, boss, scale?.count ?? 1),
    sent: 0,
    owed: 0,
    surges: surgeCount(n, boss),
    xp: xpScale(n, boss) * (scale?.xp ?? 1),
    picks: pickCap(boss),
  };
}

/** HP factor for a Shambler's base scale on the clock; the fight's `hpScale` or the full game's. */
export const timedScale = (s: Pick<HordeState, 'hordeNumber' | 'hpScale'>): number =>
  s.hpScale ?? baseScale(s.hordeNumber);
