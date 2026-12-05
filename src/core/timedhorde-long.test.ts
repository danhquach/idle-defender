// ID-366 (#736): the shipping clock of a timed horde, pinned at its values (timedhorde.test.ts runs at the design's
// 60 s / 90 s starting values): 150 s, a boss horde 210 s; Horrors at 47 / 82 / 117 s; the last surge at 3x; the
// clock HP factor read alike by the fight and by Recommended Power; a pick every 25 s.
import { describe, expect, it } from 'vitest';
import { STEP, TIMED } from './data.ts';
import { newGame, type GameState } from './game.ts';
import { recruit } from './camp.ts';
import { hordeKindHp, researchOf, squadHpScale, startSquadHorde, timedTune } from './hordeonly.ts';
import { effHorde, MODES, modeBosses, type Mode } from './modes.ts';
import { hordeHp } from './squadpower.ts';
import {
  surgeSpans,
  arrivalAt,
  newClock,
  picksTarget,
  shape,
  shapeTotal,
  spawnRate,
  surgeCount,
  surgeShare,
  timedBudget,
  timedSeconds,
  xpScale,
} from './timedhorde.ts';

/** A horde-only camp at local Horde `n` of `mode` with two survivors. */
function camp(n: number, mode: Mode = 'normal'): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: n,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(mode === 'normal' ? {} : { mode, modes: { [mode]: n } }),
  };
}

/** The spawn ramp's weight at clock time `t` of a clock `seconds` long. */
const ramp = (t: number, seconds = 210): number =>
  TIMED.ramp.lo + (TIMED.ramp.hi - TIMED.ramp.lo) * Math.min(1, t / (TIMED.ramp.peakAt * seconds));

describe('the longer clock (ID-366)', () => {
  it('is 150 s, a boss horde 210 s, and sends rate x seconds enemies', () => {
    expect(timedSeconds(false)).toBe(150);
    expect(timedSeconds(true)).toBe(210);
    expect(TIMED.seconds).toEqual({ horde: 150, boss: 210 });
    const rows: [number, boolean, number][] = [
      [1, false, 150],
      [5, false, 210],
      [6, false, 270],
      [11, false, 300],
      [10, true, 399],
      [20, true, 441],
      [30, true, 483],
      [35, false, 345],
    ];
    for (const [n, boss, want] of rows) expect(timedBudget(n, boss), `Horde ${n}`).toBe(want);
  });

  it("puts a boss horde's Horrors at 47, 82 and 117 s, the first no sooner than 47 s", () => {
    const horror = { elite: false, stage: 1 };
    expect([0, 1, 2].map((i) => arrivalAt(horror, 6, 210, i, 3))).toEqual([47, 82, 117]);
    expect(arrivalAt(horror, 6, 210, 0, 1)).toBe(117);
    // Four Horrors do not fit 35 s apart: the gap squeezes evenly from 47 to 117.
    const four = [0, 1, 2, 3].map((i) => arrivalAt(horror, 6, 210, i, 4));
    expect(four[0]).toBe(47);
    expect(four[3]).toBe(117);
    expect(four[1]! - four[0]!).toBeCloseTo(70 / 3, 9);
    // A mini-boss keeps its share of the clock: 40% and 75% of 150 s.
    expect(arrivalAt({ elite: true, stage: 1 }, 6, 150)).toBeCloseTo(60, 9);
    expect(arrivalAt({ elite: true, stage: 6 }, 6, 150)).toBeCloseTo(112.5, 9);
  });

  it('offers a pick every 25 s, at most 6 (9 on a boss horde), and fits XP to the same total as before', () => {
    expect(TIMED.picks).toEqual({ horde: 6, boss: 9, every: 25 });
    expect(TIMED.picks.horde * TIMED.picks.every).toBe(timedSeconds(false));
    expect(picksTarget(1, false)).toBe(4);
    expect(picksTarget(5, false)).toBe(6);
    expect(picksTarget(20, true)).toBe(9);
    // The XP a fight's plain kills pay in all is the pick cap's, whatever the clock's length: the product of the
    // multiplier and the budget is the 60 s clock's (Horde 20: 1.299 x 189).
    expect(xpScale(20, true) * timedBudget(20, true)).toBeCloseTo(1.299 * 189, 0);
    expect(xpScale(5, false) * timedBudget(5, false)).toBeCloseTo(1.764 * 84, 0);
  });
});

