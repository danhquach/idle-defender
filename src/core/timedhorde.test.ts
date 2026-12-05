// ID-336: timed hordes, core (design "Timed hordes" parts 1-3, 6, 8): a horde is a clock and one spawn curve.
import { describe, expect, it } from 'vitest';
import { chooseCard, levelUp, rarityOdds, rollOffer, skipOffer, UPGRADES } from './cards.ts';
import { jumpToZero } from './debug.ts';
import { CARD, ENEMIES, WALL, FALL_WARNING, STEP, SWARM, TIMED } from './data.ts';
import { breach } from './hordefield.ts';
import { newHorde, tick, tickInPlace, wireMax } from './horde.ts';
import { startSquadHorde, squadXpGains } from './hordeonly.ts';
import type { HordeSetup, HordeState } from './hordetypes.ts';
import { repairsLock, repairsState } from './skills.ts';
import { focusToxicBoss, summarise } from './sim.ts';
import { enemy, horror, setup } from './testing.ts';
import {
  arrivalAt,
  capRoom,
  clockOf,
  clockOut,
  dueWithin,
  hpMid,
  inSurge,
  newClock,
  overtimeOf,
  picksTarget,
  shape,
  shapeTotal,
  spawnRate,
  stageAt,
  stagesHeld,
  surgeCount,
  surgeSpans,
  timedBudget,
  timedHp,
  timedSeconds,
  wireCrowd,
  xpScale,
} from './timedhorde.ts';
import { rngFrom } from './rng.ts';

import { enemyHp, themeScale, waveCount, xpToNext } from './waves.ts';
import { squadAt } from './balance/shared.ts';

// ID-341 moved the shipping ramp's peak to 0.8 of the clock (`TIMED.ramp.peakAt`) and the Horror's
// arrival to 50 s (`TIMED.bossAt`), both in data.ts. These tests pin the curve's maths at the
// design's starting values (peak at the end, mean 1; a Horror at 30 s), so the file runs at
// peakAt 1 and bossAt 30; the file is its own module graph, so nothing else sees it.
(TIMED.ramp as { peakAt: number }).peakAt = 1;
(TIMED as { bossAt: number }).bossAt = 30;
// ID-364 staggers a boss horde's Horrors (`TIMED.bossGap`); these tests meet them together, as before.
(TIMED as { bossGap: number }).bossGap = 0;
// ID-366 lengthened the clock (150 s, boss 210 s), slowed the rush to 1.5 and put the last surge at 3x; the
// maths here is pinned at the design's 60 s / 90 s clock, rush 2 and one surge rate, with no clock HP factor.
// The shipping values are pinned in timedhorde-long.test.ts.
Object.assign(TIMED.seconds, { horde: 60, boss: 90 });
Object.assign(TIMED.surge.last, { rate: 2 });
Object.assign(TIMED.clockHp, { horde: 1, boss: 1 });
(TIMED as { rush: number }).rush = 2;
(TIMED as { bossFirst: number }).bossFirst = 20;

/** A timed Horde `n` under the harder rules; the first defender never fires and cannot fall. */
function timedFight(n = 1, over: Partial<HordeSetup> = {}, seed = 1): HordeState {
  const s = newHorde(seed, { ...setup(), hordeNumber: n, harder: true, ...over });
  s.defenders[0]!.nextShotAt = 1e9;
  Object.assign(s.defenders[0]!, { hp: 1e9, maxHp: 1e9 });
  return s;
}
/** `s` stepped for `seconds` in place. */
const run = (s: HordeState, seconds: number): HordeState => tickInPlace(s, seconds);
/** The plain enemies on the field (no boss, no mini-boss). */
const plain = (s: HordeState): number[] =>
  s.enemies.filter((e) => !e.horror && !e.elite).map((e) => e.id);
/** Steps `s` to the end of its clock, counting every plain enemy id it ever shows (its own tally). */
function tally(s: HordeState, mid?: (s: HordeState) => void): Set<number> {
  const seen = new Set<number>();
  const steps = Math.round(s.timed!.seconds / STEP) + 2;
  for (let i = 0; i < steps; i++) {
    run(s, STEP);
    for (const id of plain(s)) seen.add(id);
    if (mid && i === Math.round(steps / 2)) mid(s);
  }
  return seen;
}

