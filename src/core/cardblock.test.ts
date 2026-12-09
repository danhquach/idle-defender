// ID-334, ID-345 (design "Research Center: Logistics", Card Block): up to 2 / 4 / 6 upgrade cards (by the tier
// owned) the player keeps out of every fight's offers. The nodes are the Block row's three tiers; the list is read by `startSquadHorde`, which takes
// the blocked cards out of the fight's own card pool, so the offer, a Reroll's refill, a Ban's refill and a
// Skip's pick all obey it. With none blocked a fight is exactly the plain game's.
import { describe, expect, it } from 'vitest';
import { blockCapOf, blocksOf, capOf, cleanBlocks, nextTier, toggleBlock } from './cardblock.ts';
import {
  banCard,
  banLock,
  bansLeft,
  chooseCard,
  eligible,
  rerollLock,
  rerollOffer,
  rerollsLeft,
  rollOffer,
  skipOffer,
  UPGRADE_IDS,
  UPGRADES,
} from './cards.ts';
import { recruit } from './camp.ts';
import { CARD_BLOCK, TECH, TECH_IDS, TECH_TABS, type TechId } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import { tick } from './horde.ts';
import type { HordeState, UpgradeId } from './hordetypes.ts';
import {
  BLOCK_POOL,
  blockChoices,
  fightCards,
  poolCards,
  SQUAD_CARDS,
  startSquadHorde,
} from './hordeonly.ts';
import { createRng } from './rng.ts';
import { playSquadHorde, squadPick } from './sim.ts';
import { researchTech } from './techtree.ts';

const NOW = 1_700_000_000_000;
const CB: TechId = 'card-block';

/** A horde-only game at Horde `next` with two survivors, `tech` researched, `blocks` blocked. */
function camp(tech?: TechId[], blocks?: UpgradeId[], next = 1): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: next,
    stock: { ...g.stock, scrap: 99_999 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(tech ? { tech } : {}),
    ...(blocks ? { cardBlock: blocks } : {}),
  };
}

/** The pool's repeatable cards (no levels): the ones that keep an offer from running dry. */
const REPEATABLE = SQUAD_CARDS.filter((id) => UPGRADES[id].levels === null);
/** Six levelled cards of the plain pool, the first six. */
const SIX = SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null).slice(
  0,
  CARD_BLOCK.tiers[0].cap,
);

const ids = (offer: HordeState['offer']): UpgradeId[] =>
  (offer ?? []).flatMap((c) => (c.kind === 'upgrade' ? [c.id] : []));

/**
 * One whole scripted fight: every Reroll and Ban used on each offer, then the scripted pick (or Skip on an
 * empty offer). Returns every card shown and every card picked.
 */
function scriptedFight(game: GameState, seed: number): { shown: UpgradeId[]; picks: UpgradeId[] } {
  let s = startSquadHorde(game, seed, NOW);
  const shown: UpgradeId[] = [];
  const picks: UpgradeId[] = [];
  while (s.outcome === 'fighting') {
    if (!s.offer) {
      s = tick(s, 60);
      continue;
    }
    shown.push(...ids(s.offer));
    while (rerollLock(s) === null) {
      s = rerollOffer(s);
      shown.push(...ids(s.offer));
    }
    while (bansLeft(s) > 0 && s.offer!.some((c) => c.kind === 'upgrade')) {
      s = banCard(
        s,
        s.offer!.findIndex((c) => c.kind === 'upgrade'),
      );
      shown.push(...ids(s.offer));
    }
    if (s.offer!.length === 0) s = skipOffer(s);
    else {
      picks.push(...ids([s.offer![squadPick(s)]!]));
      s = chooseCard(s, squadPick(s));
    }
  }
  return { shown, picks };
}

const CB1: TechId = 'card-block-1';
const CB2: TechId = 'card-block-2';

