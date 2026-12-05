// ID-314 (design "Research Center: Logistics", Finds): Recruiter I-III, Gun Runner I-III and
// Draftsman I-III. Each raises the threshold on a roll that is already made: no new draw, no cap
// change, the same first draw of the same stream, so a seed that gave a survivor, a bonus gun or a
// blueprint without the node still gives it. The fight's own `tech` counts (a node bought on the
// result screen counts from the next horde). Chances are the table's whole new chance.
import { describe, expect, it } from 'vitest';
import { bonusWeights, firstClearWeights, rollSquadGun } from './armoury.ts';
import { recruit } from './camp.ts';
import { rollBlueprint } from './craft.ts';
import {
  BLUEPRINT,
  SQUAD_BONUS,
  SQUAD_CAP,
  SQUAD_JOIN,
  TECH,
  TECH_FX,
  TECH_GROUPS,
  TECH_IDS,
  TECH_TABS,
  type TechId,
} from './data.ts';
import { newGame, type GameState, type RosterDefender } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import { createRng, chance } from './rng.ts';
import {
  DROP_STREAM,
  finishSquadHorde,
  joinOdds,
  joiners,
  scavenged,
  squadDrop,
  startSquadHorde,
} from './hordeonly.ts';
import { cleanTech, researchTech, techRefusal } from './techtree.ts';
import { xpForLevel } from './stats.ts';

const R1: TechId = 'recruiter-1';
const R2: TechId = 'recruiter-2';
const R3: TechId = 'recruiter-3';
const G1: TechId = 'gun-runner-1';
const G2: TechId = 'gun-runner-2';
const G3: TechId = 'gun-runner-3';
const D1: TechId = 'draftsman-1';
const D2: TechId = 'draftsman-2';
const D3: TechId = 'draftsman-3';
const NOW = 1_700_000_000_000;
const SEEDS = 3000;

function camp(size = SQUAD_CAP, tech?: TechId[], next = 3): GameState {
  const g = newGame('horde');
  const roster = Array.from({ length: size }, (_, i) => recruit(i + 1));
  return {
    ...g,
    hordeNumber: next,
    roster,
    camp: { ...g.camp, recruits: size },
    ...(tech ? { tech } : {}),
  };
}

const won = (g: GameState, seed: number, tech?: TechId[]): HordeState => ({
  ...startSquadHorde(g, seed, NOW),
  ...(tech ? { tech } : {}),
  outcome: 'won' as const,
});

/** The whole new chance each tier is, to a tolerance the seed count allows (about 3 sigma). */
const near = (hits: number, of: number, p: number): void => {
  const sigma = Math.sqrt((p * (1 - p)) / of);
  expect(Math.abs(hits / of - p)).toBeLessThan(3.5 * sigma);
};

