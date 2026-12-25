// The camp (design §11, as built ID-033) as a save holds it: its slots, level and picks,
// the survivors waiting to join, and the recruit a new one is. Pure. Camp upgrades,
// dismissing, offers and picks went with the full game (ID-376).
import { type OwnedWeapon } from './armoury.ts';
import {
  CAMP_SIZE,
  CAMP_PICK_IDS,
  CAR,
  MAX_COUNT,
  RECRUIT_NAMES,
  type CampPickId,
  type ResearchId,
} from './data.ts';
import { type GameState, type RosterDefender } from './game.ts';
import { jobFor } from './jobs.ts';
import { createRng, pick } from './rng.ts';

/**
 * Someone who wants to join the camp (design §10 Survivors), rolled once and shown as
 * is. Their id is their roster id once they join and their weapon's uid: `s<patrol>-<k>`
 * from a patrol, `c<camp level>` from a camp level-up.
 */
export interface Survivor {
  id: string;
  name: string;
  xp: number;
  weapon: OwnedWeapon;
}

/** A camp level-up's offer: up to 3 picks, or 2 and a survivor (design §11 Camp level). */
export interface CampOffer {
  picks: CampPickId[];
  survivor: Survivor | null;
}

export interface Camp {
  /** Material camp upgrades bought, each `CAMP_SIZE.perUpgrade` more slots. */
  upgrades: number;
  /** Lifetime camp XP; the camp level comes from it. */
  xp: number;
  /** The rank of each camp-level pick taken. */
  picks: Record<CampPickId, number>;
  /** Level-up offers still to pick from, oldest first. */
  offers: CampOffer[];
  /** When the roster floor's next free recruit arrives (ms); null while it isn't running. */
  recruitAt: number | null;
  /** Free recruits so far; the next one is `recruit-<recruits + 1>`. */
  recruits: number;
  /** Cars built (design §10 Vehicle, ID-030); a patrol names the one it took by index. */
  cars: number;
}

export const NO_PICKS: Readonly<Record<CampPickId, number>> = Object.fromEntries(
  CAMP_PICK_IDS.map((id) => [id, 0]),
) as Record<CampPickId, number>;

export function newCamp(): Camp {
  return {
    upgrades: 0,
    xp: 0,
    picks: { ...NO_PICKS },
    offers: [],
    recruitAt: null,
    recruits: 0,
    cars: 0,
  };
}

/** People the camp holds: every defender counts, wherever they are. */
export const campSlots = (game: Pick<GameState, 'camp'>): number =>
  CAMP_SIZE.slots + CAMP_SIZE.perUpgrade * game.camp.upgrades;

/** Cars the camp may build: `CAR.limit`, and `CAR.more` more once More cars is researched (ID-035). */
export const carLimit = (game: { readonly research: readonly ResearchId[] }): number =>
  CAR.limit + (game.research.includes('more-cars') ? CAR.more : 0);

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
