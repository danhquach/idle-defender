// ID-346 (design "Card index"): the Menu's list of every upgrade card with its unlock. One pure function reads
// core's own rules, so these tests pin it to them: every card a fight can offer is in it once, "unlocked" agrees
// with the fight's pool and the kit check on a fresh, a mid and a late save, and it changes nothing.
import { describe, expect, it } from 'vitest';
import {
  AMMO_CARDS,
  isModeCard,
  isResearchCard,
  isTechCard,
  THROWABLE_CARDS,
  UPGRADE_IDS,
  UPGRADES,
} from './cards.ts';
import { CARD_INDEX_CATEGORIES, GATED_CARDS, cardIndex, type CardRow } from './cardindex.ts';
import { BOSS_UNLOCKS, MODE_CARDS, MODE_UNLOCKS } from './data.ts';
import { TECH, TECH_CARD, TECH_IDS } from './techdata.ts';
import { newGame, type GameState } from './game.ts';
import type { UpgradeId } from './hordetypes.ts';
import {
  BLOCK_POOL,
  fightCards,
  kitCards,
  poolCards,
  SQUAD_CARDS,
  squadUnlocks,
} from './hordeonly.ts';
import { HIGHER_MODES, openModes } from './modes.ts';

type Save = Pick<GameState, 'hordeNumber' | 'mode' | 'modes' | 'tech'>;
const camp = (over: Partial<Save>): GameState => ({ ...newGame('horde'), ...over });

const FRESH = camp({});
/** Horde 51 on Normal (both boss cards, Nightmare open), Nightmare at 11 (its Horde 10 card), Wall Machine Gun and two kit cards. */
const MID = camp({
  hordeNumber: 51,
  modes: { nightmare: 11 },
  tech: ['wall-machine-gun', 'incendiary-rounds', 'frag-grenades'],
});
/** Every mode open and beaten through 30, every node researched. */
const LATE = camp({ hordeNumber: 61, modes: { nightmare: 51, hell: 31 }, tech: [...TECH_IDS] });
const SAVES: readonly [string, GameState][] = [
  ['fresh', FRESH],
  ['mid', MID],
  ['late', LATE],
];

const row = (rows: CardRow[], id: UpgradeId): CardRow => rows.find((r) => r.card === id)!;
const ids = (rows: CardRow[]): UpgradeId[] => rows.map((r) => r.card);

describe('card index: the list (ID-346)', () => {
  it.each(SAVES)('every offerable card appears exactly once, recruit cards never (%s)', (_n, g) => {
    const rows = cardIndex(g);
    expect(new Set(ids(rows)).size).toBe(rows.length);
    expect([...ids(rows)].sort()).toEqual([...BLOCK_POOL].sort());
    // Every upgrade card but the full game's power cards: the horde-only fight offers nothing else.
    expect([...ids(rows)].sort()).toEqual(
      UPGRADE_IDS.filter((id) => UPGRADES[id].category !== 'power').sort(),
    );
    expect(rows.length).toBe(33);
  });

  it('holds every card any fight pool can hold, in any mode and with every node', () => {
    const listed = new Set(ids(cardIndex(LATE)));
    for (const mode of ['normal', 'nightmare', 'hell'] as const) {
      const g = camp({ ...LATE, mode: mode === 'normal' ? undefined : mode });
      for (const id of fightCards(g)) expect(listed.has(id), id).toBe(true);
    }
  });

  it('is grouped by category in a fixed order, the same on every call', () => {
    const rows = cardIndex(FRESH);
    const at = rows.map((r) => CARD_INDEX_CATEGORIES.indexOf(r.category));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(ids(cardIndex(LATE))).toEqual(ids(rows));
    for (const r of rows) expect(r.category).toBe(UPGRADES[r.card].category);
  });

  it('reads the game and changes nothing', () => {
    const before = JSON.stringify(LATE);
    cardIndex(LATE);
    expect(JSON.stringify(LATE)).toBe(before);
  });
});