describe('the nodes', () => {
  it('are nine more in the Logistics tab: three rows in a Finds group, appended last', () => {
    expect(TECH_TABS.logistics.slice(5, 8)).toEqual(['recruiter', 'gun-runner', 'draftsman']);
    expect(TECH_GROUPS[2]).toEqual({
      id: 'finds',
      branches: ['recruiter', 'gun-runner', 'draftsman'],
    });
    // ID-315 appends eight more after them, ID-316, ID-317, ID-318, ID-319 and ID-334 one each.
    expect(TECH_IDS.slice(-24, -15)).toEqual([R1, R2, R3, G1, G2, G3, D1, D2, D3]);
  });

  it('cost 500 / 1,200 / 2,500, 500 / 1,200 / 2,500 and 400 / 1,000 / 2,000 (11,800 in all), each tier needing the one below', () => {
    const rows: [TechId[], string, number[]][] = [
      [[R1, R2, R3], 'recruiter', [500, 1200, 2500]],
      [[G1, G2, G3], 'gun-runner', [500, 1200, 2500]],
      [[D1, D2, D3], 'draftsman', [400, 1000, 2000]],
    ];
    for (const [ids, branch, costs] of rows)
      for (const [i, id] of ids.entries())
        expect(TECH[id]).toEqual({
          branch,
          tier: i + 1,
          cost: costs[i],
          needs: i === 0 ? [] : [ids[i - 1]],
        });
    expect(rows.flatMap(([ids]) => ids).reduce((n, id) => n + TECH[id].cost, 0)).toBe(11_800);
  });

  it('say the whole new chances in the table', () => {
    expect(TECH_FX.join).toEqual({ [R1]: 0.2, [R2]: 0.25, [R3]: 0.3 });
    expect(TECH_FX.joinReplay).toEqual({ [R1]: 0.06, [R2]: 0.07, [R3]: 0.08 });
    expect(TECH_FX.bonus).toEqual({ [G1]: 0.55, [G2]: 0.6, [G3]: 0.65 });
    expect(TECH_FX.blueprint).toEqual({ [D1]: 0.2, [D2]: 0.25, [D3]: 0.3 });
    expect([SQUAD_JOIN.chance, SQUAD_JOIN.replay, SQUAD_BONUS.chance, BLUEPRINT.chance]).toEqual([
      0.15, 0.05, 0.5, 0.15,
    ]);
  });

  it('research like any node: Scrap off, the prerequisite first, and drop out of a list without it', () => {
    const g = { ...camp(2), stock: { ...camp(2).stock, scrap: 9999 } };
    expect(techRefusal(g, R2)).toMatchObject({ ok: false, code: 'needs-tech' });
    expect(techRefusal({ ...g, stock: { ...g.stock, scrap: 399 } }, D1)).toMatchObject({
      ok: false,
      code: 'tech-scrap',
    });
    const bought = researchTech(g, D1);
    expect(bought.ok && bought.game.stock.scrap).toBe(9599);
    expect(cleanTech([R3, G3, D3], newGame('horde'))).toEqual([]);
    expect(cleanTech([D2, R1, G2, 'x', G1, D1, R2], newGame('horde'))).toEqual([
      R1,
      R2,
      G1,
      G2,
      D1,
      D2,
    ]);
  });
});

describe('Recruiter', () => {
  it('has the old chances with nothing researched, and the highest tier counts, not the sum', () => {
    expect(joinOdds()).toEqual({ first: 0.15, replay: 0.05 });
    expect(joinOdds([])).toEqual({ first: 0.15, replay: 0.05 });
    expect(joinOdds([R1])).toEqual({ first: 0.2, replay: 0.06 });
    expect(joinOdds([R1, R2])).toEqual({ first: 0.25, replay: 0.07 });
    expect(joinOdds([R3, R1, R2])).toEqual({ first: 0.3, replay: 0.08 });
  });

  it('a first clear at the squad cap brings one at 20 / 25 / 30%, a replay at 6 / 7 / 8%', () => {
    const g = camp();
    for (const [tech, first, replay] of [
      [[], 0.15, 0.05],
      [[R1], 0.2, 0.06],
      [[R1, R2], 0.25, 0.07],
      [[R1, R2, R3], 0.3, 0.08],
    ] as const) {
      let a = 0;
      let b = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        if (joiners(g, seed, false, [...tech]).length > 0) a++;
        if (joiners(g, seed, true, [...tech]).length > 0) b++;
      }
      near(a, SEEDS, first);
      near(b, SEEDS, replay);
    }
  });

  it('a seed that brought a survivor still does, with the same second one (the second chance is unmoved)', () => {
    const g = camp();
    for (const replay of [false, true])
      for (let seed = 1; seed <= SEEDS; seed++) {
        const before = joiners(g, seed, replay);
        const after = joiners(g, seed, replay, [R1, R2, R3]);
        expect(after.length).toBeGreaterThanOrEqual(before.length);
        // Who joins is the same survivors, the next free numbers, the same professions.
        expect(after.slice(0, before.length)).toEqual(before);
      }
    // Two at once only on a first clear, as the second draw is the same 20%.
    let twos = 0;
    let ones = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const n = joiners(g, seed, false, [R1, R2, R3]).length;
      if (n === 2) twos++;
      if (n >= 1) ones++;
    }
    near(twos, ones, SQUAD_JOIN.second);
  });

  it('a camp under the squad cap still gets its sure joiner, and a full camp none (the cap is unchanged)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      expect(joiners(camp(SQUAD_CAP - 1), seed, false, [R3])).toHaveLength(1);
      expect(joiners(camp(SQUAD_JOIN.max), seed, false, [R3])).toHaveLength(0);
      expect(joiners(camp(SQUAD_JOIN.max), seed, true, [R3])).toHaveLength(0);
    }
  });

  it('reads the fight’s own tech: a node bought on the result screen counts from the next horde', () => {
    const g = camp();
    const without = (seed: number) => finishSquadHorde(g, won(g, seed));
    let moved = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const fought = finishSquadHorde(g, won(g, seed, [R3]));
      const asked = (fought.joining ?? []).length;
      const base = (without(seed).joining ?? []).length;
      expect(asked).toBeGreaterThanOrEqual(base);
      if (asked > base) moved++;
      // The camp's tech as the fight finishes is not read: the fight's was.
      const lateBuy = finishSquadHorde({ ...g, tech: [R3] }, won(g, seed));
      expect((lateBuy.joining ?? []).length).toBe(base);
    }
    expect(moved).toBeGreaterThan(0);
  });
});

