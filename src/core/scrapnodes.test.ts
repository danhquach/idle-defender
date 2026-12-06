// ID-313 (design "Research Center: Logistics", Scrap): Scrap Find I-III and Scrap Haul I-III. One
// helper, `winPay`, says what a won horde pays; `finishSquadHorde` and the result screen both read
// it. Haul adds floor(win x 10 / 20 / 30 / 100); a Find hit adds floor(win / 2), from a stream of its
// own that is drawn only with a Find node. A game with neither plays as before.
import { describe, expect, it } from 'vitest';
import { recruit } from './camp.ts';
import { BLUEPRINT_STREAM, CRAFT_STREAM } from './craft.ts';
import { MAX_COUNT } from './data.ts';
import { TECH, TECH_FX, TECH_GROUPS, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import {
  DROP_STREAM,
  finishSquadHorde,
  GRADE_STREAM,
  JOIN_STREAM,
  REST_STREAM,
  SCRAP_STREAM,
  squadResult,
  squadScrap,
  startSquadHorde,
  winPay,
  winScrap,
} from './hordeonly.ts';
import { JOB_STREAM } from './jobs.ts';
import { AREA_STREAM, PATROL_STREAM } from './scout.ts';
import { THEME_GUN_STREAM, THEME_PICK_STREAM } from './themes.ts';
import { cleanTech, researchTech, techRefusal } from './techtree.ts';

const F1: TechId = 'scrap-find-1';
const F2: TechId = 'scrap-find-2';
const F3: TechId = 'scrap-find-3';
const H1: TechId = 'scrap-haul-1';
const H2: TechId = 'scrap-haul-2';
const H3: TechId = 'scrap-haul-3';
const NOW = 1_700_000_000_000;

function camp(tech?: TechId[], next = 1, scrap = 0): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: next,
    stock: { ...g.stock, scrap },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(tech ? { tech } : {}),
  };
}

const won = (g: GameState, seed = 7, n?: number): HordeState => ({
  ...startSquadHorde(g, seed, NOW, ...(n === undefined ? [] : [n])),
  outcome: 'won' as const,
});

/** How many of seeds 1..N a horde at 30 pays a Find hit with `tech`. */
const hits = (tech: TechId[], seeds = 4000): number => {
  let n = 0;
  for (let seed = 1; seed <= seeds; seed++)
    if (winPay({ seed, hordeNumber: 30, tech }).find > 0) n++;
  return n;
};

describe('the nodes', () => {
  it('are six more in the Logistics tab: two rows (Find, Haul) in a Scrap group, appended after the card pick', () => {
    expect(TECH_TABS.logistics.slice(0, 5)).toEqual([
      'reroll',
      'ban',
      'block',
      'scrap-find',
      'scrap-haul',
    ]);
    expect(TECH_GROUPS[1]).toEqual({ id: 'scrap', branches: ['scrap-find', 'scrap-haul'] });
    // ID-314 appends nine more after them, ID-315 eight, ID-316, ID-317, ID-318 and ID-319 one each.
    expect(TECH_IDS.slice(-30, -24)).toEqual([F1, F2, F3, H1, H2, H3]);
  });

  it('cost 300 / 800 / 1,800 and 600 / 1,500 / 3,500 Scrap (8,500 in all), each tier needing the one below', () => {
    expect(TECH[F1]).toEqual({ branch: 'scrap-find', tier: 1, cost: 300, needs: [] });
    expect(TECH[F2]).toEqual({ branch: 'scrap-find', tier: 2, cost: 800, needs: [F1] });
    expect(TECH[F3]).toEqual({ branch: 'scrap-find', tier: 3, cost: 1800, needs: [F2] });
    expect(TECH[H1]).toEqual({ branch: 'scrap-haul', tier: 1, cost: 600, needs: [] });
    expect(TECH[H2]).toEqual({ branch: 'scrap-haul', tier: 2, cost: 1500, needs: [H1] });
    expect(TECH[H3]).toEqual({ branch: 'scrap-haul', tier: 3, cost: 3500, needs: [H2] });
    expect([F1, F2, F3, H1, H2, H3].reduce((n, id) => n + TECH[id].cost, 0)).toBe(8500);
  });

  it('say 10 / 20 / 30% Haul and 10 / 20 / 30% Find for half the win, in the table', () => {
    expect(TECH_FX.haul).toEqual({ [H1]: 10, [H2]: 20, [H3]: 30 });
    expect(TECH_FX.scrapFind).toEqual({ [F1]: 0.1, [F2]: 0.2, [F3]: 0.3 });
    expect(TECH_FX.scrapFindShare).toBe(50);
  });

  it('research like any node: Scrap off, the prerequisite first, and drop out of a list without it', () => {
    expect(techRefusal(camp(undefined, 1, 9999), H2)).toMatchObject({
      ok: false,
      code: 'needs-tech',
    });
    expect(techRefusal(camp(undefined, 1, 299), F1)).toMatchObject({
      ok: false,
      code: 'tech-scrap',
    });
    const bought = researchTech(camp(undefined, 1, 1000), H1);
    expect(bought.ok && bought.game.stock.scrap).toBe(400);
    expect(cleanTech([H3, F3], newGame('horde'))).toEqual([]);
    expect(cleanTech([H3, 'x', F2, H2, F1, H1], newGame('horde'))).toEqual([F1, F2, H1, H2, H3]);
  });
});

