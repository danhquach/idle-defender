// ID-315 (design "Research Center: Logistics", Growth): Field Training I-III (survivor XP), Swift
// Patrols I-III (trip times at send, the map Reroll's price) and Bargain Crafting I-II (craft
// price, blueprint salvage). Each reads its own research (the fight's `tech` for XP, the camp's for
// the between-horde actions); an unresearched game is as it was.
import { describe, expect, it } from 'vitest';
import { recruit } from './camp.ts';
import { blueprintCount, craftAmounts, craftOdds, rollBlueprint, withBlueprint } from './craft.ts';
import {
  BENCH_XP_SHARE,
  BLUEPRINT,
  CRAFT,
  DANGER_IDS,
  JOBS,
  type Job,
  type JobId,
  FARM,
  MAP_REROLL,
  SQUAD_XP_RATE,
} from './data.ts';
import { TECH, TECH_FX, TECH_GROUPS, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { hordeXp, newGame, type GameState } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import {
  benchXpGains,
  blueprintSalvage,
  craftCost,
  craftGun,
  craftRefusal,
  finishSquadHorde,
  squadXpGains,
  startSquadHorde,
  winScrap,
} from './hordeonly.ts';
import { rerollCost, sendMapPatrol, takeReport, timeLeft, tripMs, withMap } from './scout.ts';
import { stagesHeld } from './timedhorde.ts';
import { xpForLevel } from './stats.ts';
import { cleanTech } from './techtree.ts';

const NOW = 1_700_000_000_000;
const MIN = 60_000;
const FT: TechId[] = ['field-training-1', 'field-training-2', 'field-training-3'];
const SP: TechId[] = ['swift-patrols-1', 'swift-patrols-2', 'swift-patrols-3'];
const BC: TechId[] = ['bargain-crafting-1', 'bargain-crafting-2'];
/** The research up to and including tier `n` (1-based) of a row. */
const upTo = (row: TechId[], n: number): TechId[] => row.slice(0, n);

function camp(tech?: TechId[], best = 9, scrap = 5000, size = 2): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: best + 1,
    roster: Array.from({ length: size }, (_, i) => recruit(i + 1)),
    reserve: [recruit(7), recruit(8), recruit(9)],
    camp: { ...g.camp, recruits: size + 3 },
    stock: { ...g.stock, scrap },
    ...(tech ? { tech } : {}),
  };
}

const won = (g: GameState, n = g.hordeNumber): HordeState => ({
  ...startSquadHorde(g, 1, NOW, n),
  outcome: 'won' as const,
});
const xps = (g: GameState, h: HordeState): number[] => squadXpGains(g, h).map((x) => x.xp);

describe('the nodes (ID-315)', () => {
  it('are eight more in the Logistics tab: three rows in a Growth group, appended last', () => {
    expect(TECH_TABS.logistics.slice(8, 11)).toEqual([
      'field-training',
      'swift-patrols',
      'bargain-crafting',
    ]);
    expect(TECH_GROUPS[3]).toEqual({
      id: 'growth',
      branches: ['field-training', 'swift-patrols', 'bargain-crafting'],
    });
    // ID-316, ID-317, ID-318 and ID-319 append one more each after them.
    expect(TECH_IDS.slice(-24, -16)).toEqual([...FT, ...SP, ...BC]);
  });

  it('cost 600 / 1,500 / 3,500, 500 / 1,200 / 2,500 and 800 / 2,000 (12,600 in all), each tier needing the one below', () => {
    const rows: [TechId[], string, number[]][] = [
      [FT, 'field-training', [600, 1500, 3500]],
      [SP, 'swift-patrols', [500, 1200, 2500]],
      [BC, 'bargain-crafting', [800, 2000]],
    ];
    for (const [ids, branch, costs] of rows)
      for (const [i, id] of ids.entries())
        expect(TECH[id]).toEqual({
          branch,
          tier: i + 1,
          cost: costs[i],
          needs: i === 0 ? [] : [ids[i - 1]],
        });
    expect([...FT, ...SP, ...BC].reduce((n, id) => n + TECH[id].cost, 0)).toBe(12_600);
  });

  it('say the numbers in the table', () => {
    expect(TECH_FX.xp).toEqual({
      'field-training-1': 10,
      'field-training-2': 20,
      'field-training-3': 30,
    });
    expect(TECH_FX.trip).toEqual({
      'swift-patrols-1': 10,
      'swift-patrols-2': 20,
      'swift-patrols-3': 30,
    });
    expect(TECH_FX.rerollCut).toEqual({
      'swift-patrols-1': 5,
      'swift-patrols-2': 10,
      'swift-patrols-3': 15,
    });
    expect(TECH_FX.craftCut).toEqual({ 'bargain-crafting-1': 15, 'bargain-crafting-2': 30 });
    expect(TECH_FX.blueprintSalvage).toEqual({ 'bargain-crafting-1': 7, 'bargain-crafting-2': 10 });
  });

  it('need their lower tier to be researched', () => {
    expect(
      cleanTech(['field-training-3', 'swift-patrols-2', 'bargain-crafting-2'], newGame('horde')),
    ).toEqual([]);
  });
});

