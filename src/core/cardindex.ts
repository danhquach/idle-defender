// The Cards index (ID-346, design "Card index"): every upgrade card the shipping game can offer, once,
// with whether the save has it unlocked and what unlocks it. Pure reads of core's own rules (the boss
// unlocks, the mode unlocks, the Tier 4 and kit research nodes): the Menu's list draws it and re-derives
// nothing. No RNG, no state, no new save field. Recruit cards are not upgrade cards and are not listed.
import { AMMO_CARDS, THROWABLE_CARDS, UPGRADES, type CardCategory } from './cards.ts';
import {
  BOSS_UNLOCKS,
  MODE_CARDS,
  MODE_UNLOCKS,
  type HigherMode,
  type ModeCard,
  type ResearchCard,
} from './data.ts';
import { TECH_CARD, type TechId } from './techdata.ts';
import type { UpgradeId } from './hordetypes.ts';
import { BLOCK_POOL, kitCards, squadUnlocks, techCards } from './hordeonly.ts';
import { beatenIn, HIGHER_MODES, modeUnlocked, type ModeProgress } from './modes.ts';
import type { GameState } from './game.ts';

/** The categories in the order the index lists them. */
export const CARD_INDEX_CATEGORIES: readonly CardCategory[] = ['stat', 'behaviour', 'barrier'];

/** A card a boss clear unlocks: the unlock `field-repairs` (ID-352) is a skill on Repair Crew, no card. */
type BossCard = Exclude<ResearchCard, 'field-repairs'>;

/** The cards that have an unlock condition: a boss card, a mode card, a Tier 4 card, an ammo or a throwable. */
export type GatedCard =
  | BossCard
  | ModeCard
  | keyof typeof TECH_CARD
  | 'incendiary-rounds'
  | 'shock-rounds'
  | 'toxin-rounds'
  | 'frag-grenades'
  | 'flashbang'
  | 'molotov'
  | 'toxin-canister';

/**
 * Every gated card, built from the rules' own tables (the boss unlocks, the mode cards, the Tier 4 cards, the
 * ammo and throwable slots). A test checks the typed `GatedCard` (and the words keyed by it) covers all of them.
 */
export const GATED_CARDS: readonly GatedCard[] = [
  ...Object.values(BOSS_UNLOCKS).filter((c): c is BossCard => c !== 'field-repairs'),
  ...MODE_CARDS,
  ...Object.values(TECH_CARD),
  ...(AMMO_CARDS as readonly GatedCard[]),
  ...(THROWABLE_CARDS as readonly GatedCard[]),
];

/**
 * What unlocks a card: beat boss Horde `horde` (on Normal); beat Horde `horde` on `mode` (`modeOpen`:
 * that mode is open yet); or research `node` (the node's id is the card's).
 */
export type CardUnlock =
  | { kind: 'boss'; horde: number }
  | { kind: 'mode'; mode: HigherMode; horde: number; modeOpen: boolean }
  | { kind: 'research'; node: TechId }
  | { kind: 'start'; node: TechId; researched: boolean };

/** A card every save has from the start: no condition. */
export interface FreeCardRow {
  card: UpgradeId;
  category: CardCategory;
  unlocked: true;
  unlock: null;
}

/** A card with an unlock condition, kept in the row once it is met. */
export interface GatedCardRow {
  card: GatedCard;
  category: CardCategory;
  unlocked: boolean;
  unlock: CardUnlock;
}

export type CardRow = FreeCardRow | GatedCardRow;

const isGated = (id: UpgradeId): id is GatedCard =>
  (GATED_CARDS as readonly UpgradeId[]).includes(id);

/** The condition of gated card `id` and whether `game` meets it. */
function gate(
  game: ModeProgress & Pick<GameState, 'tech'>,
  id: GatedCard,
): Omit<GatedCardRow, 'card' | 'category'> {
  const boss = Object.entries(BOSS_UNLOCKS).find(([, card]) => card === id);
  if (boss) {
    return {
      unlocked: (squadUnlocks(game) as readonly UpgradeId[]).includes(id),
      unlock: { kind: 'boss', horde: Number(boss[0]) },
    };
  }
  for (const mode of HIGHER_MODES) {
    for (const [horde, card] of Object.entries(MODE_UNLOCKS[mode])) {
      if (card !== id) continue;
      return {
        // Reachable: the Horde is beaten on a mode that is open (a shut mode cannot be played).
        unlocked: beatenIn(game, mode) >= Number(horde) && modeUnlocked(game, mode),
        unlock: { kind: 'mode', mode, horde: Number(horde), modeOpen: modeUnlocked(game, mode) },
      };
    }
  }
  // An ammo card or a throwable is in every fight's pool (`SQUAD_CARDS`): unlocked from the start. Its node
  // only lets the squad start a fight holding it (the kit check), so the row says whether that is open.
  if (AMMO_CARDS.includes(id) || THROWABLE_CARDS.includes(id)) {
    const researched =
      kitCards(game, 'ammo').includes(id) || kitCards(game, 'throwable').includes(id);
    return { unlocked: true, unlock: { kind: 'start', node: id as TechId, researched } };
  }
  return {
    unlocked: (techCards(game) as readonly UpgradeId[]).includes(id),
    unlock: { kind: 'research', node: id as TechId },
  };
}

/**
 * Every upgrade card the shipping game can offer (`BLOCK_POOL`), once, grouped by category
 * (`CARD_INDEX_CATEGORIES`) in pool order. `unlocked` is what the save has earned, whatever mode is
 * played: a boss card's Horde on Normal, a mode card's Horde on its mode, a Tier 4 card's node. A card
 * any fight pool can offer without research is unlocked: an ammo card or a throwable always is, and its
 * `start` condition only says whether its node (the starting pick, `kitCards`) is researched.
 */
export function cardIndex(game: ModeProgress & Pick<GameState, 'tech'>): CardRow[] {
  const rows = BLOCK_POOL.map((card): CardRow => {
    const category = UPGRADES[card].category;
    return isGated(card)
      ? { card, category, ...gate(game, card) }
      : { card, category, unlocked: true, unlock: null };
  });
  return CARD_INDEX_CATEGORIES.flatMap((c) => rows.filter((r) => r.category === c));
}