describe('the streams', () => {
  it('every *_STREAM constant is different, Scrap Find’s included', () => {
    const all = [
      JOIN_STREAM,
      REST_STREAM,
      DROP_STREAM,
      GRADE_STREAM,
      SCRAP_STREAM,
      JOB_STREAM,
      AREA_STREAM,
      PATROL_STREAM,
      BLUEPRINT_STREAM,
      CRAFT_STREAM,
      THEME_PICK_STREAM,
      THEME_GUN_STREAM,
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it('Scrap Find’s stream is none of the inline XOR literals either (camp, game, patrol, chatter)', () => {
    const files = import.meta.glob('../**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const literals = new Set<number>();
    for (const [path, text] of Object.entries(files)) {
      if (path.includes('.test.') || path.includes('/balance/')) continue;
      for (const m of text.matchAll(/\^ (0x[0-9a-f]{6,})/g)) literals.add(Number(m[1]));
    }
    // The named streams are among them (as the same literal where code reuses one on purpose).
    expect(literals.size).toBeGreaterThanOrEqual(6);
    expect(literals.has(SCRAP_STREAM)).toBe(false);
    expect(literals.has(0xc2b2ae35)).toBe(true);
  });
});

describe('winPay', () => {
  it('is the win alone with nothing researched, whatever the seed (no tech, no draw)', () => {
    for (const seed of [1, 2, 3, 99])
      expect(winPay({ seed, hordeNumber: 30 })).toEqual({
        win: 256,
        haul: 0,
        find: 0,
        total: 256,
      });
    expect(winScrap(30)).toBe(256);
    expect('tech' in startSquadHorde(camp(), 7, NOW)).toBe(false);
  });

  it('Haul adds floor(win x 10 / 20 / 30 / 100), the highest counting, not the sum', () => {
    const at = (tech: TechId[], n = 30, mode?: 'nightmare') =>
      winPay({ seed: 5, hordeNumber: n, mode, tech });
    expect(at([H1])).toMatchObject({ win: 256, haul: 25, find: 0, total: 281 });
    expect(at([H1, H2])).toMatchObject({ haul: 51, total: 307 });
    expect(at([H1, H2, H3])).toMatchObject({ haul: 76, total: 332 });
    // A win that does not divide: Horde 1 pays 24, 10% is 2.4, rounded down.
    expect(at([H1], 1)).toMatchObject({ win: 24, haul: 2, total: 26 });
    expect(at([H1, H2, H3], 1)).toMatchObject({ haul: 7, total: 31 });
    // The mode's multiple is already in the win.
    const nm = winScrap(1, 'nightmare');
    expect(at([H1, H2, H3], 1, 'nightmare')).toMatchObject({
      win: nm,
      haul: Math.floor((nm * 30) / 100),
    });
  });

  it('a Find hit adds floor(win / 2), worked from the win and added to Haul, never multiplied with it', () => {
    let seed = 1;
    while (winPay({ seed, hordeNumber: 30, tech: [F3] }).find === 0) seed++;
    expect(winPay({ seed, hordeNumber: 30, tech: [F3, H3] })).toEqual({
      win: 256,
      haul: 76,
      find: 128,
      total: 460,
    });
    expect(winPay({ seed, hordeNumber: 1, tech: [F3] }).find).toBe(12);
  });

  it('a Find roll is one draw on its own stream: 10 / 20 / 30% of seeds hit, a hit with I hits with II and III', () => {
    const rate = (tech: TechId[]) => hits(tech) / 4000;
    expect(rate([F1])).toBeGreaterThan(0.08);
    expect(rate([F1])).toBeLessThan(0.12);
    expect(rate([F1, F2])).toBeGreaterThan(0.18);
    expect(rate([F1, F2])).toBeLessThan(0.22);
    expect(rate([F1, F2, F3])).toBeGreaterThan(0.28);
    expect(rate([F1, F2, F3])).toBeLessThan(0.32);
    for (let seed = 1; seed <= 500; seed++) {
      const find = (tech: TechId[]) => winPay({ seed, hordeNumber: 30, tech }).find > 0;
      if (find([F1])) expect(find([F1, F2])).toBe(true);
      if (find([F1, F2])) expect(find([F1, F2, F3])).toBe(true);
    }
  });

  it('a seed pays the same every time, and Haul alone never rolls', () => {
    const a = winPay({ seed: 12, hordeNumber: 30, tech: [F3, H1] });
    expect(winPay({ seed: 12, hordeNumber: 30, tech: [F3, H1] })).toEqual(a);
    for (let seed = 1; seed <= 300; seed++)
      expect(winPay({ seed, hordeNumber: 30, tech: [H3] }).find).toBe(0);
  });
});

describe('the win and the result screen read the same figure', () => {
  const total = (g: GameState, h: HordeState) => finishSquadHorde(g, h).stock.scrap - g.stock.scrap;

  it('a first clear pays win + Haul + Find, in the stock and on the result screen', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = camp([F3, H3], 30, 10);
      const h = won(g, seed);
      const pay = winPay(h);
      const scrap = squadResult(g, h).scrap;
      expect(h.tech).toEqual([F3, H3]);
      expect(scrap.haul ?? 0).toBe(pay.haul);
      expect(scrap.find ?? 0).toBe(pay.find);
      expect(scrap.total - scrap.salvage).toBe(pay.total);
      expect(total(g, h)).toBe(scrap.total);
      expect(finishSquadHorde(g, h).stock.scrap).toBe(scrap.now);
    }
  });

  it('a replay counts too', () => {
    const g = camp([F3, H3], 6, 0);
    const h = won(g, 3, 2);
    expect(squadScrap(g, h).haul).toBe(Math.floor((winScrap(2) * 30) / 100));
    expect(total(g, h)).toBe(squadScrap(g, h).total);
    expect(total(g, h)).toBeGreaterThan(winScrap(2));
  });

  it('a replay past the drop cap counts too', () => {
    const base = camp([H3], 6, 0);
    const g = { ...base, farm: { ...base.farm, replays: 1_000_000 } };
    const h = won(g, 3, 2);
    expect(total(g, h)).toBe(winScrap(2) + Math.floor((winScrap(2) * 30) / 100));
  });

  it('a loss pays nothing', () => {
    const g = camp([F3, H3], 30, 10);
    const h = { ...won(g), outcome: 'lost' as const };
    expect(squadScrap(g, h)).toEqual({ total: 0, salvage: 0, now: 10 });
    expect(finishSquadHorde(g, h).stock.scrap).toBe(10);
  });

  it('a node bought on the result screen counts from the next horde (the fight’s own tech)', () => {
    const g = camp(undefined, 30, 0);
    const h = won(g);
    const bought = { ...g, tech: [H3] };
    expect(total(bought, h)).toBe(winScrap(30));
    expect('haul' in squadScrap(bought, h)).toBe(false);
  });

  it('an unresearched win pays exactly the win, and the figures match the old ones', () => {
    const g = camp(undefined, 30, 0);
    const h = won(g);
    // No haul or find key at all: the result is what it was before (the golden digests read it).
    expect(squadScrap(g, h)).toEqual({ total: 256, salvage: 0, now: 256 });
    expect(total(g, h)).toBe(256);
  });

  it('a win under the Scrap cap shrinks Find then Haul so the parts never add past the total', () => {
    const g = camp([F3, H3], 30, 0);
    let h = won(g);
    for (let seed = 1; winPay(h).find === 0; seed++) h = won(g, seed);
    const pay = winPay(h);
    const near = { ...g, stock: { ...g.stock, scrap: MAX_COUNT - pay.win - 10 } };
    const s = squadScrap(near, h);
    expect(s.total).toBe(pay.win + 10);
    expect(s.haul).toBe(10);
    expect('find' in s).toBe(false);
    expect(finishSquadHorde(near, h).stock.scrap).toBe(MAX_COUNT);
  });
});