describe('the nodes (ID-345: three tiers on the Block row)', () => {
  it('are Card Block I, II and III: 500 / 1,500 / 3,000 Scrap, each needing the tier before, on their own row, appended last', () => {
    expect(TECH[CB1]).toEqual({ branch: 'block', tier: 1, cost: 500, needs: [] });
    expect(TECH[CB2]).toEqual({ branch: 'block', tier: 2, cost: 1500, needs: [CB1] });
    expect(TECH[CB]).toEqual({ branch: 'block', tier: 3, cost: 3000, needs: [CB2] });
    expect(TECH_IDS.slice(-12, -9)).toEqual([CB, CB1, CB2]);
    expect(TECH_TABS.logistics).toContain('block');
    expect(CARD_BLOCK.tiers.map((t) => t.cap)).toEqual([6, 4, 2]);
    expect(CARD_BLOCK.tiers.map((t) => [t.id, t.cap])).toEqual([
      [CB, 6],
      [CB2, 4],
      [CB1, 2],
    ]);
  });

  it('cap is the highest tier owned: 0, 2, 4, 6', () => {
    expect(capOf([])).toBe(0);
    expect(capOf(['bulk-upgrade'])).toBe(0);
    expect(capOf([CB1])).toBe(2);
    expect(capOf([CB1, CB2])).toBe(4);
    expect(capOf([CB1, CB2, CB])).toBe(6);
    expect(blockCapOf(camp([CB1, CB2]))).toBe(4);
    expect(nextTier([CB1])).toBe(CB2);
    expect(nextTier([CB1, CB2])).toBe(CB);
    expect(nextTier([CB1, CB2, CB])).toBeNull();
    expect(nextTier([])).toBeNull();
  });

  it('research like any node: Scrap off, the tier before first, no refund', () => {
    const g = camp(undefined);
    const rich = { ...g, stock: { ...g.stock, scrap: 5000 } };
    expect(researchTech(rich, CB2)).toMatchObject({ ok: false, code: 'needs-tech', node: CB1 });
    expect(researchTech(rich, CB)).toMatchObject({ ok: false, code: 'needs-tech', node: CB2 });
    expect(researchTech({ ...g, stock: { ...g.stock, scrap: 499 } }, CB1)).toMatchObject({
      ok: false,
      code: 'tech-scrap',
    });
    let now: GameState = rich;
    for (const [id, left] of [
      [CB1, 4500],
      [CB2, 3000],
      [CB, 0],
    ] as const) {
      const bought = researchTech(now, id);
      if (!bought.ok) throw new Error(bought.code);
      expect(bought.game.stock.scrap).toBe(left);
      now = bought.game;
    }
    // Table order, III first: the order is save format.
    expect(now.tech).toEqual([CB, CB1, CB2]);
  });
});

describe('toggleBlock', () => {
  const g = camp([CB]);
  const on = (game: GameState, id: UpgradeId): GameState => {
    const r = toggleBlock(game, id, BLOCK_POOL);
    if (!r.ok) throw new Error(r.code);
    return r.game;
  };

  it('blocks and unblocks, keeping pool order whatever order the player tapped in', () => {
    const [a, b, c] = [SIX[2]!, SIX[0]!, SIX[1]!];
    let game = on(on(on(g, a), b), c);
    expect(blocksOf(game)).toEqual([SIX[0], SIX[1], SIX[2]]);
    game = on(game, b);
    expect(blocksOf(game)).toEqual([SIX[1], SIX[2]]);
    // The field goes with the last block.
    game = on(on(game, SIX[1]!), SIX[2]!);
    expect('cardBlock' in game).toBe(false);
  });

  it('twice quickly is on then off, never two entries', () => {
    const once = on(g, SIX[0]!);
    expect(blocksOf(once)).toEqual([SIX[0]]);
    expect(blocksOf(on(once, SIX[0]!))).toEqual([]);
  });

  it('refuses a block over the cap, naming the next tier, but always allows an unblock', () => {
    const more = SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null).slice(0, 7);
    let game = g;
    for (const id of more.slice(0, 6)) game = on(game, id);
    expect(blocksOf(game)).toHaveLength(6);
    expect(toggleBlock(game, more[6]!, BLOCK_POOL)).toEqual({
      ok: false,
      code: 'block-full',
      max: 6,
      next: null,
    });
    expect(blocksOf(on(game, more[0]!))).toHaveLength(5);
  });

  it('refuses before the node (kit-locked) and an id outside the pool (block-card)', () => {
    expect(toggleBlock(camp(), SIX[0]!, BLOCK_POOL)).toEqual({ ok: false, code: 'kit-locked' });
    expect(toggleBlock(g, 'recruit' as UpgradeId, BLOCK_POOL)).toEqual({
      ok: false,
      code: 'block-card',
    });
    expect(toggleBlock(g, 'tank-power' as UpgradeId, BLOCK_POOL)).toMatchObject({
      code: 'block-card',
    });
  });

  it('lets a card the pool no longer holds be unblocked (a Hell card on Normal)', () => {
    const hell = BLOCK_POOL.find((id) => !SQUAD_CARDS.includes(id))!;
    const game = camp([CB], [hell]);
    expect(blocksOf(game)).toEqual([hell]);
    expect(blocksOf(on(game, hell))).toEqual([]);
  });

  it('reads as none while the node is not researched, and drops the list with it', () => {
    expect(blocksOf(camp(undefined, [SIX[0]!]))).toEqual([]);
    expect(blocksOf(camp([CB], [SIX[0]!]))).toEqual([SIX[0]]);
  });
});

