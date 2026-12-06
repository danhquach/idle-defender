// ID-312 (design "Research Center: Logistics"): the Card pick nodes. Extra Reroll I / II / III add
// 1 / 2 / 3 Rerolls to the horde's 3 and Extra Ban I / II add 1 / 2 Bans to its 1 (the highest
// researched counts, not the sum), read from the fight's own tech set; a game with none of them
// plays as before.
import { describe, expect, it } from 'vitest';
import {
  banCard,
  banLock,
  bansLeft,
  rerollLock,
  rerollOffer,
  rerollsLeft,
  secondLookRerolls,
  rollOffer,
  skipOffer,
} from './cards.ts';
import { recruit } from './camp.ts';
import { BAN, REROLL } from './data.ts';
import { TECH, TECH_FX, TECH_GROUPS, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import { startSquadHorde } from './hordeonly.ts';
import { createRng } from './rng.ts';
import { cleanTech, researchTech, techRefusal } from './techtree.ts';

const NOW = 1_700_000_000_000;
const ER1: TechId = 'extra-reroll-1';
const ER2: TechId = 'extra-reroll-2';
const ER3: TechId = 'extra-reroll-3';
const EB1: TechId = 'extra-ban-1';
const EB2: TechId = 'extra-ban-2';
const REROLLS = [ER1, ER2, ER3];
const BANS = [EB1, EB2];

/** A horde-only game at Horde `next` with two survivors, `tech` researched and Scrap to spend. */
function camp(tech?: TechId[], scrap = 99_999, next = 1): GameState {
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

const fight = (tech?: TechId[], seed = 7): HordeState => startSquadHorde(camp(tech), seed, NOW);

describe('the nodes', () => {
  it('are five in the Logistics tab, rows Reroll and Ban (and, since ID-345, Block) in the first group (Card pick), appended in order', () => {
    expect(TECH_TABS.logistics.slice(0, 3)).toEqual(['reroll', 'ban', 'block']);
    expect(TECH_GROUPS[0]).toEqual({ id: 'card-pick', branches: ['reroll', 'ban', 'block'] });
    // ID-313 appends six more after them, ID-314 nine, ID-315 eight, ID-316, ID-317, ID-318, ID-319 and ID-334 one each, ID-345 two.
    expect(TECH_IDS.slice(-35, -30)).toEqual([ER1, ER2, ER3, EB1, EB2]);
  });

  it('cost 300 / 800 / 2,000 and 500 / 1,500 Scrap (5,100 in all), each tier needing the one below', () => {
    expect(TECH[ER1]).toEqual({ branch: 'reroll', tier: 1, cost: 300, needs: [] });
    expect(TECH[ER2]).toEqual({ branch: 'reroll', tier: 2, cost: 800, needs: [ER1] });
    expect(TECH[ER3]).toEqual({ branch: 'reroll', tier: 3, cost: 2000, needs: [ER2] });
    expect(TECH[EB1]).toEqual({ branch: 'ban', tier: 1, cost: 500, needs: [] });
    expect(TECH[EB2]).toEqual({ branch: 'ban', tier: 2, cost: 1500, needs: [EB1] });
    expect([...REROLLS, ...BANS].reduce((n, id) => n + TECH[id].cost, 0)).toBe(5100);
  });

  it('Card pick, with Card Block I to III (500 + 1,500 + 3,000), comes to 10,100 Scrap', () => {
    expect(
      [...REROLLS, ...BANS, 'card-block-1', 'card-block-2', 'card-block'].reduce(
        (n, id) => n + TECH[id as TechId].cost,
        0,
      ),
    ).toBe(10_100);
  });

  it('give +1 / +2 / +3 Rerolls and +1 / +2 Bans in the table', () => {
    expect(TECH_FX.rerolls).toEqual({ [ER1]: 1, [ER2]: 2, [ER3]: 3 });
    expect(TECH_FX.bans).toEqual({ [EB1]: 1, [EB2]: 2 });
  });

  it('research like any node: Scrap off, the prerequisite first, no refund', () => {
    expect(techRefusal(camp(undefined, 5000), ER2)).toMatchObject({
      ok: false,
      code: 'needs-tech',
    });
    expect(techRefusal(camp(undefined, 299), ER1)).toMatchObject({ ok: false, code: 'tech-scrap' });
    const bought = researchTech(camp(undefined, 1000), ER1);
    expect(bought.ok && bought.game.stock.scrap).toBe(700);
    expect(bought.ok && bought.game.tech).toEqual([ER1]);
  });

  it('drop out of a tech list whose prerequisite is missing', () => {
    expect(cleanTech([ER3, EB2], newGame('horde'))).toEqual([]);
    expect(cleanTech([EB2, ER2, ER1, EB1, 'x', 7], newGame('horde'))).toEqual([ER1, ER2, EB1, EB2]);
  });
});

describe('the counts a fight starts with', () => {
  it('are 3 Rerolls and 1 Ban with none researched (and no tech key in the fight)', () => {
    const s = fight();
    expect(REROLL.perHorde).toBe(3);
    expect(BAN.perHorde).toBe(1);
    expect(rerollsLeft(s)).toBe(3);
    expect(bansLeft(s)).toBe(1);
    expect('tech' in s).toBe(false);
  });

  it.each([
    [[ER1], 4],
    [[ER1, ER2], 5],
    [[ER1, ER2, ER3], 6],
  ])('Extra Reroll %j gives %i Rerolls: the highest counts, not the sum', (tech, rerolls) => {
    const s = fight(tech);
    expect(rerollsLeft(s)).toBe(rerolls);
    expect(bansLeft(s)).toBe(1);
  });

  it.each([
    [[EB1], 2],
    [[EB1, EB2], 3],
  ])('Extra Ban %j gives %i Bans: the highest counts, not the sum', (tech, bans) => {
    const s = fight(tech);
    expect(bansLeft(s)).toBe(bans);
    expect(rerollsLeft(s)).toBe(3);
  });

  it('add to a Skip’s Reroll and Second Look’s, as the 3 did', () => {
    const s = fight([ER1, ER2, ER3]);
    expect(rerollsLeft({ ...s, skips: 2 })).toBe(8);
    const look = {
      ...s,
      perks: ['second-look' as const],
      perkLevels: { 'second-look': 3 },
      wave: 2,
    };
    expect(secondLookRerolls(look)).toBeGreaterThan(0);
    expect(rerollsLeft(look)).toBe(6 + secondLookRerolls(look));
  });

  it('count from the next horde: a fight keeps the set it started with', () => {
    const g = camp(undefined, 1000);
    const s = startSquadHorde(g, 7, NOW);
    const bought = researchTech(g, ER1);
    if (!bought.ok) throw new Error('refused');
    expect(rerollsLeft(s)).toBe(3);
    expect(rerollsLeft(startSquadHorde(bought.game, 8, NOW))).toBe(4);
  });

  it('read each horde’s own set: a node bought between hordes counts, none carries over', () => {
    let s = fight([ER1, EB1]);
    s.offer = rollOffer(createRng(3), s);
    s = rerollOffer(s);
    s = banCard(s, 0);
    expect(rerollsLeft(s)).toBe(3);
    expect(bansLeft(s)).toBe(1);
    const next = fight([ER1, EB1], 8);
    expect(rerollsLeft(next)).toBe(4);
    expect(bansLeft(next)).toBe(2);
  });
});

describe('the buttons spend them', () => {
  it('Extra Reroll III allows 6 Rerolls, then refuses', () => {
    let s = fight([ER1, ER2, ER3]);
    s.offer = rollOffer(createRng(5), s);
    for (let i = 0; i < 6; i++) {
      expect(rerollLock(s)).toBeNull();
      s = rerollOffer(s);
    }
    expect(rerollsLeft(s)).toBe(0);
    expect(rerollLock(s)).toEqual({ ok: false, code: 'no-rerolls' });
    // A Skip gives one back.
    s = skipOffer(s);
    expect(rerollsLeft(s)).toBe(1);
  });

  it('Extra Ban II allows 3 Bans, then refuses', () => {
    let s = fight([EB1, EB2]);
    s.offer = rollOffer(createRng(5), s);
    for (let i = 0; i < 3; i++) {
      const at = s.offer!.findIndex((c) => c.kind === 'upgrade');
      expect(banLock(s, at)).toBeNull();
      s = banCard(s, at);
    }
    expect(bansLeft(s)).toBe(0);
    expect(banLock(s, 0)).toEqual({ ok: false, code: 'no-bans' });
  });

  it('with 3 Bans the offer still fills its three cards on the smallest pool (Horde 1, wave 1)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let s = fight([EB1, EB2], seed);
      expect(s.wave).toBe(1);
      s.offer = rollOffer(createRng(seed), s);
      expect(s.offer).toHaveLength(3);
      for (let i = 0; i < 3; i++) {
        const at = s.offer!.findIndex((c) => c.kind === 'upgrade');
        s = banCard(s, at);
        expect(s.offer, `seed ${seed}, ban ${i + 1}`).toHaveLength(3);
      }
      // No banned card is offered again.
      const ids = new Set(s.offer!.flatMap((c) => (c.kind === 'upgrade' ? [c.id] : [])));
      for (const b of s.banned) expect(ids.has(b)).toBe(false);
    }
  });
});

describe('a game without them plays as before', () => {
  it('a researched Logistics node draws no RNG and changes no offer', () => {
    const plain = fight(undefined, 11);
    for (const tech of [
      [ER1, ER2, ER3],
      [EB1, EB2],
      [ER1, EB1],
    ]) {
      const own = fight(tech, 11);
      expect(own.rng).toEqual(plain.rng);
      expect(rollOffer(createRng(9), own)).toEqual(rollOffer(createRng(9), plain));
    }
  });
});