describe('a squad fight (ID-336, ID-343)', () => {
  it('has timed state and boss arrival times', () => {
    for (const n of [1, 5, 10]) {
      const s = startSquadHorde(squadAt(n, 1), 3, 0, n);
      expect(s.timed).toBeDefined();
      expect(s.bosses.every((b) => b.at !== undefined)).toBe(true);
    }
    expect(startSquadHorde(squadAt(5, 1), 3, 0, 5).timed?.total).toBe(84);
  });
});

describe('the budget, the curve and the surges', () => {
  it('sends `rate x seconds` enemies, per the design table', () => {
    const rows: [number, boolean, number][] = [
      [1, false, 60],
      [4, false, 60],
      [5, false, 84],
      [6, false, 108],
      [7, false, 114],
      [10, true, 171],
      [11, false, 120],
      [19, false, 120],
      [20, true, 189],
      [29, false, 126],
      [30, true, 207],
      [35, false, 138],
    ];
    for (const [n, boss, want] of rows) expect(timedBudget(n, boss), `Horde ${n}`).toBe(want);
    expect(timedSeconds(false)).toBe(60);
    expect(timedSeconds(true)).toBe(90);
    // A Stampede's 138 x 1.6 = 220.8.
    expect(timedBudget(35, false, themeScale('stampede', 35, false).count)).toBe(221);
  });

  it('keeps flat HP by horde: the table rows and a Shambler on the clock', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 40].map(hpMid)).toEqual([
      1.28, 1.28, 1.36, 1.36, 1.52, 1.52, 1.6, 1.6, 1.71, 1.71, 1.8, 1.8,
    ]);
    expect(timedHp('shambler', 1, 1)).toBe(26);
    expect(timedHp('shambler', 11, 3)).toBe(Math.round(20 * 1.8 * 3));
  });

  it('puts surges per the design: 1 from Horde 5, 2 from 11, 3 from 30, a boss horde one more', () => {
    expect(SWARM.from).toBe(TIMED.surge.counts[0]!.from);
    const got = [1, 4, 5, 10, 11, 29, 30, 50].map((n) => surgeCount(n, false));
    expect(got).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([10, 20, 30].map((n) => surgeCount(n, true))).toEqual([2, 3, 4]);
    expect(surgeCount(1, true)).toBe(0);
  });

  it('ends surge i of c at seconds x i / c, the last with the clock', () => {
    expect(surgeSpans(60, 1)).toEqual([[54, 60]]);
    expect(surgeSpans(60, 2)).toEqual([
      [24, 30],
      [54, 60],
    ]);
    expect(surgeSpans(90, 4).map(([, to]) => to)).toEqual([22.5, 45, 67.5, 90]);
    expect(inSurge(60, 1, 53.9)).toBe(false);
    expect(inSurge(60, 1, 54)).toBe(true);
    expect(inSurge(60, 1, 60)).toBe(false);
  });

  it('has the rate at 0 s and at the end of the curve', () => {
    const one = newClock(1, false);
    expect(spawnRate(one, 0)).toBeCloseTo(0.5, 2);
    expect(spawnRate(one, 60 - STEP)).toBeCloseTo(1.5, 2);
    // Horde 35 (138, 3 surges): 0.861 a second at the start, 2.41 just before the last surge, about 5 inside it.
    const c = newClock(35, false);
    expect(c.total).toBe(138);
    expect(spawnRate(c, 0)).toBeCloseTo(0.86, 2);
    expect(spawnRate(c, 53.9)).toBeCloseTo(2.41, 2);
    expect(spawnRate(c, 59)).toBeGreaterThan(4.9);
    expect(spawnRate(c, 59)).toBeLessThan(5.3);
    // Horde 30 is a boss horde: 207 over 90 s, 0.89 at the start, 2.55 before the last surge.
    const boss = newClock(30, true);
    expect(boss.total).toBe(207);
    expect(spawnRate(boss, 0)).toBeCloseTo(0.89, 2);
    expect(spawnRate(boss, 83.9)).toBeCloseTo(2.55, 2);
    expect(spawnRate(boss, 89)).toBeGreaterThan(4.9);
    expect(spawnRate(boss, 90)).toBe(0);
  });

  it('sums the rate over the clock to N', () => {
    for (const [n, boss] of [
      [1, false],
      [5, false],
      [11, false],
      [30, true],
      [35, false],
    ] as const) {
      const c = newClock(n, boss, n === 35 ? 'stampede' : undefined);
      let sum = 0;
      for (let k = 0; k < Math.round(c.seconds / STEP); k++) sum += spawnRate(c, k * STEP) * STEP;
      expect(Math.abs(sum - c.total), `Horde ${n}`).toBeLessThan(1e-6);
    }
    expect(shapeTotal(60, 0)).toBeCloseTo(60, 1);
    expect(shape(60, 0, 0)).toBe(0.5);
  });

  it('counts what is due in a window, never more than is unsent', () => {
    const c = newClock(11, false);
    expect(dueWithin(c, 0, 0)).toBe(0);
    expect(dueWithin(c, 0, 15)).toBeGreaterThan(10);
    c.sent = c.total - 2;
    expect(dueWithin(c, 0, 15)).toBe(2);
  });
});