describe('cleanBlocks', () => {
  it('cuts a list longer than the owned tier’s cap to it, in pool order (ID-345)', () => {
    const many = [...BLOCK_POOL].slice(0, 9).reverse();
    expect(cleanBlocks(many, [CB1], BLOCK_POOL)).toEqual(BLOCK_POOL.slice(0, 2));
    expect(cleanBlocks(many, [CB1, CB2], BLOCK_POOL)).toEqual(BLOCK_POOL.slice(0, 4));
  });

  it('keeps the first 6 in pool order, whatever the payload order, once each', () => {
    const many = [...BLOCK_POOL].slice(0, 9).reverse();
    expect(cleanBlocks([...many, ...many.slice(0, 2)], [CB], BLOCK_POOL)).toEqual(
      BLOCK_POOL.slice(0, 9).slice(0, 6),
    );
  });

  it('is none without the node, for a non-array and for a payload over twice the pool', () => {
    expect(cleanBlocks([SIX[0]], [], BLOCK_POOL)).toEqual([]);
    expect(cleanBlocks('ricochet', [CB], BLOCK_POOL)).toEqual([]);
    expect(
      cleanBlocks(new Array(2 * BLOCK_POOL.length + 1).fill(SIX[0]), [CB], BLOCK_POOL),
    ).toEqual([]);
  });
});