describe('Field Training: survivor XP from a horde', () => {
  it('is untouched unresearched (a game with no tech and one with none of these node agree)', () => {
    const g = camp();
    const h = won(g);
    expect(xps(g, h)).toEqual(
      xps({ ...g, tech: ['reinforced-wall'] }, { ...h, tech: ['reinforced-wall'] }),
    );
    expect(xps(g, h)).toEqual([
      Math.floor(hordeXp(h.hordeNumber) * SQUAD_XP_RATE),
      Math.floor(hordeXp(h.hordeNumber) * SQUAD_XP_RATE),
    ]);
  });

  it('pays +10 / +20 / +30%, rounded down once, at Horde 1, 10, 30 and 50', () => {
    for (const n of [1, 10, 30, 50]) {
      const g = camp(undefined, n);
      for (const [i, pct] of [10, 20, 30].entries()) {
        const h = { ...won(g, n), tech: upTo(FT, i + 1) };
        const raw = hordeXp(n) * SQUAD_XP_RATE;
        expect(xps(g, h), `Horde ${n} at +${pct}%`).toEqual([
          Math.floor((raw * (100 + pct)) / 100),
          Math.floor((raw * (100 + pct)) / 100),
        ]);
      }
    }
  });

  it("counts the highest node, not the sum, and reads the fight's own research", () => {
    const g = camp(FT);
    const h = won(g);
    const only3 = { ...h, tech: ['field-training-3'] as TechId[] };
    expect(xps(g, { ...h, tech: FT })).toEqual(xps(g, only3));
    // A node bought on the result screen (the camp's tech) does not change the fight just fought.
    expect(xps(camp(FT), { ...h, tech: undefined })).toEqual(
      xps(camp(), { ...h, tech: undefined }),
    );
  });

  it('multiplies before a Teacher and a Student, with one rounding (exact values)', () => {
    // At level 21 every job bonus is half its cap (as jobs.test.ts).
    const HALF = xpForLevel(21);
    const cap = (job: JobId, effect: string): number =>
      (JOBS[job] as Job).bonus[effect as keyof Job['bonus']] ?? 0;
    const base = newGame('horde');
    const people = [
      { ...recruit(1), job: 'teacher' as const, xp: HALF },
      { ...recruit(2), job: 'student' as const, xp: HALF },
    ];
    const g = { ...base, roster: people, camp: { ...base.camp, recruits: 2 } };
    const taught = 1 + cap('teacher', 'squadXp') / 2;
    const own = 1 + cap('student', 'xp') / 2;
    for (const [n, pct] of [
      [1, 10],
      [1, 30],
    ] as const) {
      const h = { ...startSquadHorde(g, 1, NOW, n), outcome: 'won' as const };
      const raw = hordeXp(n) * SQUAD_XP_RATE * taught;
      const boosted = (raw * (100 + pct)) / 100;
      const [teacher, student] = squadXpGains(g, { ...h, tech: upTo(FT, pct / 10 === 1 ? 1 : 3) });
      expect(teacher!.xp).toBe(Math.floor(boosted));
      // One rounding: the Student's own share is applied to the unrounded figure, not to the Teacher's.
      expect(student!.xp).toBe(Math.floor(boosted * own));
    }
  });

  it("counts for a far replay (half) and a loss's share", () => {
    const g = camp(undefined, 30);
    const far = { ...won(g, 10), tech: FT };
    const farRaw = hordeXp(10) * SQUAD_XP_RATE * FARM.farXp;
    expect(xps(g, far)[0]).toBe(Math.floor((farRaw * 130) / 100));
    const started = won(g, 31);
    // On the clock a loss pays for the stages held: here the clock stopped three stages in.
    const lost: HordeState = {
      ...started,
      outcome: 'lost' as const,
      time: (3 * started.timed!.seconds) / started.waveCount,
      tech: FT,
    };
    const cleared = stagesHeld(lost);
    expect(cleared).toBeGreaterThan(0);
    const lossRaw = (hordeXp(31) * SQUAD_XP_RATE * FARM.lossXp * cleared) / lost.waveCount;
    expect(xps(g, lost)[0]).toBe(Math.floor((lossRaw * 130) / 100));
  });

  it("the bench share follows the fighters' boosted XP", () => {
    const g = camp(undefined, 29);
    const h = { ...won(g, 30), tech: FT };
    const boosted = squadXpGains(g, h);
    const plain = squadXpGains(g, { ...h, tech: undefined });
    const bench = benchXpGains(g, h, boosted);
    const base = benchXpGains(g, h, plain);
    expect(bench.length).toBeGreaterThan(0);
    expect(bench[0]!.xp).toBe(Math.floor(boosted[0]!.xp * BENCH_XP_SHARE));
    expect(bench[0]!.xp).toBeGreaterThan(base[0]!.xp);
  });

  it("leaves a patrol's XP as its seed says", () => {
    const run = (tech?: TechId[]) => {
      const g = withMap(camp(tech), 5);
      const area = g.map!.areas[0]!.kind;
      const sent = sendMapPatrol(g, area, ['recruit-7'], 3, NOW);
      if (!sent.ok) throw new Error(sent.code);
      const back = sent.game.map!.patrols[0]!.backAt;
      const r = takeReport(sent.game, area, back);
      if (!r.ok) throw new Error(r.code);
      return r.report;
    };
    expect(run(FT)).toEqual(run());
  });
});

