// Combine all (Auto Combine, ID-316): the bulk planner behind the Weapons window's "Combine all"
// button. Pure: no RNG of the game's, no clock, no DOM. The confirm's preview and the commit
// both read `planCombineAll`, so what is asked is what is done.
import { gunStep, type OwnedWeapon } from './armoury.ts';
import { COMBINE_COUNT } from './data.ts';
import type { GameState } from './game.ts';
import { combineGuns, combineSets, type CombineSet } from './hordeonly.ts';
import type { Refusal } from './refusal.ts';
import { techOf } from './techtree.ts';

/** What Combine all would do: the game after it, the combines made, the guns used up and the guns that come out. */
export interface CombinePlan {
  ok: true;
  game: GameState;
  /** How many times 3 guns became 1 (a cascade counts each step). */
  combines: number;
  /** The stash guns the plan uses up: only guns the stash held to begin with, in stash order. */
  used: OwnedWeapon[];
  /** The guns the stash holds after it that it made (a gun made and combined again is not here), in stash order. */
  made: OwnedWeapon[];
}

/**
 * The set Combine all takes next, or undefined when none can combine: the first of `combineSets`
 * (`WEAPONS` order, then rarity from the lowest) with `COMBINE_COUNT` or more guns at +0 and a
 * grade it may make. A gun with an upgrade step is left out of every set, so no Scrap spent on
 * steps is lost (combining by hand still takes one).
 */
export const nextCombineSet = (game: Pick<GameState, 'armoury' | 'tech'>): CombineSet | undefined =>
  combineSets({ armoury: game.armoury.filter((w) => gunStep(w) === 0), tech: game.tech }).find(
    (s) => s.next !== null && s.guns.length >= COMBINE_COUNT,
  );

/**
 * Combines the stash again and again, as the hand Combine would, in this order: the first set
 * (`combineSets`: `WEAPONS` order, then rarity from the lowest) with `COMBINE_COUNT` or more
 * guns that can combine gives its weakest `COMBINE_COUNT` (`gunPower`, ties in stash order),
 * through `combineGuns`; the sets are listed again, until none is left. So it cascades: 9 Common
 * SMGs make 3 Military, which make 1 Prototype. Stash guns at +0 only (a gun with an upgrade step
 * is left out of every set, so no Scrap spent on steps is lost); a gun in a survivor's hands is
 * not in the stash, and a blade or tool is no gun. Each combine is 3 in, 1 out, so the stash only
 * shrinks (a full stash, or one over its cap, never refuses it) and it ends. A Relic set needs
 * Legendary researched and a Legendary set Mythic; Mythic never combines.
 *
 * Refused while Auto Combine is not researched, and when no set can combine. `game` is untouched.
 */
export function planCombineAll(game: GameState): CombinePlan | Refusal {
  if (!techOf(game).includes('auto-combine')) return { ok: false, code: 'kit-locked' };
  let now = game;
  let combines = 0;
  for (;;) {
    const set = nextCombineSet(now);
    if (!set) break;
    const r = combineGuns(
      now,
      set.guns.slice(0, COMBINE_COUNT).map((w) => w.uid),
    );
    // `combineGuns` accepts what `nextCombineSet` lists: a refusal is a planner/combine disagreement.
    if (!r.ok) throw new Error(`Combine all: combineGuns refused its own pick (${r.code})`);
    now = r.game;
    combines++;
  }
  if (combines === 0) return { ok: false, code: 'combine-all-none' };
  return {
    ok: true,
    game: now,
    combines,
    used: game.armoury.filter((w) => !now.armoury.includes(w)),
    made: now.armoury.filter((w) => !game.armoury.includes(w)),
  };
}