describe('a fight', () => {
  it('is exactly the plain game’s with nothing researched, empty, or a list whose node is missing', () => {
    const plain = startSquadHorde(camp(), 7, NOW);
    expect(startSquadHorde(camp(undefined, SIX), 7, NOW)).toEqual(plain);
    expect(plain.cardPool).toEqual(poolCards(camp()));
    expect(plain.cardPool).toEqual([...SQUAD_CARDS]);
    // The node alone changes the pool by nothing: the same cards in the same order.
    expect(startSquadHorde(camp([CB]), 7, NOW).cardPool).toEqual(plain.cardPool);
    for (let seed = 1; seed <= 10; seed++) {
      expect(rollOffer(createRng(seed), startSquadHorde(camp([CB]), seed, NOW))).toEqual(
        rollOffer(createRng(seed), startSquadHorde(camp(), seed, NOW)),
      );
    }
  });

  it('holds the pool without the blocked cards, in the same order', () => {
    const game = camp([CB], SIX);
    expect(fightCards(game)).toEqual(poolCards(game).filter((id) => !SIX.includes(id)));
    expect(startSquadHorde(game, 3, NOW).cardPool).toEqual(fightCards(game));
  });

  it('never offers a blocked card across 20 seeded fights, through every Reroll and Ban', () => {
    // Six cards of the plain pool (all in the fight's pool): four levelled and two repeatable.
    const blocks = [...SIX.slice(0, 4), ...REPEATABLE.slice(0, 2)];
    // Horde 3 (ID-366): on the 150 s clock two level-1 survivors fall before their first pick from Horde 5 on (Horde 10, which
    // ID-342 used, offers none); Horde 3 offers about 25 an eight-card fight.
    const game = camp(
      [CB],
      BLOCK_POOL.filter((id) => blocks.includes(id)),
      3,
    );
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const a = scriptedFight(game, seed);
      total += a.shown.length;
      for (const id of [...a.shown, ...a.picks])
        expect(blocks, `seed ${seed}: ${id} was offered`).not.toContain(id);
      // The same seed, list and choices deal the same cards.
      expect(scriptedFight(game, seed)).toEqual(a);
    }
    expect(total).toBeGreaterThan(100);
  }, 60_000);

  it('deals what a pool that simply lacks the card deals: no draw is added', () => {
    const game = camp([CB], [SIX[0]!, SIX[1]!], 6);
    for (let seed = 1; seed <= 20; seed++) {
      const blocked = startSquadHorde(game, seed, NOW);
      const lacking = startSquadHorde(camp([CB]), seed, NOW);
      lacking.cardPool = lacking.cardPool!.filter((id) => id !== SIX[0] && id !== SIX[1]);
      expect(rollOffer(createRng(seed), blocked)).toEqual(rollOffer(createRng(seed), lacking));
    }
  });

  it('with weights from researched nodes stays deterministic', () => {
    const game = camp([CB, 'reinforced-wall', 'razor-wire'], SIX, 6);
    for (let seed = 1; seed <= 10; seed++) {
      const a = rollOffer(createRng(seed), startSquadHorde(game, seed, NOW));
      expect(a).toEqual(rollOffer(createRng(seed), startSquadHorde(game, seed, NOW)));
      for (const id of ids(a)) expect(SIX).not.toContain(id);
    }
  });

  it('keeps its own pool: a change after the start counts from the next fight', () => {
    const g = camp([CB]);
    const s = startSquadHorde(g, 5, NOW);
    const blocked = toggleBlock(g, SIX[0]!, BLOCK_POOL);
    if (!blocked.ok) throw new Error('refused');
    expect(s.cardPool).toContain(SIX[0]);
    expect(startSquadHorde(blocked.game, 5, NOW).cardPool).not.toContain(SIX[0]);
  });

  it('holds a blocked starting card at Lv 1 and never offers its Lv 2', () => {
    const start: UpgradeId = 'incendiary-rounds';
    const base = camp([CB, 'incendiary-rounds'], [start], 3);
    const game = { ...base, kit: { ammo: start } };
    const s0 = startSquadHorde(game, 4, NOW);
    expect(s0.taken).toContain(start);
    // Across whole scripted fights (every Reroll and Ban used), the card is never shown or picked again.
    let shown = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const a = scriptedFight(game, seed);
      shown += a.shown.length;
      expect(a.shown, `seed ${seed}`).not.toContain(start);
      expect(a.picks, `seed ${seed}`).not.toContain(start);
    }
    expect(shown).toBeGreaterThan(50);
  }, 60_000);
});