describe('Swift Patrols: trips and the Reroll', () => {
  it('shorten a trip 10 / 20 / 30%: 27 / 54 / 108, 24 / 48 / 96 and 21 / 42 / 84 minutes', () => {
    const mins = (tech?: TechId[]) => DANGER_IDS.map((d) => tripMs(d, tech) / MIN);
    expect(mins()).toEqual([30, 60, 120]);
    expect(mins(upTo(SP, 1))).toEqual([27, 54, 108]);
    expect(mins(upTo(SP, 2))).toEqual([24, 48, 96]);
    expect(mins(upTo(SP, 3))).toEqual([21, 42, 84]);
    // The highest counts.
    expect(mins(['swift-patrols-1', 'swift-patrols-3'])).toEqual(mins(upTo(SP, 3)));
  });

  it('are read at send: backAt, and a patrol already out keeps it', () => {
    const g = withMap(camp(), 5);
    const area = g.map!.areas[0]!;
    const sent = sendMapPatrol(g, area.kind, ['recruit-7'], 3, NOW);
    if (!sent.ok) throw new Error(sent.code);
    const out = sent.game.map!.patrols[0]!;
    expect(out.backAt).toBe(NOW + tripMs(area.danger));
    // Research bought now: the patrol out is unchanged, the next is shorter.
    const later = { ...sent.game, tech: upTo(SP, 3) };
    expect(later.map!.patrols[0]!.backAt).toBe(out.backAt);
    expect(timeLeft(later.map!.patrols[0]!, NOW)).toBe(timeLeft(out, NOW));
    const next = sendMapPatrol(later, g.map!.areas[1]!.kind, ['recruit-8'], 4, NOW);
    if (!next.ok) throw new Error(next.code);
    const second = next.game.map!.patrols[1]!;
    expect(second.backAt).toBe(NOW + tripMs(g.map!.areas[1]!.danger, upTo(SP, 3)));
    expect(second.backAt - second.sentAt).toBe(Math.round(tripMs(g.map!.areas[1]!.danger) * 0.7));
  });

  it('take the map Reroll to 45 / 40 / 35% of a win, rounded up to 5, never under 10 (best horde 1, 30, 50)', () => {
    const cost = (best: number, tech?: TechId[]) => rerollCost(camp(tech, best));
    expect(winScrap(30)).toBe(256);
    expect(winScrap(50)).toBe(416);
    expect([cost(1), cost(30), cost(50)]).toEqual([15, 130, 210]);
    expect([cost(1, upTo(SP, 1)), cost(30, upTo(SP, 1)), cost(50, upTo(SP, 1))]).toEqual([
      15, 120, 190,
    ]);
    expect([cost(1, upTo(SP, 2)), cost(30, upTo(SP, 2)), cost(50, upTo(SP, 2))]).toEqual([
      10, 105, 170,
    ]);
    expect([cost(1, upTo(SP, 3)), cost(30, upTo(SP, 3)), cost(50, upTo(SP, 3))]).toEqual([
      10, 90, 150,
    ]);
    expect(MAP_REROLL.share).toBe(0.5);
    // Every best horde: a multiple of 5, never under 10, and each tier never dearer than the last.
    for (let best = 1; best <= 120; best++) {
      const c = [undefined, upTo(SP, 1), upTo(SP, 2), upTo(SP, 3)].map((t) => cost(best, t));
      for (const [i, v] of c.entries()) {
        expect(v % 5).toBe(0);
        expect(v).toBeGreaterThanOrEqual(10);
        if (i > 0) expect(v).toBeLessThanOrEqual(c[i - 1]!);
      }
    }
  });
});

