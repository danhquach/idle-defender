// Card Block (ID-334): a list of up to `CARD_BLOCK.max` upgrade cards the player never wants, set in camp
// and kept across hordes and reloads. `startSquadHorde` (hordeonly.ts, which owns the pool) takes the
// blocked cards out of the fight's own card pool, and `eligible` already refuses a card outside it, so
// the offer, a Reroll's refill, a Ban's refill and the pick after a Skip all obey it. This module knows
// no fight and no pool: the in-fight refusal is the app's, and the pool is passed in. Pure: no RNG, no
// clock, no DOM.
import { CARD_BLOCK } from './data.ts';
import type { GameState } from './game.ts';
import type { UpgradeId } from './hordetypes.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';
import type { TechId } from './data.ts';

/** Whether the node is researched. */
const has = (game: Pick<GameState, 'tech'>): boolean =>
  (techOf(game) as readonly TechId[]).includes('card-block');

/** The cards blocked now: empty unless Card Block is researched. */
export const blocksOf = (game: Pick<GameState, 'tech' | 'cardBlock'>): readonly UpgradeId[] =>
  has(game) ? (game.cardBlock ?? []) : [];

/**
 * `game` with card `id` blocked, or unblocked when it is. `pool` is every card that can be blocked, in
 * its order, which the list keeps (so the save is the same whatever order the player tapped in).
 * Refused with `kit-locked` before the node, `block-card` for an id outside `pool` (unblocking one
 * that is somehow listed is always allowed) and `block-full` for a block past `CARD_BLOCK.max`. The
 * field is dropped while the list is empty.
 */
export function toggleBlock(
  game: GameState,
  id: UpgradeId,
  pool: readonly UpgradeId[],
): { ok: true; game: GameState } | Refusal {
  if (!has(game)) return { ok: false, code: 'kit-locked' };
  const now = blocksOf(game);
  let next: UpgradeId[];
  if (now.includes(id)) next = now.filter((c) => c !== id);
  else {
    if (!pool.includes(id)) return { ok: false, code: 'block-card' };
    if (now.length >= CARD_BLOCK.max) return { ok: false, code: 'block-full', max: CARD_BLOCK.max };
    next = pool.filter((c) => c === id || now.includes(c));
  }
  const rest = { ...game };
  delete rest.cardBlock;
  return { ok: true, game: next.length > 0 ? { ...rest, cardBlock: next } : rest };
}

/**
 * The save reader's allow-list (ID-334): `v` as a list of blocked cards, in `pool` order, the first
 * `CARD_BLOCK.max`. It reads as none, never refusing the save, when `v` is not a real array, is longer
 * than twice the pool (checked before any entry is read), or Card Block is not in the cleaned `tech`.
 * Otherwise it walks `pool` and keeps the ids the payload holds as exact strings (never an index by
 * payload text), so an unknown id, a survivor id, a power card, a duplicate and a non-string drop.
 */
export function cleanBlocks(
  v: unknown,
  tech: readonly TechId[],
  pool: readonly UpgradeId[],
): UpgradeId[] {
  if (!tech.includes('card-block') || !Array.isArray(v) || v.length > 2 * pool.length) return [];
  const held = new Set<string>();
  for (let i = 0; i < v.length; i++) {
    const x: unknown = v[i];
    if (typeof x === 'string') held.add(x);
  }
  return pool.filter((c) => held.has(c)).slice(0, CARD_BLOCK.max);
}