describe('Bans and the short pool', () => {
  it('pins the smallest pool (Horde 1, wave 1): 17 cards, 4 of them repeatable, and what blocking the repeatables leaves', () => {
    const s = startSquadHorde(camp([CB], REPEATABLE.slice(0, 5)), 1, NOW);
    const open = UPGRADE_IDS.filter((id) => eligible(s, id));
    const plain = UPGRADE_IDS.filter((id) => eligible(startSquadHorde(camp(), 1, NOW), id));
    expect({ plain: plain.length, blocked: open.length, repeatable: REPEATABLE.length }).toEqual({
      plain: 17,
      blocked: 14,
      repeatable: 4,
    });
    // Four blocks (the repeatables) and three Bans still leave more than the offer's three cards.
    expect(open.length - 3).toBeGreaterThanOrEqual(3);
  });

  it('with 6 blocks and 3 Bans the offer still shows three distinct cards, none blocked or banned', () => {
    const blocks = [...REPEATABLE.slice(0, 5), SIX[0]!];
    const game = { ...camp([CB, 'extra-ban-1', 'extra-ban-2'], blocks), hordeNumber: 1 };
    for (let seed = 1; seed <= 40; seed++) {
      let s = startSquadHorde(game, seed, NOW);
      expect(bansLeft(s)).toBe(3);
      s.offer = rollOffer(createRng(seed), s);
      expect(s.offer).toHaveLength(3);
      for (let i = 0; i < 3; i++) {
        s = banCard(
          s,
          s.offer!.findIndex((c) => c.kind === 'upgrade'),
        );
        expect(s.offer, `seed ${seed}, ban ${i + 1}`).toHaveLength(3);
      }
      const shown = ids(s.offer);
      expect(new Set(shown).size).toBe(3);
      for (const id of shown) {
        expect(blocks).not.toContain(id);
        expect(s.banned).not.toContain(id);
      }
    }
  });

  it('a blocked card cannot be banned and costs no Ban: it is never shown', () => {
    const s = startSquadHorde(camp([CB], [SIX[0]!]), 2, NOW);
    s.offer = rollOffer(createRng(2), s);
    expect(ids(s.offer)).not.toContain(SIX[0]);
    expect(banLock(s, 0)).toBeNull();
    expect(bansLeft(s)).toBe(1);
  });
});

describe('a dry pool', () => {
  const game = camp([CB, 'extra-ban-1'], [...REPEATABLE.slice(0, 5), SIX[0]!], 10);

  it('shrinks the offer, then empties it; Skip closes it and gives a Reroll back; Ban leaves the slot empty', () => {
    const levelled = SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null);
    const s = startSquadHorde(game, 3, NOW);
    // Every levelled card but one maxed: only that card can come.
    const last = levelled.find((id) => id !== SIX[0])!;
    s.taken = levelled.filter((id) => id !== last);
    s.wave = 8;
    const left = UPGRADE_IDS.filter((id) => eligible(s, id));
    expect(left).toEqual([last]);
    s.offer = rollOffer(createRng(1), s);
    expect(ids(s.offer)).toEqual([last]);
    // Ban the only card: nothing fills its slot, the pick is empty but open.
    const banned = banCard(s, 0);
    expect(banned.offer).toEqual([]);
    const closed = skipOffer(banned);
    expect(closed.offer).toBeNull();
    expect(closed.skips).toBe(banned.skips + 1);
    // Skip gives a Reroll back ("Skip (+1 reroll)"), as it does with nothing blocked.
    expect(rerollsLeft(closed)).toBe(rerollsLeft(banned) + 1);
    // With the last one maxed too, nothing at all comes.
    s.taken = levelled;
    expect(rollOffer(createRng(1), s)).toEqual([]);
  });

  it('a whole scripted fight with the repeatables blocked finishes: no throw, no loop', () => {
    for (const seed of [1, 2, 3]) {
      const s = playSquadHorde(game, seed);
      expect(s.outcome).not.toBe('fighting');
    }
  }, 60_000);
});

