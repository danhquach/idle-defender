// The camp as a save holds it: the camp XP its level comes from, how many free recruits
// there have been, and the recruit a new one is. Pure.
import { CAMP_SIZE, MAX_COUNT, RECRUIT_NAMES } from './data.ts';
import { type RosterDefender } from './game.ts';
import { jobFor } from './jobs.ts';
import { createRng, pick } from './rng.ts';

export interface Camp {
  /** Lifetime camp XP; the camp level comes from it. */
  xp: number;
  /** Free recruits so far; the next one is `recruit-<recruits + 1>`. */
  recruits: number;
}

export function newCamp(): Camp {
  return { xp: 0, recruits: 0 };
}

/** The camp level for lifetime camp `xp`, the XP into it, and what it costs. */
export function campLevelOf(xp: number): { level: number; into: number; next: number } {
  if (!(xp >= 0 && xp <= MAX_COUNT)) throw new RangeError(`campLevelOf: bad xp ${xp}`);
  let level = 1;
  let spent = 0;
  while (spent + CAMP_SIZE.levelXp * level <= xp) {
    spent += CAMP_SIZE.levelXp * level;
    level += 1;
  }
  return { level, into: xp - spent, next: CAMP_SIZE.levelXp * level };
}

/**
 * Free recruit number `no`: level 1, a Rusty pistol, a name from `RECRUIT_NAMES`, and a
 * profession rolled with `seed` (ID-149: a horde's seed for one who joins after it).
 */
export function recruit(no: number, seed = 0): RosterDefender {
  const id = `recruit-${no}`;
  return {
    id,
    name: pick(createRng(Math.imul(no, 0x9e3779b1)), RECRUIT_NAMES),
    loadout: { primary: 'pistol', secondary: null, item: null },
    xp: 0,
    job: jobFor(id, seed),
    injuredUntil: null,
  };
}