describe('the XP scale and the picks', () => {
  it('pins xpScale and the target per design', () => {
    expect(xpScale(1, false)).toBeCloseTo(1.333, 3);
    expect(xpScale(5, false)).toBeCloseTo(1.764, 3);
    expect(xpScale(11, false)).toBeCloseTo(0.679, 3);
    expect(xpScale(30, true)).toBeCloseTo(1.186, 3);
    expect(xpScale(20, true)).toBeCloseTo(1.299, 3);
    expect(picksTarget(1, false)).toBe(4);
    expect(picksTarget(5, false)).toBe(6);
    expect(picksTarget(20, true)).toBe(9);
  });

  it('carries one multiplier for a themed horde, paid through xpCarry', () => {
    const s = timedFight(35, { theme: 'stampede' });
    const t = themeScale('stampede', 35, false);
    // No pick opens mid-count, so every point of XP paid is on `xp`.
    s.timed!.picks = 0;
    expect(s.timed!.xp).toBeCloseTo(xpScale(35, false) * t.xp, 12);
    expect(s.timed!.total).toBe(221);
    // 20 plain kills pay the floor of 20 x the owed XP, the fraction carried.
    let paid = 0;
    for (let i = 0; i < 20; i++) {
      const e = enemy(s, { kind: 'shambler', hp: 0, wave: 1 });
      const before = s.xp;
      tickInPlace(s, STEP);
      paid += s.xp - before;
      expect(s.enemies.includes(e)).toBe(false);
    }
    expect(paid).toBe(Math.floor(20 * ENEMIES.shambler.xp * s.timed!.xp + 1e-9));
  });

  it("pays a boss, a mini-boss and a brood Shambler their kind's XP", () => {
    const s = timedFight(5);
    s.timed!.picks = 0;
    const before = s.xp;
    horror(s, 'regen', { hp: 0, wave: 1 });
    enemy(s, { kind: 'brute', hp: 0, elite: true, wave: 1 });
    enemy(s, { kind: 'shambler', hp: 0 });
    tickInPlace(s, STEP);
    expect(s.xp - before).toBe(ENEMIES.horror.xp + ENEMIES.brute.xp + ENEMIES.shambler.xp);
  });

  it('offers at most timed.picks picks in all: chooseCard and skipOffer both stop at the cap', () => {
    // The cap enforces the total (6, boss 9), not a sliding 10 s window.
    const s = timedFight(1);
    s.level = s.timed!.picks + 1;
    s.xp = 1e6;
    levelUp(s, rngFrom(s.rng));
    expect(s.offer).toBeNull();
    expect(s.xp).toBe(1e6);
    // The last pick opens with two levels of XP banked; taking or skipping it opens no more.
    const last = (): HordeState => {
      const t = timedFight(1);
      t.level = t.timed!.picks;
      t.xp = 1e6;
      levelUp(t, rngFrom(t.rng));
      expect(t.offer).not.toBeNull();
      return t;
    };
    const taken = chooseCard(last(), 0);
    expect(taken.level).toBe(taken.timed!.picks + 1);
    expect(taken.offer).toBeNull();
    expect(taken.xp).toBeGreaterThan(xpToNext(taken.level));
    const skipped = skipOffer(last());
    expect(skipped.offer).toBeNull();
    expect(skipped.xp).toBeGreaterThan(xpToNext(skipped.level));
  });
});