describe('Gun Runner', () => {
  const bonusCount = (tech: TechId[] | undefined, seeds = SEEDS, g = camp(2)): number => {
    let n = 0;
    for (let seed = 1; seed <= seeds; seed++) n += squadDrop(g, won(g, seed, tech))!.bonus.length;
    return n;
  };

  it('each of the 2 bonus rolls hits at 55 / 60 / 65% (50% with nothing)', () => {
    for (const [tech, p] of [
      [undefined, 0.5],
      [[G1], 0.55],
      [[G1, G2], 0.6],
      [[G1, G2, G3], 0.65],
    ] as const)
      near(bonusCount(tech && [...tech]), SEEDS * SQUAD_BONUS.rolls, p);
    // ID-343: wins are clock fights now (longer to play); 7.3 s on CI, over the 5 s default.
  }, 30_000);

  it('the win’s own drop never moves, and a first bonus roll that hit still hits with the same gun', () => {
    const g = camp(2);
    let more = 0;
    let both = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const a = squadDrop(g, won(g, seed))!;
      const b = squadDrop(g, won(g, seed, [G3]))!;
      expect(b.weapon).toEqual(a.weapon);
      expect(b.bonus.length).toBeGreaterThanOrEqual(a.bonus.length);
      // Both rolls hit before: the first one hit, so it gives the same gun, and the second's draws follow.
      if (a.bonus.length === 2) {
        expect(b.bonus).toEqual(a.bonus);
        both++;
      }
      if (b.bonus.length > a.bonus.length) more++;
    }
    expect(more).toBeGreaterThan(0);
    expect(both).toBeGreaterThan(100);
  });

  it('a seed where only the first bonus roll hit still gives that same gun with Gun Runner', () => {
    const g = camp(2);
    let only = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      // The drop's own stream, replayed: the drop, then the two bonus rolls (a hit draws its gun).
      const rng = createRng(won(g, seed).seed ^ DROP_STREAM);
      rollSquadGun(rng, 'h3', firstClearWeights(3), 3);
      const first = chance(rng, SQUAD_BONUS.chance);
      if (first) rollSquadGun(rng, 'h3-1', bonusWeights(3), 3);
      const second = chance(rng, SQUAD_BONUS.chance);
      if (!first || second) continue;
      only++;
      const a = squadDrop(g, won(g, seed))!;
      expect(a.bonus).toHaveLength(1);
      const b = squadDrop(g, won(g, seed, [G3]))!;
      expect(b.bonus[0]).toEqual(a.bonus[0]);
    }
    expect(only).toBeGreaterThan(300);
  });

  it('the win’s own drop and its grade draws are the same with and without it (Legendary researched)', () => {
    const base: TechId[] = ['grade-legendary'];
    const g = camp(2, base, 60);
    for (let seed = 1; seed <= 600; seed++) {
      const a = squadDrop(g, won(g, seed))!;
      const b = squadDrop(g, won(g, seed, [...base, G3]))!;
      // The place of each roll is kept, so the drop's draws are untouched.
      expect(b.weapon).toEqual(a.weapon);
      if (a.bonus.length === 2) expect(b.bonus).toEqual(a.bonus);
    }
  });

  it('is added to a Scavenger’s share, and held at 1', () => {
    const scav: RosterDefender[] = [
      { ...recruit(1), job: 'scavenger', xp: xpForLevel(21) },
      recruit(2),
    ];
    const g = { ...camp(2), roster: scav };
    const h = won(g, 1);
    const share = scavenged(g, h);
    expect(share).toBeGreaterThan(0);
    const rate = (tech?: TechId[]): number =>
      bonusCount(tech, 2000, g) / (2000 * SQUAD_BONUS.rolls);
    expect(Math.abs(rate() - (0.5 + share))).toBeLessThan(0.04);
    expect(Math.abs(rate([G3]) - (0.65 + share))).toBeLessThan(0.04);
  });

  it('reads the fight’s own tech, and changes nothing without the node (same drops as before)', () => {
    const g = camp(2);
    let late = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const plain = squadDrop(g, won(g, seed))!;
      expect(squadDrop({ ...g, tech: [] }, won(g, seed, []))).toEqual(plain);
      // A node in the camp only (bought after the fight began) does nothing to this horde.
      expect(squadDrop({ ...g, tech: [G3] }, won(g, seed))).toEqual(plain);
      if (squadDrop(g, won(g, seed, [G3]))!.bonus.length !== plain.bonus.length) late++;
    }
    expect(late).toBeGreaterThan(0);
  });
});

