// Patrols (design §10, as built ID-026, ID-029, ID-030): what a save still holds of them,
// and what its reader works out from it: a trip's length, a party's strength and the loot
// focus. Sending and settling went with the full game (ID-376); the state goes in ID-377.
import { isOwned, type OwnedWeapon } from './armoury.ts';
import { type Survivor } from './camp.ts';
import {
  buildingsOf,
  FOCUS_IDS,
  focusOf,
  LOCATIONS,
  RARITIES,
  type Battery,
  type Focus,
  type LocationId,
  type Order,
  type PlaceId,
  type Rarity,
  type Stock,
  type WeaponId,
} from './data.ts';
import { type RosterDefender } from './game.ts';
import { levelOf } from './stats.ts';

/** A party out on patrol. */
export interface Patrol {
  /** 1 for the game's first patrol, then up by one; owned weapons it finds are `p<no>-<k>`. */
  no: number;
  /** The place it went to: a location, or a plaza. */
  location: PlaceId;
  /** The buildings ticked, in the place's order (a single location's only building is itself). */
  buildings: LocationId[];
  focus: Focus;
  order: Order;
  /** Roster ids, in the order sent. */
  members: string[];
  /** When it left (ms). */
  sentAt: number;
  /** The horde number when it left; its XP is worked out from it. */
  sentHorde: number;
  /** Party strength when it left (`partyStrength`). */
  strength: number;
  seed: number;
  /** The car it took (0 is the camp's first), or null on foot (ID-030). */
  car: number | null;
}

/** An owned weapon a dead member left at `location`, waiting for the next patrol there. */
export interface LeftWeapon {
  location: PlaceId;
  weapon: OwnedWeapon;
}

/** A found weapon as the report lists it: kept in the armoury, or salvaged for Scrap. */
export interface ReportWeapon {
  base: WeaponId;
  rarity: Rarity;
  kept: boolean;
}

/** How a plaza's big horde ended (ID-029): the patrol beat it, fenced it off, or was overrun. */
export type BigHorde = 'defeat' | 'fence' | 'overrun';

/** Loot the retreat dropped: what a big horde or a bad fight kept from the camp. */
export interface Lost {
  stock: Stock;
  gas: number;
  batteries: Record<Battery, number>;
  weapons: number;
}

/** What a patrol brought back (design §10 "patrol report"), for the world map screen (ID-028). */
export interface PatrolReport {
  no: number;
  location: PlaceId;
  /** The buildings ticked, and how many of them (from the first) were searched before a retreat. */
  buildings: LocationId[];
  searched: number;
  bigHorde: BigHorde | null;
  order: Order;
  focus: Focus;
  /** What the retreat dropped; all zero without one. */
  lost: Lost;
  /** Every member sent, in the order sent. */
  names: string[];
  /** Members who came back injured, and who didn't come back, by name. */
  injured: string[];
  dead: string[];
  /** The whole party was lost: no loot, no XP. */
  wiped: boolean;
  returnedAt: number;
  /** Materials, including the Scrap salvaged from weapons with no room. */
  stock: Stock;
  gas: number;
  batteries: Record<Battery, number>;
  weapons: ReportWeapon[];
  /** Weapons the dead had left at the location, picked up on this trip. */
  recovered: ReportWeapon[];
  /** XP each member who came back got. */
  xp: number;
  /** Survivors found and not yet accepted or turned away; they take no camp slot (design §10). */
  survivors: Survivor[];
}

/** A trip to ticked buildings (design §10, ID-029): the longest travel, the searches added up, the highest tier. */
export interface Trip {
  /** Minutes each way, and minutes searching. */
  travel: number;
  search: number;
  tier: number;
  /** Total minutes out, searching and back. */
  minutes: number;
}

/**
 * The trip to `buildings` of `place` (all of them by default); a single location is a
 * place whose only building is itself. By `car`, each way takes half the time, rounded up.
 */
export function tripOf(
  place: PlaceId,
  buildings: readonly LocationId[] = buildingsOf(place),
  car = false,
): Trip {
  if (buildings.length === 0) throw new RangeError('tripOf: no building');
  const ls = buildings.map((b) => LOCATIONS[b]);
  const walk = Math.max(...ls.map((l) => l.travel));
  const travel = car ? Math.ceil(walk / 2) : walk;
  const search = ls.reduce((sum, l) => sum + l.search, 0);
  return { travel, search, tier: Math.max(...ls.map((l) => l.tier)), minutes: 2 * travel + search };
}

/** One member's strength: level and the rarity power of the primary weapon (stats add none yet, ID-084). */
export function memberStrength(d: Pick<RosterDefender, 'xp' | 'loadout'>): number {
  const w = d.loadout.primary;
  const rarity: Rarity = isOwned(w) ? w.rarity : 'rusty';
  return levelOf(d.xp).level + RARITIES[rarity].power;
}

/** Party strength (design §10): the members' strengths added up. */
export const partyStrength = (members: readonly Pick<RosterDefender, 'xp' | 'loadout'>[]): number =>
  members.reduce((sum, d) => sum + memberStrength(d), 0);

/** The focus options `buildings` can drop (the rest are greyed out); "Anything" always can. */
export function focusOptions(buildings: readonly LocationId[]): Focus[] {
  const drops = new Set(buildings.flatMap((b) => LOCATIONS[b].loot.map(focusOf)));
  return FOCUS_IDS.filter((f) => f === 'anything' || drops.has(f));
}