describe('exact N and the spawn ledger', () => {
  it('sends exactly N plain enemies on a plain horde (Horde 11)', () => {
    const s = timedFight(11);
    const seen = tally(s);
    expect(s.timed!.total).toBe(120);
    expect(seen.size).toBe(120);
    expect(s.timed!.sent).toBe(120);
    expect(s.timed!.dropped).toBeUndefined();
    expect(s.toSpawn).toBe(0);
  });

  it('sends exactly 221 in a Stampede at Horde 35', () => {
    const s = timedFight(35, { theme: 'stampede' });
    const seen = tally(s);
    expect(seen.size).toBe(221);
    expect(s.timed!.sent).toBe(221);
    expect(s.timed!.dropped).toBeUndefined();
  });

  it('still sends N when float drift leaves the ledger short: the last step sends the rest', () => {
    const s = timedFight(11);
    const seen = tally(s, (m) => {
      m.timed!.owed -= 1e-6;
    });
    expect(seen.size).toBe(120);
    expect(s.timed!.sent).toBe(120);
    const hole = timedFight(11);
    const seen2 = tally(hole, (m) => {
      // The ledger loses everything it owed mid-fight.
      m.timed!.owed = 0;
    });
    expect(seen2.size).toBe(120);
  });

  it('is the same fight on the same seed, another on another seed', () => {
    const a = run(timedFight(5, {}, 7), 20);
    const b = run(timedFight(5, {}, 7), 20);
    const c = run(timedFight(5, {}, 8), 20);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it('puts flat timed HP and the stage on a plain enemy', () => {
    const s = timedFight(1);
    run(s, 4);
    expect(s.enemies.length).toBeGreaterThan(0);
    for (const e of s.enemies) {
      expect(e.hp).toBe(timedHp(e.kind, 1, 1));
      expect(e.wave).toBe(1);
    }
  });

  it('stops the clock in a pick: nothing moves while an offer is open', () => {
    const s = run(timedFight(5), 10);
    s.offer = [{ kind: 'upgrade', id: 'sharpshooter' }];
    const { time, timed } = s;
    const before = JSON.stringify({ time, sent: timed!.sent, owed: timed!.owed });
    const after = tick(s, 5);
    expect(
      JSON.stringify({ time: after.time, sent: after.timed!.sent, owed: after.timed!.owed }),
    ).toBe(before);
  });

  it('a pick open as the clock ends: the clock waits, then N were sent and overtime follows', () => {
    const s = timedFight(1);
    run(s, 59);
    const seen = new Set<number>(plain(s));
    s.xp = xpToNext(s.level);
    // The next step banks a level: a pick opens on a spawning step.
    run(s, STEP);
    for (const id of plain(s)) seen.add(id);
    expect(s.offer).not.toBeNull();
    const t = s.time;
    const sent = s.timed!.sent;
    const held = tick(s, 5);
    expect(held.time).toBe(t);
    expect(held.timed!.sent).toBe(sent);
    let next = chooseCard(held, 0);
    for (let i = 0; i < 40 && !clockOut(next); i++) {
      next = tickInPlace(next, STEP);
      for (const id of plain(next)) seen.add(id);
    }
    next = tickInPlace(next, STEP);
    for (const id of plain(next)) seen.add(id);
    expect(next.timed!.sent).toBe(next.timed!.total);
    expect(next.timed!.dropped).toBeUndefined();
    expect(seen.size).toBe(next.timed!.total);
    expect(next.level - 1).toBeLessThanOrEqual(next.timed!.picks);
    expect(clockOut(next)).toBe(true);
  });
});

describe('the live cap', () => {
  const park = (s: HordeState, n: number): void => {
    for (let i = 0; i < n; i++) {
      enemy(s, { x: 1500, y: 20 + (i % 600), hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9, wave: 1 });
    }
  };

  it('defers a spawn at the cap and sends it when room opens', () => {
    const s = timedFight(11);
    park(s, 300);
    expect(capRoom(s)).toBe(0);
    run(s, 20);
    expect(s.timed!.sent).toBe(0);
    expect(s.timed!.owed).toBeGreaterThan(10);
    s.enemies.splice(0, 10);
    run(s, STEP);
    expect(s.timed!.sent).toBe(10);
    expect(s.enemies.length).toBe(300);
  });

  it('drops what is unsent at the clock end, still brings its mini-boss, and wins only with it dead', () => {
    // Horde 4 brings its preview mini-boss at 75% of the clock.
    const s = timedFight(4);
    s.timed!.picks = 0;
    park(s, 300);
    s.timed!.skip = 40;
    run(s, 5);
    expect(s.bosses[0]!.id).toBeNull();
    s.timed!.skip = 58;
    run(s, 4);
    expect(clockOut(s)).toBe(true);
    expect(s.timed!.dropped).toBe(s.timed!.total);
    expect(s.toSpawn).toBe(0);
    const boss = s.bosses[0]!;
    expect(boss.id).not.toBeNull();
    // Field cleared but the mini-boss: still fighting.
    for (const e of s.enemies) if (e.id !== boss.id) e.hp = 0;
    run(s, STEP);
    expect(s.outcome).toBe('fighting');
    for (const e of s.enemies) e.hp = 0;
    run(s, STEP);
    expect(s.outcome).toBe('won');
  });
});

describe('win, loss and overtime', () => {
  it('is not won on an empty field before the clock ends', () => {
    const s = timedFight(1);
    s.timed!.sent = s.timed!.total;
    run(s, 40);
    expect(s.outcome).toBe('fighting');
  });

  it('is won the step the field is clear once the clock is out, and not before', () => {
    const s = timedFight(1);
    s.timed!.skip = 62;
    s.timed!.sent = s.timed!.total;
    const e = enemy(s, { x: 1500, hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9, wave: 1 });
    run(s, 2);
    expect(s.outcome).toBe('fighting');
    e.hp = 0;
    run(s, STEP);
    expect(s.outcome).toBe('won');
  });

  it('on a boss horde needs every boss come and dead, even with an empty field after 0:30', () => {
    const s = timedFight(10);
    expect(s.timed!.seconds).toBe(90);
    expect(s.bosses.every((b) => b.at === 30)).toBe(true);
    // Jumped to 0:00 before 0:30 (the real arrival time): no boss has come, the field is empty.
    const jumped = jumpToZero(s);
    if (!jumped.ok) throw new Error(jumped.reason);
    const sim = jumped.state;
    sim.timed!.sent = sim.timed!.total;
    expect(sim.bosses.every((b) => b.id === null)).toBe(true);
    run(sim, STEP);
    // The next step brings every boss, and the fight stays on until they die.
    expect(sim.bosses.every((b) => b.id !== null)).toBe(true);
    expect(sim.outcome).toBe('fighting');
    run(sim, 2);
    expect(sim.outcome).toBe('fighting');
    for (const e of sim.enemies) e.hp = 0;
    run(sim, STEP);
    expect(sim.outcome).toBe('won');
  });

  it('wins before it loses: an empty field at the clock end with the fall nearly due', () => {
    const s = timedFight(1);
    s.timed!.skip = 62;
    s.timed!.sent = s.timed!.total;
    s.fallingFor = FALL_WARNING - STEP / 2;
    run(s, STEP);
    expect(s.outcome).toBe('won');
  });

  it('winning offers no pick: the XP stays banked', () => {
    const s = timedFight(1);
    s.timed!.skip = 62;
    s.timed!.sent = s.timed!.total;
    s.xp = 1e6;
    run(s, STEP);
    expect(s.outcome).toBe('won');
    expect(s.offer).toBeNull();
    expect(s.xp).toBe(1e6);
  });

  const camped = (): HordeState => {
    const s = timedFight(1);
    s.defenders[0]!.hp = 0;
    s.defenders[0]!.maxHp = 1;
    enemy(s, { x: 20, inCamp: true, hp: 1e9, maxHp: 1e9, wave: 1 });
    return s;
  };

  it('is lost the same way during the clock and in overtime, a boss alive or not', () => {
    const during = camped();
    for (let i = 0; i < 40 * 30 && during.outcome === 'fighting'; i++) run(during, STEP);
    expect(during.outcome).toBe('lost');
    expect(clockOut(during)).toBe(false);
    const over = camped();
    over.timed!.skip = 62;
    for (let i = 0; i < 40 * 30 && over.outcome === 'fighting'; i++) run(over, STEP);
    expect(over.outcome).toBe('lost');
    const boss = camped();
    boss.timed!.skip = 62;
    enemy(boss, { kind: 'horror', x: 1500, hp: 1e9, maxHp: 1e9, stunnedUntil: 1e9, wave: 1 });
    for (let i = 0; i < 40 * 30 && boss.outcome === 'fighting'; i++) run(boss, STEP);
    expect(boss.outcome).toBe('lost');
    expect(overtimeOf(boss)).toBeGreaterThan(0);
  });
});

describe('arrivals and boss HP', () => {
  it('puts a Horror 30 s in and a mini-boss at 40% or 75% of the clock', () => {
    const at = (n: number): number[] => timedFight(n).bosses.map((b) => b.at!);
    expect(at(4)).toEqual([0.75 * 60]);
    expect(at(5)).toEqual([0.4 * 60]);
    expect(at(11)).toEqual([0.4 * 60, 0.75 * 60]);
    expect(at(20)).toEqual([30, 30]);
  });

  it.each([4, 5, 11, 20])('gives a boss or elite its stage HP in Horde %i', (n) => {
    const timed = timedFight(n);
    timed.timed!.skip = 100;
    run(timed, STEP);
    expect(timed.bosses.every((b) => b.id !== null)).toBe(true);
    for (const [i, b] of timed.bosses.entries()) {
      const now = timed.enemies.find((e) => e.horror?.boss === i)!;
      const stageHp = enemyHp(b.kind, n, b.stage, timed.hpScale) * (b.elite ? 1 : TIMED.bossHp);
      expect(now.maxHp, `boss ${i}`).toBe(Math.round(stageHp * b.hp));
      expect(now.hp).toBe(now.maxHp);
    }
  });
});

describe('stages, rarity, loss share', () => {
  it('holds the stage in wave: stage 1 first, the last in overtime', () => {
    expect(stageAt(60, 10, 0)).toBe(1);
    expect(stageAt(60, 10, 5.99)).toBe(1);
    expect(stageAt(60, 10, 6)).toBe(2);
    expect(stageAt(60, 10, 59.9)).toBe(10);
    expect(stageAt(60, 10, 500)).toBe(10);
    const s = timedFight(11);
    expect(s.wave).toBe(1);
    expect(s.waveCount).toBe(10);
    run(s, 30);
    expect(s.wave).toBe(6);
    s.timed!.skip = 100;
    run(s, STEP);
    expect(s.wave).toBe(10);
  });

  it('rolls offers by the stage: stage 6 of Horde 11 has stage 6 odds, not stage 1', () => {
    const share = (s: HordeState): number => {
      let common = 0;
      let all = 0;
      for (let i = 1; i <= 400; i++) {
        for (const c of rollOffer(rngFrom({ s: i }), s)) {
          if (c.kind !== 'upgrade') continue;
          all += 1;
          if (UPGRADES[c.id].rarity === 'common') common += 1;
        }
      }
      return common / all;
    };
    const s1 = timedFight(11);
    const s6 = timedFight(11);
    run(s6, 30);
    expect(s6.wave).toBe(6);
    expect(rarityOdds(6).common).toBeLessThan(rarityOdds(1).common);
    // The commons' share falls with the stage, as the odds say.
    expect(share(s6)).toBeLessThan(share(s1));
    // Horde 1 tops out at stage 5's odds.
    expect(timedFight(1).waveCount).toBe(waveCount(1));
  });

  it('a jump at stage 2 then a win holds every stage, in the state and the sim report', () => {
    const s = timedFight(11);
    run(s, 8);
    expect(s.wave).toBe(2);
    const jumped = jumpToZero(s);
    if (!jumped.ok) throw new Error(jumped.reason);
    const w = jumped.state;
    w.timed!.sent = w.timed!.total;
    w.enemies = [];
    w.bosses.forEach((b) => (b.id = 1e6));
    run(w, 2 * STEP);
    expect(w.outcome).toBe('won');
    expect(w.wave).toBe(w.waveCount);
    expect(summarise(w, 1).wave).toBe(w.waveCount);
  });

  it('counts whole stages held for a loss: none, partway, all in overtime', () => {
    const s = timedFight(11);
    expect(stagesHeld(s)).toBe(0);
    s.time = 15;
    expect(stagesHeld(s)).toBe(2);
    s.timed!.skip = 100;
    expect(stagesHeld(s)).toBe(10);
  });

  it('pays a lost fight 25% x stages held / stages of a win', () => {
    const game = squadAt(11, 1);
    const won = startSquadHorde(game, 5, 0, 11);
    won.outcome = 'won';
    const winXp = squadXpGains(game, won)[0]!.xp;
    const lose = (time: number): number => {
      const l = startSquadHorde(game, 5, 0, 11);
      l.outcome = 'lost';
      l.time = time;
      return squadXpGains(game, l)[0]!.xp;
    };
    expect(lose(0)).toBe(0);
    expect(Math.abs(lose(15) - winXp * 0.25 * (2 / 10))).toBeLessThanOrEqual(1);
    expect(Math.abs(lose(500) - winXp * 0.25)).toBeLessThanOrEqual(1);
  });

  it('resets row.hit and resizes the wire at a stage change only, wear kept', () => {
    const s = timedFight(11);
    s.wire[0]!.hit = [99];
    s.wire[0]!.durability = s.wire[0]!.max / 2;
    s.time = 6 - 3 * STEP;
    run(s, STEP);
    expect(s.wire[0]!.hit).toEqual([99]);
    s.time = 12 - STEP;
    s.wire[0]!.hit = [99];
    const share = s.wire[0]!.durability / s.wire[0]!.max;
    run(s, STEP);
    expect(s.wave).toBe(3);
    expect(s.wire[0]!.hit).toEqual([]);
    expect(s.wire[0]!.durability / s.wire[0]!.max).toBeCloseTo(share, 9);
    expect(s.wire[0]!.max).toBe(wireMax(1, wireCrowd(s, CARD.wire.window)));
  });

  it('resizes the wire at a card pick, wear kept', () => {
    const s = timedFight(11);
    run(s, 20);
    s.wire[1]!.durability = 3;
    s.wire[1]!.max = 10;
    s.offer = [{ kind: 'upgrade', id: 'sharpshooter' }];
    const after = chooseCard(s, 0);
    expect(after.wire[1]!.max).toBe(wireMax(1, wireCrowd(after, CARD.wire.window)));
    expect(after.wire[1]!.durability / after.wire[1]!.max).toBeCloseTo(0.3, 9);
  });

  it('sizes the first wire for the crowd due in the window', () => {
    const s = timedFight(11);
    expect(s.wire[0]!.max).toBe(wireMax(1, dueWithin(s.timed!, 0, CARD.wire.window)));
  });
});

describe('field repairs, breach, clock', () => {
  it('keeps Field Repairs unused across stage changes and into overtime', () => {
    const s = timedFight(11);
    s.research = [...s.research, 'field-repairs'];
    s.offer = [{ kind: 'upgrade', id: 'repair-crew' }];
    const held = chooseCard(s, 0);
    expect(repairsState(held)).toBe('ready');
    held.defenders[0]!.nextShotAt = 1e9;
    run(held, 30);
    expect(held.wave).toBeGreaterThan(3);
    held.timed!.skip = 100;
    run(held, 3);
    expect(clockOut(held)).toBe(true);
    expect(repairsState(held)).toBe('ready');
    // Refused once won.
    held.layers[0]!.segments.find((g) => g.kind !== null)!.hp = 1;
    held.timed!.sent = held.timed!.total;
    held.enemies = [];
    held.bosses.forEach((b) => (b.id = 1e6));
    run(held, 2 * STEP);
    expect(held.outcome).toBe('won');
    expect(repairsLock(held)).toMatchObject({ ok: false, code: 'horde-over' });
  });

  it('records the clock at a crossing on a timed fight, none on the full game’s wave fight', () => {
    const cross = (s: HordeState): HordeState['breaches'] => {
      const line = s.layers[0]!.x + WALL.depth;
      const e = enemy(s, { x: line - 5, y: 100 });
      breach(s, e, line + 5);
      return s.breaches;
    };
    const s = timedFight(1);
    s.timed!.skip = 7.5;
    s.time = 2;
    expect(cross(s)[0]!.time).toBe(9.5);
    const w = newHorde(1, setup());
    expect(cross(w).length).toBe(1);
    expect('time' in w.breaches[0]!).toBe(false);
  });

  it('adds the debug jump to the clock without moving fight time', () => {
    const s = timedFight(1);
    s.time = 10;
    s.timed!.skip = 5;
    expect(clockOf(s)).toBe(15);
    expect(overtimeOf(s)).toBe(0);
  });
});

describe('the surge tag (ID-339)', () => {
  it('marks the enemies that come inside a surge, and only those; the full game never does', () => {
    const s = timedFight(5);
    const first = new Set<number>();
    const tagged = new Set<number>();
    const steps = Math.round(s.timed!.seconds / STEP);
    for (let i = 0; i < steps; i++) {
      const t = s.time;
      run(s, STEP);
      for (const e of s.enemies) {
        if (e.horror || e.elite || first.has(e.id)) continue;
        first.add(e.id);
        // Came this step: tagged exactly when the step began inside the 54-60 s surge.
        expect(e.surge === true).toBe(t >= 54 - 1e-6);
        if (e.surge) tagged.add(e.id);
      }
    }
    expect(tagged.size).toBeGreaterThan(0);
    expect(tagged.size).toBeLessThan(first.size);
    const wave = newHorde(1, { ...setup(), hordeNumber: 5 });
    run(wave, 5);
    expect(wave.enemies.some((e) => e.surge)).toBe(false);
  });
});

describe('staggered boss arrivals (ID-364)', () => {
  /** Arrival times of `count` Horrors at the shipping `bossAt` 50 and `bossGap` 15. */
  function horrors(count: number): number[] {
    const keep = [TIMED.bossAt, TIMED.bossGap] as const;
    (TIMED as { bossAt: number }).bossAt = 50;
    (TIMED as { bossGap: number }).bossGap = 15;
    try {
      return Array.from({ length: count }, (_, i) =>
        arrivalAt({ elite: false, stage: 10 }, 10, 90, i, count),
      );
    } finally {
      (TIMED as { bossAt: number }).bossAt = keep[0];
      (TIMED as { bossGap: number }).bossGap = keep[1];
    }
  }

  it.each([
    [1, [50]],
    [2, [35, 50]],
    [3, [20, 35, 50]],
    // Four do not fit 15 s apart above the 20 s floor, so the gap squeezes evenly.
    [4, [20, 30, 40, 50]],
  ])(
    'brings %i Horror(s) at %j, the last at bossAt and the first no sooner than 20 s',
    (count, at) => {
      expect(horrors(count)).toEqual(at);
    },
  );

  it('keeps a Horror alone at the plain time and a mini-boss at its share of the clock', () => {
    expect(arrivalAt({ elite: false, stage: 10 }, 10, 90)).toBe(TIMED.bossAt);
    expect(arrivalAt({ elite: true, stage: 5 }, 10, 90, 1, 3)).toBe(TIMED.elite.mid * 90);
    expect(arrivalAt({ elite: true, stage: 10 }, 10, 90, 2, 3)).toBe(TIMED.elite.last * 90);
  });
});

describe('the shipping ramp (ID-341)', () => {
  it('at peakAt 0.8 and bossAt 50 the spawn rate still sums to the horde’s total, and the Horror comes at 50 s', () => {
    const ramp = TIMED.ramp as { peakAt: number };
    const keep = [ramp.peakAt, TIMED.bossAt] as const;
    ramp.peakAt = 0.8;
    (TIMED as { bossAt: number }).bossAt = 50;
    try {
      // A clock length no other test uses, so the memoised curve totals are this ramp's.
      const c = { ...newClock(30, true), seconds: 77, surges: 3, total: 500 };
      let sum = 0;
      for (let k = 0; k < Math.round(77 / STEP); k++) sum += spawnRate(c, k * STEP) * STEP;
      expect(sum).toBeCloseTo(500, 6);
      expect(spawnRate(c, 0.8 * 77)).toBeGreaterThan(spawnRate(c, 0));
      expect(TIMED.bossAt).toBe(50);
    } finally {
      ramp.peakAt = keep[0];
      (TIMED as { bossAt: number }).bossAt = keep[1];
    }
  });
});

describe('the scripted player’s Toxic Bomb focus (ID-341)', () => {
  it('does nothing on a wave fight, focuses a boss in its wind-up and lets go after it', () => {
    const wave = newHorde(1, { ...setup(), hordeNumber: 10 });
    horror(wave, 'toxic', {}, { nextAt: wave.time + 0.5 });
    focusToxicBoss(wave);
    expect(wave.focusId).toBeNull();

    const s = timedFight(10);
    const boss = horror(s, 'toxic', {}, { nextAt: s.time + 0.5 });
    focusToxicBoss(s);
    expect(s.focusId).toBe(boss.id);
    boss.horror!.next.toxic = s.time + 99;
    focusToxicBoss(s);
    expect(s.focusId).toBeNull();
  });
});