/** The boss unlocks that are cards: Horde 20's `field-repairs` is a skill on Repair Crew (ID-352). */
const bossCards = () =>
  Object.entries(BOSS_UNLOCKS).filter(
    (e): e is [string, Exclude<(typeof e)[1], 'field-repairs'>] => e[1] !== 'field-repairs',
  );

describe('card index: what unlocks each card (ID-346)', () => {
  it('the cards with a condition are exactly the boss, mode, Tier 4, ammo and throwable cards', () => {
    const expected = BLOCK_POOL.filter(
      (id) =>
        isResearchCard(id) ||
        isModeCard(id) ||
        isTechCard(id) ||
        AMMO_CARDS.includes(id) ||
        THROWABLE_CARDS.includes(id),
    );
    const gated = cardIndex(FRESH).filter((r) => r.unlock !== null);
    expect(ids(gated).sort()).toEqual([...expected].sort());
    expect([...GATED_CARDS].sort()).toEqual([...expected].sort());
  });

  it('every gated source card has the kind of condition its source implies', () => {
    const rows = cardIndex(FRESH);
    for (const card of bossCards().map(([, c]) => c))
      expect(row(rows, card).unlock?.kind, card).toBe('boss');
    for (const card of MODE_CARDS) expect(row(rows, card).unlock?.kind, card).toBe('mode');
    for (const card of Object.values(TECH_CARD))
      expect(row(rows, card).unlock?.kind, card).toBe('research');
    for (const card of [...AMMO_CARDS, ...THROWABLE_CARDS])
      expect(row(rows, card).unlock?.kind, card).toBe('start');
  });

  it('a free card is open from the start; the rest follow the rules', () => {
    const rows = cardIndex(FRESH);
    const free = rows.filter((r) => r.unlock === null);
    expect(free.length).toBe(33 - GATED_CARDS.length);
    expect(free.every((r) => r.unlocked)).toBe(true);
    expect(rows.filter((r) => r.unlocked).length).toBe(free.length + 7);
  });

  it('boss cards name their Horde', () => {
    for (const [n, card] of bossCards()) {
      expect(row(cardIndex(FRESH), card).unlock).toEqual({ kind: 'boss', horde: Number(n) });
      expect(row(cardIndex(FRESH), card).unlocked).toBe(false);
    }
    expect(row(cardIndex(camp({ hordeNumber: 11 })), 'hollow-points').unlocked).toBe(true);
    // Field Repairs (ID-352) is the skill Repair Crew gives, not a card: no row, and Repair Crew is free.
    expect(cardIndex(FRESH).map((r) => r.card as string)).not.toContain('field-repairs');
    expect(cardIndex(FRESH).map((r) => r.card as string)).not.toContain('patch-up');
    expect(row(cardIndex(FRESH), 'repair-crew')).toMatchObject({ unlocked: true, unlock: null });
  });

  it('mode cards name their mode and Horde, and whether the mode is open', () => {
    for (const mode of HIGHER_MODES) {
      for (const [n, card] of Object.entries(MODE_UNLOCKS[mode])) {
        const r = row(cardIndex(FRESH), card);
        expect(r.unlock).toEqual({ kind: 'mode', mode, horde: Number(n), modeOpen: false });
        expect(r.unlocked).toBe(false);
      }
    }
    // Normal 51 opens Nightmare; Hell stays locked until Nightmare 50.
    const open = cardIndex(camp({ hordeNumber: 51, modes: { nightmare: 21 } }));
    expect(row(open, 'cauterise').unlock).toMatchObject({ modeOpen: true });
    expect(row(open, 'cauterise').unlocked).toBe(true);
    expect(row(open, 'momentum').unlocked).toBe(false);
    expect(row(open, 'gas-masks').unlock).toMatchObject({ modeOpen: false });
    // A mode card stays unlocked whatever mode is being played.
    const played = cardIndex(
      camp({ hordeNumber: 51, modes: { nightmare: 21 }, mode: 'nightmare' }),
    );
    expect(row(played, 'suppressing-fire').unlocked).toBe(true);
    expect(row(cardIndex(MID), 'suppressing-fire').unlocked).toBe(true);
    expect(row(cardIndex(MID), 'cauterise').unlocked).toBe(false);
  });

  it('research cards name their node, which exists', () => {
    for (const r of cardIndex(FRESH)) {
      if (r.unlock?.kind !== 'research' && r.unlock?.kind !== 'start') continue;
      expect(r.unlock.node).toBe(r.card);
      expect(r.unlock.node in TECH).toBe(true);
    }
    for (const id of Object.values(TECH_CARD)) {
      expect(row(cardIndex(FRESH), id).unlocked).toBe(false);
      expect(row(cardIndex(camp({ tech: [id] })), id).unlocked).toBe(true);
    }
  });
});

