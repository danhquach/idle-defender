// Damage numbers (ID-331): add or merge a pop on the fight state.
import { DAMAGE_POP, TRAIT_WORDS } from './data.ts';
import type { Enemy, HordeState, Pop } from './hordetypes.ts';

/** A damage number (ID-082) for `amount` taken by `e`, while it is alive. */
export function popOn(
  s: HordeState,
  e: Enemy,
  amount: number,
  crit = false,
  fit: Pop['fit'] | null = null,
  top = false,
): void {
  if (e.hp > 0) addPop(s, e.x, e.y, amount, crit, e.kind, `e${e.id}`, fit, top);
}

/**
 * Adds `amount` to the newest number on `key` with the same `crit`, fit and `top` younger than
 * `DAMAGE_POP.merge`, or starts one; past `DAMAGE_POP.cap` the oldest goes.
 */
export function addPop(
  s: HordeState,
  x: number,
  y: number,
  amount: number,
  crit: boolean,
  on: Pop['on'],
  key: string,
  fit: Pop['fit'] | null = null,
  top = false,
): void {
  if (!(amount > 0)) return;
  const filed = popsByKey(s.pops);
  const same = filed.byKey.get(key);
  // Newest last: none older than the merge window can take it.
  for (let i = (same?.length ?? 0) - 1; i >= 0; i--) {
    const p = same![i]!;
    if (s.time - p.at >= DAMAGE_POP.merge) break;
    if (p.crit === crit && (p.fit ?? null) === fit && (p.top ?? false) === top) {
      p.amount += amount;
      return;
    }
  }
  const pop: Pop = { x, y, amount, crit, on, key, at: s.time };
  if (top) pop.top = true;
  if (fit !== null) {
    pop.fit = fit;
    // The first few of each fit in the fight are drawn with a word (ID-237).
    const used = s.fitWords?.[fit] ?? 0;
    if (used < TRAIT_WORDS) {
      pop.word = true;
      s.fitWords = { ...s.fitWords, [fit]: used + 1 };
    }
  }
  s.pops.push(pop);
  if (same) same.push(pop);
  else filed.byKey.set(key, [pop]);
  if (s.pops.length > DAMAGE_POP.cap) {
    // The oldest of all is the oldest on its key.
    const gone = s.pops.shift()!;
    const list = filed.byKey.get(gone.key)!;
    list.shift();
    if (list.length === 0) filed.byKey.delete(gone.key);
  }
  filed.length = s.pops.length;
  filed.first = s.pops[0];
  filed.last = pop;
}

/**
 * A fight's damage numbers by key, oldest first (ID-329), so `addPop` looks only at its own
 * key's, not at every number on the field. Kept beside the list it was made from, never in the
 * state; made again when that list's length or ends changed other than through `addPop`. So
 * only `addPop` may change `s.pops` in place; anything else replaces the list.
 */
interface PopIndex {
  byKey: Map<string, Pop[]>;
  length: number;
  first: Pop | undefined;
  last: Pop | undefined;
}
const popIndexes = new WeakMap<Pop[], PopIndex>();

function popsByKey(pops: Pop[]): PopIndex {
  const kept = popIndexes.get(pops);
  if (
    kept &&
    kept.length === pops.length &&
    kept.first === pops[0] &&
    kept.last === pops[pops.length - 1]
  ) {
    return kept;
  }
  const made: PopIndex = {
    byKey: new Map(),
    length: pops.length,
    first: pops[0],
    last: pops[pops.length - 1],
  };
  for (const p of pops) {
    const list = made.byKey.get(p.key);
    if (list) list.push(p);
    else made.byKey.set(p.key, [p]);
  }
  popIndexes.set(pops, made);
  return made;
}