describe('blockChoices', () => {
  it('lists the next fight’s pool in pool order with the blocked marked, a locked boss card left out', () => {
    const game = camp([CB], [SIX[1]!]);
    const rows = blockChoices(game);
    expect(rows.every((r) => r.inPool)).toBe(true);
    expect(rows.find((r) => r.card === SIX[1])?.blocked).toBe(true);
    expect(rows.filter((r) => r.blocked)).toHaveLength(1);
    expect(rows.map((r) => r.card)).not.toContain('hollow-points');
    expect(rows.map((r) => r.card)).not.toContain('field-repairs');
    // A boss card the beaten hordes have unlocked is listed.
    const later = blockChoices(camp([CB], undefined, 60));
    expect(later.map((r) => r.card)).toContain('hollow-points');
    expect(later.length).toBeGreaterThan(rows.length);
  });

  it('lists a blocked mode card with inPool false while on Normal, after the pool, and counts it', () => {
    const hell = BLOCK_POOL.find((id) => !SQUAD_CARDS.includes(id))!;
    const rows = blockChoices(camp([CB], [hell]));
    expect(rows.at(-1)).toEqual({ card: hell, blocked: true, inPool: false });
    expect(rows.filter((r) => r.inPool).map((r) => r.card)).toEqual(
      blockChoices(camp([CB])).map((r) => r.card),
    );
  });

  it('lists a blocked boss card still locked, and a blocked Tier 4 card with no node, as not in the next pool', () => {
    // Horde 1: Hollow Points (a boss card) is not unlocked yet; Tier 4 cards need their nodes.
    const tier4 = BLOCK_POOL.at(-1)!;
    const rows = blockChoices(camp([CB], ['hollow-points', tier4]));
    expect(rows.slice(-2)).toEqual([
      { card: 'hollow-points', blocked: true, inPool: false },
      { card: tier4, blocked: true, inPool: false },
    ]);
    expect(rows.filter((r) => r.inPool)).toEqual(blockChoices(camp([CB])));
    // The Tier 4 card is not in the fight's pool, so blocking it changes nothing in the fight.
    expect(fightCards(camp([CB], [tier4]))).toEqual(poolCards(camp([CB])));
  });

  it('pins the real sizes: the whole pool (24 squad, 6 mode, 3 Tier 4) and the picker’s longest list, 33', () => {
    expect({
      pool: BLOCK_POOL.length,
      squad: SQUAD_CARDS.length,
      repeatable: REPEATABLE.length,
    }).toEqual({
      pool: 33,
      squad: 24,
      repeatable: 4,
    });
    // Every mode and boss card open and all three Tier 4 nodes researched: every card is listed.
    const full: GameState = {
      ...camp([CB, 'wall-machine-gun', 'shock-net', 'tar-moat'], undefined, 51),
      modes: { nightmare: 51, hell: 51 },
      mode: 'hell',
    };
    expect(blockChoices(full)).toHaveLength(33);
    expect(blockChoices(full).map((r) => r.card)).toEqual([...BLOCK_POOL]);
  });
});

describe('the cap by tier (ID-345)', () => {
  const levelled = SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null);
  const fill = (tech: TechId[], n: number): GameState => {
    let game = camp(tech);
    for (const id of levelled.slice(0, n)) {
      const r = toggleBlock(game, id, BLOCK_POOL);
      if (!r.ok) throw new Error(r.code);
      game = r.game;
    }
    return game;
  };

  it('I blocks 2, II 4, III 6; one more is refused with the next tier to research', () => {
    for (const [tech, cap, next] of [
      [[CB1], 2, CB2],
      [[CB1, CB2], 4, CB],
      [[CB1, CB2, CB], 6, null],
    ] as const) {
      const game = fill([...tech], cap);
      expect(blocksOf(game), String(cap)).toHaveLength(cap);
      expect(toggleBlock(game, levelled[cap]!, BLOCK_POOL), String(cap)).toEqual({
        ok: false,
        code: 'block-full',
        max: cap,
        next,
      });
      // An unblock is always allowed.
      expect(toggleBlock(game, levelled[0]!, BLOCK_POOL).ok).toBe(true);
    }
  });

  it('a list over the cap (an old save) is read cut to the cap, in pool order', () => {
    const over = { ...camp([CB1]), cardBlock: levelled.slice(0, 6) };
    expect(blocksOf(over)).toEqual(levelled.slice(0, 2));
    expect(blocksOf({ ...camp([CB1, CB2]), cardBlock: levelled.slice(0, 6) })).toHaveLength(4);
  });

  it('a fight keeps out only the blocks in force', () => {
    const game = fill([CB1], 2);
    const s = startSquadHorde(game, 3, NOW);
    for (const id of blocksOf(game)) expect(s.cardPool).not.toContain(id);
  });

  it('with a tier and nothing blocked the fight is the plain game’s', () => {
    const plain = startSquadHorde(camp(), 5, NOW);
    for (const tech of [[CB1], [CB1, CB2], [CB1, CB2, CB]]) {
      const s = startSquadHorde(camp(tech), 5, NOW);
      expect(s.cardPool).toEqual(plain.cardPool);
      expect(s.offer).toEqual(plain.offer);
    }
  });
});