describe('Bargain Crafting: the price and the salvage', () => {
  const cost = (tech: TechId[] | undefined, amount: number) => craftCost({ tech }, amount);

  it('takes 15% / 30% off every amount, rounded up: 20 pays 17 / 14, 120 pays 102 / 84, 220 pays 187 / 154', () => {
    expect(craftAmounts()).toEqual([20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220]);
    for (const a of craftAmounts()) {
      expect(cost(undefined, a)).toBe(a);
      expect(cost(upTo(BC, 1), a)).toBe(Math.ceil((a * 85) / 100));
      expect(cost(upTo(BC, 2), a)).toBe(Math.ceil((a * 70) / 100));
    }
    expect([20, 120, 220].map((a) => cost(upTo(BC, 1), a))).toEqual([17, 102, 187]);
    expect([20, 120, 220].map((a) => cost(upTo(BC, 2), a))).toEqual([14, 84, 154]);
  });

  it('leaves the odds table as it is (the Craft tab test checks the cells at 220)', () => {
    expect(craftOdds(CRAFT.min)).toEqual(CRAFT.from);
    expect(craftOdds(CRAFT.min + CRAFT.step * CRAFT.steps)).toEqual(CRAFT.to);
    for (const a of craftAmounts())
      expect(Object.values(craftOdds(a)).reduce((s, v) => s + v, 0)).toBeCloseTo(100);
  });

  const withBp = (tech: TechId[] | undefined, scrap: number): GameState => ({
    ...camp(tech, 9, scrap),
    craft: withBlueprint(withBlueprint(undefined, 'smg'), 'smg'),
  });

  it('is what craftRefusal checks, and what a craft takes', () => {
    const g = withBp(upTo(BC, 2), 153);
    expect(craftRefusal(g, 'smg', 220)).toEqual({ ok: false, code: 'scrap-more', need: 1 });
    expect(craftRefusal({ ...g, stock: { ...g.stock, scrap: 154 } }, 'smg', 220)).toBeNull();
    // Unresearched, the whole amount is asked.
    expect(craftRefusal(withBp(undefined, 153), 'smg', 220)).toEqual({
      ok: false,
      code: 'scrap-more',
      need: 67,
    });
    const rich = withBp(upTo(BC, 2), 1000);
    const r = craftGun(rich, 'smg', 220);
    if (!r.ok) throw new Error(r.code);
    expect(r.cost).toBe(154);
    expect(r.game.stock.scrap).toBe(1000 - 154);
    expect(blueprintCount(r.game, 'smg')).toBe(1);
  });

  it('rolls the same gun for the same camp, with or without the node (odds unchanged)', () => {
    const plain = craftGun(withBp(undefined, 1000), 'smg', 140);
    const cheap = craftGun(withBp(upTo(BC, 2), 1000), 'smg', 140);
    if (!plain.ok || !cheap.ok) throw new Error('craft');
    expect(cheap.weapon).toEqual(plain.weapon);
  });

  it('pays 7 / 10 Scrap for a blueprint salvaged by hand, 5 unresearched', async () => {
    const { salvageBlueprint } = await import('./hordeonly.ts');
    expect(BLUEPRINT.salvage).toBe(5);
    expect(
      [undefined, ...BC.map((_, i) => upTo(BC, i + 1))].map((t) => blueprintSalvage({ tech: t })),
    ).toEqual([5, 7, 10]);
    for (const [tech, pays] of [
      [undefined, 5],
      [upTo(BC, 1), 7],
      [upTo(BC, 2), 10],
    ] as const) {
      const g = withBp(tech as TechId[] | undefined, 100);
      const r = salvageBlueprint(g, 'smg');
      if (!r.ok) throw new Error(r.code);
      expect(r.scrap).toBe(pays);
      expect(r.game.stock.scrap).toBe(100 + pays);
      expect(blueprintCount(r.game, 'smg')).toBe(1);
    }
  });

  it('keeps a blueprint lost at the cap of 99 paying nothing', () => {
    // A win that drops a blueprint, at a camp already holding 99 of it: the count stays and no Scrap is paid for it.
    const seed = Array.from({ length: 5000 }, (_, i) => i + 1).find(
      (s) => rollBlueprint(s) !== null,
    )!;
    const gun = rollBlueprint(seed)!;
    const scrapAfter = (tech?: TechId[]) => {
      const g: GameState = {
        ...camp(tech, 9, 100),
        craft: { blueprints: { [gun]: BLUEPRINT.cap }, made: 0 },
      };
      const h = { ...startSquadHorde(g, seed, NOW), outcome: 'won' as const };
      const after = finishSquadHorde(g, h);
      expect(after.craft?.blueprints[gun]).toBe(BLUEPRINT.cap);
      return after.stock.scrap;
    };
    expect(scrapAfter(upTo(BC, 2))).toBe(scrapAfter());
  });
});