describe('the last surge (ID-366)', () => {
  it('runs at 3x the curve, the others at 2x, each 6 s and ending at seconds x i / c', () => {
    expect(TIMED.surge.rate).toBe(2);
    expect(TIMED.surge.last.rate).toBe(3);
    expect(TIMED.rush).toBe(1.5);
    expect(surgeSpans(210, 4).map(([from, to]) => [from, to])).toEqual([
      [46.5, 52.5],
      [99, 105],
      [151.5, 157.5],
      [204, 210],
    ]);
    expect(shape(210, 4, 50)).toBeCloseTo(2 * ramp(50), 12);
    expect(shape(210, 4, 100)).toBeCloseTo(2 * ramp(100), 12);
    expect(shape(210, 4, 152)).toBeCloseTo(2 * ramp(152), 12);
    expect(shape(210, 4, 206)).toBeCloseTo(3 * ramp(206), 12);
    expect(shape(210, 4, 120)).toBeCloseTo(ramp(120), 12);
    // A lone surge is the last one.
    expect(shape(150, 1, 147)).toBeCloseTo(3 * ramp(147, 150), 12);
    expect(shape(150, 0, 147)).toBeCloseTo(ramp(147, 150), 12);
  });

  it('keeps the budget summing to N: the curve is normalised, the last surge takes its share of the rest', () => {
    for (const [n, boss, theme] of [
      [5, false, undefined],
      [11, false, undefined],
      [30, true, undefined],
      [35, false, 'stampede'],
    ] as const) {
      const c = newClock(n, boss, theme);
      let sum = 0;
      for (let k = 0; k < Math.round(c.seconds / STEP); k++) sum += spawnRate(c, k * STEP) * STEP;
      expect(Math.abs(sum - c.total), `Horde ${n}`).toBeLessThan(1e-6);
    }
    // At the same weight the last surge sends 3/2 of an earlier surge's rate: 3 x the ramp over 2 x the ramp, each at its own time.
    const c = newClock(30, true);
    expect(spawnRate(c, 206) / spawnRate(c, 154)).toBeCloseTo((3 * ramp(206)) / (2 * ramp(154)), 9);
  });

  it('counts the last surge at its own rate in the surge share, and the memo follows the rates', () => {
    const share = (): number => surgeShare(210, 4);
    // By hand: the curve's weight inside the four surges over its total.
    let inside = 0;
    for (let k = 0; k < Math.round(210 / STEP); k++) {
      const t = k * STEP;
      const w = shape(210, 4, t);
      if (surgeSpans(210, 4).some(([from, to]) => t >= from - 1e-9 && t < to - 1e-9))
        inside += w * STEP;
    }
    expect(share()).toBeCloseTo(inside / shapeTotal(210, 4), 9);
    expect(share()).toBeGreaterThan(0.2);
    expect(share()).toBeLessThan(0.3);
    // Its key holds the last surge's rate: a changed rate is not served the old sums.
    const last = TIMED.surge.last as { rate: number };
    const rate = last.rate;
    const was = share();
    const total = shapeTotal(210, 4);
    try {
      last.rate = 2;
      expect(share()).toBeLessThan(was);
      expect(shapeTotal(210, 4)).toBeLessThan(total);
    } finally {
      last.rate = rate;
    }
    expect(share()).toBe(was);
    expect(shapeTotal(210, 4)).toBe(total);
  });

  it('counts surges as before: 1 from Horde 5, 2 from 11, 3 from 30, a boss horde one more', () => {
    expect([5, 11, 30].map((n) => surgeCount(n, false))).toEqual([1, 2, 3]);
    expect([10, 20, 30].map((n) => surgeCount(n, true))).toEqual([2, 3, 4]);
  });
});

describe('the clock HP factor (ID-366)', () => {
  const clockHp = TIMED.clockHp as { horde: number; boss: number };
  const boss = (mode: Mode, local: number): boolean =>
    modeBosses(mode, local).some((b) => !b.elite);

  it('is 0.6 on a plain horde and 0.85 on a boss horde, read as timedSeconds reads the kind', () => {
    expect(TIMED.clockHp).toEqual({ horde: 0.6, boss: 0.85 });
    const base = (n: number, mode: Mode): number =>
      TIMED.earlyHp[Math.min(n, TIMED.earlyHp.length) - 1]! * TIMED.modeHp[mode];
    expect(timedTune(20, 'normal', 6, true)).toBeCloseTo(base(20, 'normal') * 0.85, 12);
    expect(timedTune(20, 'normal', 6, false)).toBeCloseTo(base(20, 'normal') * 0.6, 12);
    expect(timedTune(20, 'normal')).toBe(timedTune(20, 'normal', 6, false));
  });

  it("is the HP the fight starts at and the HP Recommended Power counts, on a higher mode's boss horde and on an elite-only horde", () => {
    const cases: [Mode, number, boolean][] = [
      ['nightmare', 10, true],
      ['nightmare', 5, false],
      ['hell', 20, true],
      ['hell', 7, false],
      ['normal', 30, true],
      ['normal', 15, false],
    ];
    for (const [mode, local, isBoss] of cases) {
      expect(boss(mode, local), `${mode} ${local} is ${isBoss ? 'a boss' : 'a plain'} horde`).toBe(
        isBoss,
      );
      const eff = effHorde(mode, local);
      const g = camp(local, mode);
      const s = startSquadHorde(g, 1, 0, local);
      const size = s.defenders.length;
      const factor = isBoss ? clockHp.boss : clockHp.horde;
      // The fight: the squad's HP scale, the mode's, the tune (with the clock's factor) and the research ramp.
      expect(s.hpScale, `${mode} ${local}`).toBeCloseTo(
        squadHpScale(eff, size) *
          MODES[mode].hpScale *
          timedTune(eff, mode, size, isBoss) *
          researchOf(eff),
        9,
      );
      // Recommended Power's: its total HP follows the same factor, and only that one (a Horror horde's HP too).
      const asked = hordeHp(eff, mode, size);
      const saved = { ...clockHp };
      try {
        clockHp[isBoss ? 'boss' : 'horde'] = 1;
        const flat = hordeHp(eff, mode, size);
        expect(asked / flat, `${mode} ${local}`).toBeCloseTo(factor, 2);
        // The other kind's factor moves nothing here.
        clockHp[isBoss ? 'horde' : 'boss'] = 0.1;
        expect(hordeHp(eff, mode, size)).toBe(flat);
      } finally {
        clockHp.horde = saved.horde;
        clockHp.boss = saved.boss;
      }
      // The by-kind walk sums to the total, as ever.
      const sum = hordeKindHp(eff, mode, size).reduce((t, [, hp]) => t + hp, 0);
      expect(sum).toBeCloseTo(asked, 6);
    }
  });
});
