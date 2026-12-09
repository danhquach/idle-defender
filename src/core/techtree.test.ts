// ID-263: the Research Center's table and buying rules.
import { describe, expect, it } from 'vitest';
import { TECH, TECH_BRANCHES, TECH_CARD, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import {
  cleanTech,
  researchTech,
  techOf,
  techReady,
  techRefusal,
  techState,
  unlocksOf,
} from './techtree.ts';

/** Every mode open (Normal 50 held, Nightmare 50 held), so no grade node is dropped for its mode. */
const OPEN = { hordeNumber: 51, modes: { nightmare: 51, hell: 1 } } as const;
const cleanOpen = (list: readonly unknown[]): TechId[] => cleanTech(list, OPEN);

const withScrap = (scrap: number, tech?: TechId[]): GameState => {
  const g = newGame('horde');
  return { ...g, stock: { ...g.stock, scrap }, ...(tech ? { tech } : {}) };
};

describe('the table', () => {
  it('has 83 nodes in 29 branches, costing 146,300 in all (ID-291: 9, 14,100, the Skills tab; ID-345: 2, 2,000 then Card Block III, 3,000 in place of 1,000, Card Block I and II, the Block row; ID-334: 1, 1,000, Card Block, Ban slot 3; ID-319: 1, 300, Auto Best Gun, the first tool; ID-318: 1, 800, Auto Salvage, the fourth tool; ID-317: 1, 400, Bulk Upgrade, the second tool; ID-316: 1, 600, Auto Combine, the first tool; ID-315: 8, 12,600, Field Training, Swift Patrols and Bargain Crafting; ID-314: 9, 11,800, Recruiter, Gun Runner and Draftsman; ID-313: 6, 8,500, Scrap Find and Haul; ID-312: 5, 5,100, the Logistics card pick; ID-304: 28,000 of it the two gun grades; ID-296: 37, 59,100; 35, 55,600 before; ID-286: 32, 51,600; ID-285: 29, 47,600; ID-284: 14, 25,800)', () => {
    expect(TECH_IDS.length).toBe(83);
    expect(Object.keys(TECH).sort()).toEqual([...TECH_IDS].sort());
    expect(TECH_BRANCHES).toEqual([
      'wall',
      'wire',
      'ammo',
      'mortars',
      'incendiary',
      'shock',
      'toxin',
      'piercing',
      'frag',
      'flashbang',
      'molotov',
      'canister',
      'grades',
      'reroll',
      'ban',
      'block',
      'scrap-find',
      'scrap-haul',
      'recruiter',
      'gun-runner',
      'draftsman',
      'field-training',
      'swift-patrols',
      'bargain-crafting',
      'tools',
      'airstrike-ready',
      'airstrike-fire',
      'gunship-ready',
      'gunship-fire',
    ]);
    expect(TECH_IDS.reduce((sum, id) => sum + TECH[id].cost, 0)).toBe(146300);
    const kit = TECH_IDS.filter((id) => TECH_TABS.kit.includes(TECH[id].branch as never));
    expect(kit.length).toBe(23);
    expect(kit.reduce((sum, id) => sum + TECH[id].cost, 0)).toBe(33300);
    // The first 14 ids keep their place: the order is save format.
    expect(TECH_IDS.slice(0, 14)[13]).toBe('tar-moat');
    expect(
      TECH_IDS.filter(
        (id) =>
          TECH[id].tier < 4 && (TECH_TABS.upgrades as readonly string[]).includes(TECH[id].branch),
      ).reduce((sum, id) => sum + TECH[id].cost, 0),
    ).toBe(9300);
  });

  it('gives each of the three tabs its branches, and every branch to one tab', () => {
    expect(TECH_TABS.upgrades).toEqual(['wall', 'wire', 'ammo', 'mortars']);
    expect(TECH_TABS.kit).toEqual([
      'incendiary',
      'shock',
      'toxin',
      'piercing',
      'frag',
      'flashbang',
      'molotov',
      'canister',
    ]);
    expect(TECH_TABS.grades).toEqual(['grades']);
    expect(TECH_TABS.logistics).toEqual([
      'reroll',
      'ban',
      'block',
      'scrap-find',
      'scrap-haul',
      'recruiter',
      'gun-runner',
      'draftsman',
      'field-training',
      'swift-patrols',
      'bargain-crafting',
      'tools',
    ]);
    expect([
      ...TECH_TABS.upgrades,
      ...TECH_TABS.kit,
      ...TECH_TABS.grades,
      ...TECH_TABS.logistics,
      ...TECH_TABS.skills,
    ]).toEqual([...TECH_BRANCHES]);
  });

  it('an unlock is its card (the node id is the card id) and no card of the pool is gated by it', () => {
    for (const id of [
      'incendiary-rounds',
      'shock-rounds',
      'toxin-rounds',
      'frag-grenades',
      'flashbang',
      'molotov',
      'toxin-canister',
    ] as const) {
      expect(TECH[id].tier).toBe(1);
      expect(TECH[`${id}-mk2`].needs).toEqual([id]);
      expect(TECH[`${id}-mk3`].needs).toEqual([`${id}-mk2`]);
      expect(Object.keys(TECH_CARD)).not.toContain(id);
    }
    expect(TECH_IDS.slice(14)).toEqual([
      'incendiary-rounds',
      'incendiary-rounds-mk2',
      'incendiary-rounds-mk3',
      'shock-rounds',
      'shock-rounds-mk2',
      'shock-rounds-mk3',
      'frag-grenades',
      'frag-grenades-mk2',
      'frag-grenades-mk3',
      'flashbang',
      'flashbang-mk2',
      'flashbang-mk3',
      'molotov',
      'molotov-mk2',
      'molotov-mk3',
      'toxin-rounds',
      'toxin-rounds-mk2',
      'toxin-rounds-mk3',
      'toxin-canister',
      'toxin-canister-mk2',
      'toxin-canister-mk3',
      'piercing-rounds-mk2',
      'piercing-rounds-mk3',
      // ID-304: the gun grades are appended last.
      'grade-legendary',
      'grade-mythic',
      // ID-312: the Logistics card pick, appended last.
      'extra-reroll-1',
      'extra-reroll-2',
      'extra-reroll-3',
      'extra-ban-1',
      'extra-ban-2',
      // ID-313: Scrap Find and Scrap Haul, appended last.
      'scrap-find-1',
      'scrap-find-2',
      'scrap-find-3',
      'scrap-haul-1',
      'scrap-haul-2',
      'scrap-haul-3',
      // ID-314: Recruiter, Gun Runner and Draftsman, appended last.
      'recruiter-1',
      'recruiter-2',
      'recruiter-3',
      'gun-runner-1',
      'gun-runner-2',
      'gun-runner-3',
      'draftsman-1',
      'draftsman-2',
      'draftsman-3',
      // ID-315: Field Training, Swift Patrols and Bargain Crafting, appended last.
      'field-training-1',
      'field-training-2',
      'field-training-3',
      'swift-patrols-1',
      'swift-patrols-2',
      'swift-patrols-3',
      'bargain-crafting-1',
      'bargain-crafting-2',
      // ID-316: the Auto Combine tool, appended last.
      'auto-combine',
      // ID-317: the Bulk Upgrade tool, appended last.
      'bulk-upgrade',
      // ID-318: the Auto Salvage tool, appended last.
      'auto-salvage',
      // ID-319: the Auto Best Gun tool, appended last.
      'auto-best-gun',
      // ID-334: Card Block (the third tier since ID-345), appended last.
      'card-block',
      // ID-345: Card Block I and II, appended last.
      'card-block-1',
      'card-block-2',
      // ID-291: Gunship Run's unlock, then Readiness and Firepower I, II of each skill, appended last.
      'gunship',
      'gunship-ready-1',
      'gunship-ready-2',
      'gunship-fire-1',
      'gunship-fire-2',
      'airstrike-ready-1',
      'airstrike-ready-2',
      'airstrike-fire-1',
      'airstrike-fire-2',
    ]);
  });

  it('Piercing Rounds is no slot card: its row has no unlock, Mk II needs nothing and Mk III needs Mk II (ID-296)', () => {
    expect(TECH['piercing-rounds-mk2']).toMatchObject({ branch: 'piercing', tier: 2, needs: [] });
    expect(TECH['piercing-rounds-mk3']).toMatchObject({
      branch: 'piercing',
      tier: 3,
      needs: ['piercing-rounds-mk2'],
    });
    expect(TECH_IDS.filter((id) => TECH[id].branch === 'piercing')).toHaveLength(2);
    expect(Object.keys(TECH_CARD)).not.toContain('piercing-rounds');
  });

  it('puts each prerequisite before its node, one tier below, in the same branch', () => {
    TECH_IDS.forEach((id, i) => {
      const { needs, tier, branch } = TECH[id];
      if (tier === 1) return expect(needs).toEqual([]);
      // Piercing Rounds' Mk II (ID-296) has no unlock before it, so nothing to need.
      if (id === 'piercing-rounds-mk2') return expect(needs).toEqual([]);
      // A tool (ID-316) needs nothing: its tier is its chart slot, open from the start.
      if (branch === 'tools') return expect(needs).toEqual([]);
      // Skills (ID-291): the Airstrike is free, so its I nodes need nothing; Gunship Run's I nodes need its unlock,
      // which sits on the first row, so Firepower I's one parent is another row's. II needs I, a tier below.
      if (id === 'airstrike-ready-1' || id === 'airstrike-fire-1') return expect(needs).toEqual([]);
      if (id === 'gunship-ready-1' || id === 'gunship-fire-1') {
        expect(needs).toEqual(['gunship']);
        return expect(TECH.gunship.tier).toBe(tier - 1);
      }
      expect(needs.length).toBe(tier === 4 ? 2 : 1);
      // Card Block III (ID-345) keeps its first ticket's id, so its prerequisites come after it.
      if (id !== 'card-block') for (const n of needs) expect(TECH_IDS.indexOf(n)).toBeLessThan(i);
      // The first parent is the same-row one, a tier below; a combo's second is another row's.
      expect(TECH[needs[0]!].branch).toBe(branch);
      if (tier < 4) expect(TECH[needs[0]!].tier).toBe(tier - 1);
    });
    expect(unlocksOf('reinforced-wall')).toEqual(['steel-plating']);
    expect(unlocksOf('spiked-wall')).toEqual(['wall-machine-gun', 'tar-moat']);
    expect(unlocksOf('steel-plating')).toEqual(['spiked-wall', 'shock-net']);
    expect(unlocksOf('wall-machine-gun')).toEqual([]);
  });
});

describe('states and refusals', () => {
  it('a Tier 1 node is open, the next locked until it is bought, a bought one done', () => {
    const g = withScrap(0);
    expect(techOf(g)).toEqual([]);
    expect(techState(g, 'razor-wire')).toBe('open');
    expect(techState(g, 'thick-coils')).toBe('locked');
    expect(techState(withScrap(0, ['razor-wire']), 'thick-coils')).toBe('open');
    expect(techState(withScrap(0, ['razor-wire']), 'razor-wire')).toBe('done');
  });

  it('refuses in order: already researched, prerequisite, then Scrap', () => {
    expect(techRefusal(withScrap(0, ['razor-wire']), 'razor-wire')).toEqual({
      ok: false,
      code: 'researched',
    });
    expect(techRefusal(withScrap(0), 'thick-coils')).toEqual({
      ok: false,
      code: 'needs-tech',
      node: 'razor-wire',
    });
    expect(techRefusal(withScrap(599, ['razor-wire']), 'thick-coils')).toEqual({
      ok: false,
      code: 'tech-scrap',
      need: 600,
    });
    expect(techRefusal(withScrap(600, ['razor-wire']), 'thick-coils')).toBeNull();
    expect(techRefusal(withScrap(9e9), '__proto__' as TechId)).toEqual({
      ok: false,
      code: 'unknown-tech',
    });
  });
});

const COMBOS: [TechId, [TechId, TechId]][] = [
  ['wall-machine-gun', ['armour-piercing', 'spiked-wall']],
  ['shock-net', ['electric-wire', 'steel-plating']],
  ['tar-moat', ['napalm-mortar', 'spiked-wall']],
];
/** Every node but the combos, so only a combo's own rule decides. */
const TIERS_1_3 = TECH_IDS.filter((id) => TECH[id].tier < 4 || TECH[id].branch === 'tools');

describe('Tier 4 combos (ID-264)', () => {
  for (const [id, [a, b]] of COMBOS) {
    it(`${id}: refused with neither parent or one, naming the first missing; open with both`, () => {
      // None of the two parents: the first is named.
      const none = withScrap(1e9, ['razor-wire']);
      expect(techRefusal(none, id)).toEqual({ ok: false, code: 'needs-tech', node: a });
      expect(techState(none, id)).toBe('locked');
      // A has its own chain; give A's chain without B's, and B's without A's.
      const chain = (x: TechId): TechId[] => {
        const out: TechId[] = [];
        const walk = (n: TechId): void => {
          for (const p of TECH[n].needs) walk(p);
          if (!out.includes(n)) out.push(n);
        };
        walk(x);
        return out;
      };
      const withA = cleanOpen(chain(a));
      const withB = cleanOpen(chain(b));
      expect(withA).toContain(a);
      expect(withB).toContain(b);
      expect(techRefusal(withScrap(1e9, withA), id)).toEqual({
        ok: false,
        code: 'needs-tech',
        node: b,
      });
      expect(techRefusal(withScrap(1e9, withB), id)).toEqual({
        ok: false,
        code: 'needs-tech',
        node: a,
      });
      expect(techState(withScrap(1e9, withA), id)).toBe('locked');
      const both = cleanOpen([...chain(a), ...chain(b)]);
      expect(techRefusal(withScrap(TECH[id].cost - 1, both), id)).toEqual({
        ok: false,
        code: 'tech-scrap',
        need: TECH[id].cost,
      });
      expect(techRefusal(withScrap(TECH[id].cost, both), id)).toBeNull();
      expect(techState(withScrap(0, both), id)).toBe('open');
      const bought = researchTech(withScrap(TECH[id].cost, both), id);
      expect(bought.ok && bought.game.tech).toEqual(cleanOpen([...both, id]));
    });
  }

  it('cleanTech drops all three combos when Reinforced Wall goes (the wall chain feeds them), and a combo before its parents', () => {
    const all = [...TECH_IDS];
    expect(cleanOpen(all)).toEqual(all);
    const noWall = all.filter((id) => id !== 'reinforced-wall');
    expect(cleanOpen(noWall)).toEqual(
      TIERS_1_3.filter((id) => !['reinforced-wall', 'steel-plating', 'spiked-wall'].includes(id)),
    );
    expect(cleanOpen(['wall-machine-gun', 'shock-net', 'tar-moat'])).toEqual([]);
    // One parent short: the combo goes, its other parents stay.
    expect(cleanOpen(all.filter((id) => id !== 'armour-piercing'))).not.toContain(
      'wall-machine-gun',
    );
    expect(cleanOpen(all.filter((id) => id !== 'armour-piercing'))).toContain('tar-moat');
  });

  it('a combo is not a prerequisite of anything and ends the chart (unlocks none)', () => {
    for (const [id] of COMBOS) expect(unlocksOf(id)).toEqual([]);
  });
});

describe('researchTech', () => {
  it('takes exactly the cost, returns a new game, and leaves the old one alone', () => {
    const g = withScrap(1000);
    const frozen = JSON.stringify(g);
    const r = researchTech(g, 'reinforced-wall');
    expect(r.ok && r.cost).toBe(200);
    expect(r.ok && r.game.stock.scrap).toBe(800);
    expect(r.ok && r.game.tech).toEqual(['reinforced-wall']);
    expect(JSON.stringify(g)).toBe(frozen);
    const exact = researchTech(withScrap(200), 'reinforced-wall');
    expect(exact.ok && exact.game.stock.scrap).toBe(0);
  });

  it('keeps the list in table order whatever order it is bought in', () => {
    let g = withScrap(1e6);
    for (const id of ['hand-loads', 'razor-wire', 'quick-mortars', 'reinforced-wall'] as const) {
      const r = researchTech(g, id);
      if (!r.ok) throw new Error(r.code);
      g = r.game;
    }
    expect(g.tech).toEqual(['reinforced-wall', 'razor-wire', 'hand-loads', 'quick-mortars']);
  });

  it('refuses without spending, and a refused buy returns the reason', () => {
    const r = researchTech(withScrap(100), 'reinforced-wall');
    expect(r).toEqual({ ok: false, code: 'tech-scrap', need: 200 });
  });

  it('a game with nothing researched has no tech key', () => {
    expect('tech' in newGame('horde')).toBe(false);
  });
});

describe('techReady (the top bar’s dot)', () => {
  it('is on only while an open node is affordable', () => {
    expect(techReady(withScrap(199))).toBe(false);
    expect(techReady(withScrap(200))).toBe(true);
    expect(techReady(withScrap(1e9, [...TECH_IDS]))).toBe(false);
    // With every Tier 1 node of the four Upgrades branches and the five unlocks bought, only Tier 2 is
    // open: 300 (Quick Mortars) is gone, 600 is the least.
    const tier1: TechId[] = [
      'reinforced-wall',
      'razor-wire',
      'hand-loads',
      'quick-mortars',
      'incendiary-rounds',
      'shock-rounds',
      'toxin-rounds',
      'frag-grenades',
      'flashbang',
      'molotov',
      'toxin-canister',
      // The Logistics first nodes (300 to 600) are bought too: their Tier 2 (800, 1,500) is dearer than 600.
      'extra-reroll-1',
      'extra-ban-1',
      'scrap-find-1',
      'scrap-haul-1',
      'recruiter-1',
      'gun-runner-1',
      'draftsman-1',
      'field-training-1',
      'swift-patrols-1',
      'bargain-crafting-1',
      'auto-combine',
      'bulk-upgrade',
      'auto-salvage',
      'auto-best-gun',
      'card-block-1',
    ];
    // The new unlocks open a node at 500: the dot is lit by them too.
    expect(
      techReady(withScrap(500, ['reinforced-wall', 'razor-wire', 'hand-loads', 'quick-mortars'])),
    ).toBe(true);
    expect(techReady(withScrap(599, tier1))).toBe(false);
    expect(techReady(withScrap(600, tier1))).toBe(true);
  });
});

describe('cleanTech', () => {
  it('keeps known ids once each in table order and drops what lost its prerequisite', () => {
    expect(cleanOpen([...TECH_IDS].reverse())).toEqual([...TECH_IDS]);
    expect(cleanOpen(['spiked-wall', 'steel-plating'])).toEqual([]);
    expect(
      cleanOpen(['steel-plating', 'reinforced-wall', 'reinforced-wall', 'x', 7, null]),
    ).toEqual(['reinforced-wall', 'steel-plating']);
  });
});
