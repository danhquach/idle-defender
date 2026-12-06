// Card Block (ID-334, three tiers since ID-345): a list of up to `blockCap` upgrade cards the player never wants, set in camp
// and kept across hordes and reloads. `startSquadHorde` (hordeonly.ts, which owns the pool) takes the
// blocked cards out of the fight's own card pool, and `eligible` already refuses a card outside it, so
// the offer, a Reroll's refill, a Ban's refill and the pick after a Skip all obey it. This module knows
// no fight and no pool: the in-fight refusal is the app's, and the pool is passed in. Pure: no RNG, no
// clock, no DOM.
import { CARD_BLOCK } from './techdata.ts';
import type { GameState } from './game.ts';
import type { UpgradeId } from './hordetypes.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';
import type { TechId } from './techdata.ts';

/**
 * Cards merged into another (ID-351, ID-354, ID-352): an old save's block on one is a block on the card that
 * took its place. A Map, so a payload id like `__proto__` finds nothing.
 */
const LEGACY_CARD: ReadonlyMap<string, string> = new Map([
  ['reinforce', 'bulwark'],
  ['sandbags', 'bulwark'],
  ['kevlar-vests', 'vests-medkits'],
  ['first-aid-kits', 'vests-medkits'],
  ['patch-up', 'repair-crew'],
  ['field-repairs', 'repair-crew'],
]);

/** How many cards `tech` lets the player block: the highest Card Block tier owned (2 / 4 / 6), 0 with none. */
export const capOf = (tech: readonly TechId[]): number =>
  CARD_BLOCK.tiers.find((t) => tech.includes(t.id))?.cap ?? 0;

/** The highest Card Block tier `tech` owns, or null with none. */
export const topTier = (tech: readonly TechId[]): TechId | null =>
  CARD_BLOCK.tiers.find((t) => tech.includes(t.id))?.id ?? null;

/** The next Card Block tier to research, or null at the top tier (or with none owned, the first is the node). */
export const nextTier = (tech: readonly TechId[]): TechId | null => {
  const at = CARD_BLOCK.tiers.findIndex((t) => tech.includes(t.id));
  return at > 0 ? CARD_BLOCK.tiers[at - 1]!.id : null;
};

/** How many cards the game can block now. */
export const blockCapOf = (game: Pick<GameState, 'tech'>): number =>
  capOf(techOf(game) as readonly TechId[]);

/** The cards blocked now: empty unless Card Block is researched, and no more than its tier's cap. */
export const blocksOf = (game: Pick<GameState, 'tech' | 'cardBlock'>): readonly UpgradeId[] =>
  (game.cardBlock ?? []).slice(0, blockCapOf(game));

/**
 * `game` with card `id` blocked, or unblocked when it is. `pool` is every card that can be blocked, in
 * its order, which the list keeps (so the save is the same whatever order the player tapped in).
 * Refused with `kit-locked` before the node, `block-card` for an id outside `pool` (unblocking one
 * that is somehow listed is always allowed) and `block-full` for a block past the tier's cap (naming the next tier). The
 * field is dropped while the list is empty.
 */
export function toggleBlock(
  game: GameState,
  id: UpgradeId,
  pool: readonly UpgradeId[],
): { ok: true; game: GameState } | Refusal {
  const cap = blockCapOf(game);
  if (cap === 0) return { ok: false, code: 'kit-locked' };
  const now = blocksOf(game);
  let next: UpgradeId[];
  if (now.includes(id)) next = now.filter((c) => c !== id);
  else {
    if (!pool.includes(id)) return { ok: false, code: 'block-card' };
    if (now.length >= cap)
      return {
        ok: false,
        code: 'block-full',
        max: cap,
        next: nextTier(techOf(game) as readonly TechId[]),
      };
    next = pool.filter((c) => c === id || now.includes(c));
  }
  const rest = { ...game };
  delete rest.cardBlock;
  return { ok: true, game: next.length > 0 ? { ...rest, cardBlock: next } : rest };
}

/**
 * The save reader's allow-list (ID-334, ID-345): `v` as a list of blocked cards, in `pool` order, the first
 * `capOf(tech)` (a list longer than the owned tier's cap is cut to it). It reads as none, never refusing the
 * save, when `v` is not a real array, is longer than twice the pool (checked before any entry is read), or no
 * Card Block tier is in the cleaned `tech`. Otherwise it walks `pool` and keeps the ids the payload holds as
 * exact strings (never an index by payload text; a legacy `reinforce` or `sandbags` reads as `bulwark`, `kevlar-vests` or `first-aid-kits` as `vests-medkits`, and `patch-up` or `field-repairs` as `repair-crew`, once), so an unknown id, a survivor id, a power card, a duplicate
 * and a non-string drop.
 */
export function cleanBlocks(
  v: unknown,
  tech: readonly TechId[],
  pool: readonly UpgradeId[],
): UpgradeId[] {
  const cap = capOf(tech);
  if (cap === 0 || !Array.isArray(v) || v.length > 2 * pool.length) return [];
  const held = new Set<string>();
  for (let i = 0; i < v.length; i++) {
    const x: unknown = v[i];
    if (typeof x === 'string') held.add(LEGACY_CARD.get(x) ?? x);
  }
  return pool.filter((c) => held.has(c)).slice(0, cap);
}