describe('card index: unlocked agrees with the rules (ID-346)', () => {
  /** What some fight pool the player can reach now can offer: each open mode's pool, less a boss card not yet won. */
  const reachable = (g: GameState): Set<UpgradeId> => {
    const won = squadUnlocks(g) as readonly UpgradeId[];
    const out = new Set<UpgradeId>();
    for (const mode of openModes(g)) {
      const played = camp({ ...g, mode: mode === 'normal' ? undefined : mode });
      for (const id of poolCards(played)) if (!isResearchCard(id) || won.includes(id)) out.add(id);
    }
    return out;
  };

  it.each(SAVES)('unlocked is exactly what some reachable fight pool can offer (%s)', (_n, g) => {
    const can = reachable(g);
    for (const r of cardIndex(g)) expect(r.unlocked, r.card).toBe(can.has(r.card));
  });

  it('the mode cards of a mode that is not open are never unlocked, nor reachable', () => {
    // Normal 11 and Nightmare 31: Nightmare is shut, so no pool holds a mode card even with the Horde number.
    const g = camp({ hordeNumber: 11, modes: { nightmare: 31 } });
    for (const r of cardIndex(g)) if (r.unlock?.kind === 'mode') expect(r.unlocked).toBe(false);
    expect(reachable(g).has('suppressing-fire')).toBe(false);
  });

  it.each(SAVES)('boss cards follow the Horde (%s)', (_n, g) => {
    const rows = cardIndex(g);
    for (const [n, card] of bossCards()) {
      expect(row(rows, card).unlocked).toBe(Number(n) <= g.hordeNumber - 1);
    }
  });

  it.each(SAVES)(
    'an ammo card or throwable is unlocked; its start line follows the kit check (%s)',
    (_n, g) => {
      const rows = cardIndex(g);
      const open = [...kitCards(g, 'ammo'), ...kitCards(g, 'throwable')];
      const kit = rows.filter((r) => r.unlock?.kind === 'start');
      expect(kit.length).toBe(7);
      for (const r of kit) {
        expect(r.unlocked, r.card).toBe(true);
        expect(poolCards(g)).toContain(r.card);
        expect(r.unlock).toEqual({
          kind: 'start',
          node: r.card,
          researched: open.includes(r.card),
        });
      }
    },
  );

  it('counts: 23 of 33 unlocked on a fresh save, 33 on a late one', () => {
    expect(cardIndex(FRESH).filter((r) => r.unlocked).length).toBe(23);
    expect(cardIndex(LATE).every((r) => r.unlocked)).toBe(true);
    // Mid: 23 + Heavy Rounds (Field Repairs is no card, ID-352) + Nightmare 10 + Wall Machine Gun.
    expect(cardIndex(MID).filter((r) => r.unlocked).length).toBe(23 + 1 + 1 + 1);
  });

  it('every free card is in the plain pool and the pool never lists a card the index lacks', () => {
    const free = cardIndex(FRESH).filter((r) => r.unlock === null);
    for (const r of free) expect(SQUAD_CARDS.includes(r.card)).toBe(true);
    for (const [, g] of SAVES)
      for (const id of poolCards(g)) expect(ids(cardIndex(g))).toContain(id);
  });
});