describe('Draftsman', () => {
  const blueprints = (tech: TechId[] | undefined, g = camp(2)): number => {
    let n = 0;
    for (let seed = 1; seed <= SEEDS; seed++) if (squadDrop(g, won(g, seed, tech))!.blueprint) n++;
    return n;
  };

  it('a win drops a blueprint at 20 / 25 / 30% (15% with nothing)', () => {
    for (const [tech, p] of [
      [undefined, 0.15],
      [[D1], 0.2],
      [[D1, D2], 0.25],
      [[D1, D2, D3], 0.3],
    ] as const)
      near(blueprints(tech && [...tech]), SEEDS, p);
    // ID-343: wins are clock fights now (longer to play); 8.1 s on CI, over the 5 s default.
  }, 30_000);

  it('a seed that gave a blueprint still gives the same one; at most one a win', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const before = rollBlueprint(seed);
      const after = rollBlueprint(seed, TECH_FX.blueprint[D3]);
      if (before !== null) expect(after).toBe(before);
      expect(rollBlueprint(seed, BLUEPRINT.chance)).toBe(before);
    }
    const g = camp(2);
    for (let seed = 1; seed <= 200; seed++) {
      const d = squadDrop(g, won(g, seed, [D3]))!;
      expect(d.blueprint === undefined || typeof d.blueprint === 'string').toBe(true);
    }
  });

  it('the cap of 99 of a type is unchanged: a blueprint over it is lost, not shown', () => {
    const g = camp(2);
    for (let seed = 1; seed <= 400; seed++) {
      const d = squadDrop(g, won(g, seed, [D3]))!;
      if (!d.blueprint) continue;
      const full = { ...g, craft: { blueprints: { [d.blueprint]: BLUEPRINT.cap }, made: 0 } };
      expect(squadDrop(full, won(g, seed, [D3]))!.blueprint).toBeUndefined();
    }
  });

  it('draws nothing else: the gun drop is the same with and without it', () => {
    const g = camp(2);
    for (let seed = 1; seed <= 400; seed++) {
      const a = squadDrop(g, won(g, seed))!;
      const b = squadDrop(g, won(g, seed, [D3]))!;
      expect(b.weapon).toEqual(a.weapon);
      expect(b.bonus).toEqual(a.bonus);
      if (a.blueprint) expect(b.blueprint).toBe(a.blueprint);
    }
  });

  it('reads the fight’s own tech', () => {
    const g = camp(2);
    for (let seed = 1; seed <= 300; seed++)
      expect(squadDrop({ ...g, tech: [D3] }, won(g, seed))).toEqual(squadDrop(g, won(g, seed)));
  });
});
