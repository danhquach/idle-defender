// The local save (docs/design.md §12): the game between hordes, as versioned JSON in
// browser storage, written after every change. A fight in progress is never saved;
// a reload mid-horde goes back to the camp as it was before it. A save is untrusted
// on the way back in: it is size-checked, parsed, and read through an allow-list
// that builds a new game field by field, so a bad save starts a new game instead of
// crashing, and is kept aside rather than overwritten.
import {
  segmentMaxHp,
  spotOf,
  type Base,
  type BaseLayer,
  type BasePost,
  type BaseSegment,
  type BaseTrap,
  type BaseTurret,
  type PostKind,
} from '../core/base.ts';
import {
  campLevelOf,
  campSlots,
  carLimit,
  newCamp,
  NO_PICKS,
  type Camp,
  type CampOffer,
  type Survivor,
} from '../core/camp.ts';
import {
  affixBounds,
  affixCount,
  affixesFor,
  type Affix,
  type Held,
  type OwnedWeapon,
} from '../core/armoury.ts';
import {
  ARMOURY_CAP,
  FARM,
  BATTERY_IDS,
  BUILDING_MATERIALS,
  CAMP_PICK_IDS,
  CAMP_PICK_RANKS,
  CAMP_SIZE,
  CAMP_UPGRADES,
  CAR,
  COLUMNS,
  HORDE_ONLY,
  HORROR,
  ITEMS,
  buildingsOf,
  FOCUS_IDS,
  isPlaza,
  LAB_LEVELS,
  LOCATION_IDS,
  MATERIALS,
  MAX_COUNT,
  MAX_CONDITION,
  ORDER_IDS,
  PATROL,
  JOB_IDS,
  PERK_IDS,
  PERK_LEVEL,
  PLACE_IDS,
  PLAZAS,
  START_PERK,
  START_SKILLS,
  POST_KINDS,
  RARITY_ORDER,
  RECOVERY_MS,
  RESEARCH,
  RESEARCH_IDS,
  revealOf,
  SEGMENTS,
  SKILL_IDS,
  SQUAD_BONUS,
  SQUAD_JOIN,
  INJURY_REST,
  OLD_REST_MAX,
  PATCH_UP,
  STASH_CAP_MAX,
  SQUAD_SKILLS,
  SQUAD_SLOT_COSTS,
  STASH_SLOT,
  SURVIVOR,
  TIER_ORDER,
  TRAP_DURABILITY,
  TRAP_KINDS,
  TURRET_MOUNTS,
  FREE_WEAPONS,
  GUN_UPGRADE,
  BLUEPRINT,
  CRAFT_MADE_MAX,
  WALK_SPOTS,
  WEAPON_IDS,
  stockOf,
  type Battery,
  type FreeWeaponId,
  type ItemId,
  type LocationId,
  type Material,
  type PlaceId,
  type PerkId,
  type ResearchId,
  type SkillId,
  type Stock,
  type Tier,
} from '../core/data.ts';
import { BLUEPRINT_GUNS, type Blueprints, type Craft } from '../core/craft.ts';
import { newFarm, type Farm, type GameState, type Kit, type RosterDefender } from '../core/game.ts';
import { BLOCK_POOL, capSquad, kitCards, settleSquad } from '../core/hordeonly.ts';
import { cleanBlocks } from '../core/cardblock.ts';
import {
  AREA_IDS,
  DANGER_IDS,
  MAP_DRAWS_MAX,
  MAP_PATROL,
  THEME,
  THEME_IDS,
  THEMES,
} from '../core/data.ts';
import { SKILL_NODES, TECH_FX, TECH_IDS, type TechId } from '../core/techdata.ts';
import { themedSlotsBeaten } from '../core/themes.ts';
import { cleanTech } from '../core/techtree.ts';
import { asAutoSalvage } from '../core/autosalvage.ts';
import { tripMsCut, type MapArea, type MapPatrol, type WorldMap } from '../core/scout.ts';
import {
  beatenIn,
  HIGHER_MODES,
  localHorde,
  MODE_UNLOCK_HORDE,
  modeBefore,
  MODES,
  modeUnlocked,
  topBeaten,
  type ModeProgress,
} from '../core/modes.ts';
import { jobFor, textSeed } from '../core/jobs.ts';
import {
  focusOptions,
  partyStrength,
  tripOf,
  type BigHorde,
  type LeftWeapon,
  type Lost,
  type Patrol,
  type PatrolReport,
  type ReportWeapon,
} from '../core/patrol.ts';
import { loadoutError, loadoutFrom, type Loadout } from '../core/loadout.ts';
import { newPerkLevels, perkSlots, type PerkLevels } from '../core/perks.ts';
import { bankCap, loadBatteries, newPower, type Power } from '../core/power.ts';
import {
  entryOf,
  newQueue,
  queueLock,
  type QueueId,
  type ResearchQueue,
} from '../core/research.ts';
import { levelOf, xpForLevel } from '../core/stats.ts';
import { arr, fail, int, num, obj, oneOf, text, type Obj } from './validate.ts';

export const SAVE_KEY = 'idle-defender.save';
/** Where a save that failed to load is kept, so the new game's autosave doesn't destroy it. */
export const REJECTED_KEY = 'idle-defender.save.rejected';
/**
 * 29 since the gun grades (ID-304, design ID-303): `tech` may hold the two grade nodes
 * (`grade-legendary`, `grade-mythic`) and a gun may be `legendary` or `mythic`, with exactly its
 * grade's affixes (4 and 5, or as many as the weapon fits). The reader still refuses any other
 * rarity string as hostile data (a strict allow-list: an unknown grade is never read as a Relic),
 * and refuses a v28 or older save holding either new rarity (those versions never wrote one). The
 * mode progress is read before `tech`, and `cleanTech` drops a grade node whose mode that progress
 * has not unlocked (and Mythic without Legendary) without refusing the save; a Legendary or Mythic
 * gun is kept even when its node is not in the save. An older save loads with neither node and no
 * gun above Relic.
 *
 * 28 since ammo and throwables in the Research Center (ID-284): the horde-only game may hold `kit`, the
 * ammo card and the throwable picked to start the next horde with, written only with a pick. The
 * reader never refuses the save for it: a plain object with no keys but `ammo` and `throwable` (any
 * other key, an array or anything else reads as none), each an exact string from its slot's
 * allow-list whose unlock is in the cleaned `tech`, anything else that slot's none. `tech` may hold the
 * 21 new ids (the cap follows the node count; ID-285 added Toxin Rounds' three and its ammo card, ID-286 the Toxin
 * Canister's three and its throwable, with no version bump: both readers are list-driven, and a v28 save written before it has none of them). A v27 or older save has no `kit`, and one holding the
 * key is refused.
 *
 * 27 since the Research Center (ID-263): the horde-only game may hold `tech`, the nodes
 * researched, written only when any. The reader never refuses the save for it: known ids
 * (exact text) once each in `TECH_IDS` order, a node whose prerequisite is missing dropped, a
 * list cut to twice the node count first, anything else (not a list, unknown or hostile
 * entries) ignored. A v26 or older save has none, and one holding the key is refused.
 *
 * 26 since themed hordes (ID-238): the game may hold `themes`, written only once there is one: a
 * `seed` (a whole number, 0 to 2^32 - 1) the themes are picked from, and `cleared`, the themes
 * beaten (known ids from a fixed list, each once, in `THEME_IDS` order, never empty). A theme
 * counts as cleared only if the game rolled it on a themed horde already beaten on some mode
 * (replayed or first-cleared). A gun with uid `t<k>` is the first-clear gun of the `k`th theme: it
 * needs that theme cleared, a base that answers it and Military or better. A v25 or older save
 * has none: seed 0, nothing cleared.
 *
 * 25 since the world map (ID-219): the horde-only game may hold `map` (its areas, the patrols
 * out, the draws so far) and `medicine` (a whole number, 0 to `MAP_PATROL.medicineMax`), each
 * written only once there is one. Every area kind and danger is from a fixed list, each kind
 * once; a patrol is at an area on the map (one at most), its 1 to `MAP_PATROL.max` members are
 * bench survivors (never the squad, never on two patrols), its times are whole and its trip is
 * exactly its danger's. A gun a patrol finds has uid `m<no>-<k>` and reaches the camp only when
 * its report is taken. A v24 or older save loads with no map (a fresh one is drawn) and none.
 *
 * 24 since difficulty modes (ID-218): the game may hold `mode` (`nightmare` or `hell`, an
 * allow-list; absent on Normal) and `modes`, each higher mode's next horde, a whole number
 * from 1 to `MAX_HORDE`, only for the modes played. Both are written only when set. Nightmare
 * progress needs Normal past Horde 50 and Hell's needs Nightmare past it, and the mode in play
 * must be open; read off the hordes, so nothing else is stored for an unlock. A first clear on a
 * mode has uid `n<k>` (Nightmare) or `x<k>` (Hell), k a horde of that mode already beaten. A
 * gun's level is 1 to the highest horde beaten on any mode, as its effective number. A v23 or
 * older save has neither key and loads as Normal.
 *
 * 23 since bought slots (ID-179): the horde-only game may hold `slots`, the purchases made,
 * written only when any: `squad` (0 to the number of `SQUAD_SLOT_COSTS`) and `stash` (0 to
 * the number of `STASH_SLOT.costs`), whole numbers, and nothing else. Anything else (the
 * wrong type, a fraction, out of range, extra keys) loads with none bought and copies
 * nothing. The squad is cut to the cap the loaded slots give; a stash past its cap is kept
 * as it is and never grows. A v22 or older save has none.
 *
 * Still 23 since blueprints (ID-209, no version bump: the key is only ever written by this
 * build, and a v22 or older save holding it is refused): the horde-only game may hold `craft`,
 * written only once a blueprint has dropped: `blueprints`, a count (1 to `BLUEPRINT.cap`) for
 * each known gun type (`BLUEPRINT_GUNS`) and nothing else, and `made`, the guns crafted (0 to
 * `CRAFT_MADE_MAX`). A crafted gun's uid is `f<n>`, n at most `made`. Anything else is refused
 * (the whole save), prototype keys included.
 *
 * 22 since Paramedics patch up the downed (ID-155): a survivor may hold `startHp`, the share
 * of max HP they start the next horde at, from `PATCH_UP.hp` to `PATCH_UP.hpCap`, written
 * only while patched up and never with `rest`. A rest is at most `INJURY_REST.max` (1); a
 * v19–v21 save's rest of up to `OLD_REST_MAX` loads cut to it. Older saves have no `startHp`.
 *
 * 30 since Auto Salvage (ID-318): the game may hold `autoSalvage`, written only while set: exactly
 * `'rusty'`, `'common'` or `'military'` (an allow-list on exact text). Anything else (a number, an
 * object, a long, bidi, zero-width or look-alike string, another rarity) loads with it off and never
 * refuses the save, and so does a value whose node (`auto-salvage`) is not in the cleaned `tech`. A
 * v29 or older save has it off, and one marked so that carries the key is refused (it never wrote one).
 *
 * 31 since Auto Best Gun (ID-319): the game may hold `autoBestGun`, written only while on: exactly
 * `true` (an allow-list: a string, 1, an object, an array and anything else load with it off and never
 * refuse the save), and only while its node (`auto-best-gun`) is in the cleaned `tech`. A v30 or
 * older save has it off, and one marked so that carries the key is refused (it never wrote one).
 *
 * 34 since Gunship Run and the Skills research (ID-291): `tech` may hold the nine skill nodes and
 * `skillPick` may hold `gunship`. `tech` is read first: a pick naming Gunship Run without its node in the
 * cleaned `tech` drops it (the save still loads), and a non-empty pick that leaves empty falls back to
 * Airstrike; a pick saved empty stays empty. An unknown skill string, a skill twice or more than two are
 * still refused. A v33 or older save loads with none of the nodes (they are dropped from its `tech`).
 *
 * 33 since Card Block in three tiers (ID-345): `tech` may hold `card-block-1` and `card-block-2`, and
 * `card-block` is the third tier (it needs the second, which needs the first). A v32 or older save
 * loads with those two dropped (it never wrote them), and one that owns `card-block` loads owning all
 * three, so its owner keeps their blocks and pays nothing again. `cardBlock` is cut to the highest
 * tier's cap (2, 4 or 6), in pool order, by the same allow-list (`cleanBlocks`); a node missing from
 * the cleaned `tech` loads it as none. No new top-level key: a save marked older that carries an
 * unknown key is refused as before.
 *
 * 32 since Card Block (ID-334): the game may hold `cardBlock`, an array of card ids, written only while
 * non-empty and only while its node (`card-block`) is in the cleaned `tech`. The reader (`cleanBlocks`)
 * keeps the ids the payload holds as exact strings that are in `BLOCK_POOL`, at most 6, in pool order,
 * so an unknown id, a survivor id, a power card, a duplicate and a non-string drop; a value that is not a
 * real array, one longer than twice the pool, or a missing node loads as none and never refuses the save.
 * A v31 or older save has none, and one marked so that carries the key is refused (it never wrote one).
 *
 * 21 since "Auto" best squad (ID-154): the game may hold `autoSquad`, written only while
 * ticked. Exactly `true` turns it on; any other value loads with it off (nothing else in
 * the save depends on it). A v20 or older save has it off.
 *
 * 20 since asking to join (ID-150): the game may hold `joining`, the survivors a first clear
 * brought who wait for Accept or Refuse, written only when someone waits. Each is a free
 * recruit already counted, new (level 1, the pistol, not resting), at most `MAX_JOINING`,
 * and the camp with them stays within `SQUAD_JOIN.max`. A v19 or older save has none.
 *
 * 19 since the bench and rest (ID-147): the camp grows past the squad's cap, up to
 * `SQUAD_JOIN.max` survivors (squad and bench); the squad is the roster (at most
 * `SQUAD_CAP`), the bench the reserve. A survivor may hold `rest`, the hordes left to rest:
 * a whole number from 1 to `INJURY_REST.max`, written only while resting. A v18 or older
 * save has no rest; anyone resting in the squad as it loads moves to the bench.
 *
 * 18 since professions (ID-149): each roster or reserve survivor has a `job`, one of
 * `JOB_IDS`. A v17 or older save has none, so each gets one rolled from their id and the
 * save's `savedAt` (the same save always rolls the same); a v18 survivor without one, or
 * with any other value, is refused.
 *
 * 17 since levels give an all-round bonus (ID-146): no stat points. A v16 or older save's
 * defenders and survivors waiting to join may hold `stats` (points spent) and `banked`;
 * both are dropped as it loads, and each one's bonus comes from their level alone. When
 * anyone was past level 1 the player gets a one-time note (`Save.reworked`).
 *
 * 16 since skills in the horde-only build (ID-100): a v15 save has no `skillPick`, so it
 * loads with a new game's pick (`START_SKILLS`).
 *
 * 15 since farming (ID-098): a v14 save has no `farm` (no replays, no bad-luck count) and
 * its guns have no `level` (level 1). The highest horde beaten is `hordeNumber − 1`, so an
 * older save's beaten hordes count as beaten, and get no first-clear drops again. A
 * replay's drop has uid `r<k>`, k at most `farm.replays`; a gun's level is 1 to the
 * highest horde beaten.
 *
 * 14 since 1 stat point per level (ID-096): a v13 or older save's levels gave 3 points
 * each, so its defenders and survivors waiting to join bank the 2 more than today's 1
 * per level they earned (`banked`, kept from then on), and no point earned is lost. A
 * v14 save writes `banked` only when above 0.
 *
 * 13 since the stat rework (ID-084): a v12 save's stats are Aim, Might, Tech and Grit.
 * Every point spent there (a defender's, or a survivor's waiting to join) is refunded as
 * unspent points, with a one-time note (`Save.refunded`; `reworked` since ID-146); a
 * patrol out keeps a strength no higher than its party's today (stats no longer add to it).
 *
 * 12 since the horde-only build (ID-066): a v11 save has no reserve. Loaded into this
 * build, survivors past the squad's cap move to the reserve; every other field loads as
 * it was, hidden or not.
 *
 * 11 since research in Genes (ID-035): a v10 save has no research queue, and owns the
 * starting perk and each perk researched, at level 1.
 *
 * 10 since the car (ID-030): a v9 save's camp has no car and its patrols went on foot.
 *
 * 9 since survivors (ID-032): a v8 save's reports have no survivors waiting and its camp
 * offers are bare lists of picks, with no survivor.
 *
 * 8 since plazas and orders (ID-029): a v7 patrol searched one building with no focus and
 * the Balanced order, so it loads that way; a v7 report has no big horde, no retreat and
 * those defaults. A plaza can only appear in a v8 save.
 *
 * 7 since the camp (ID-033): a v6 save has no camp, so it gets a new one (5 slots, no camp
 * XP or picks; the roster floor's clock starts when the game next runs).
 *
 * 6 since patrol risk (ID-027): a v5 save has no weapons left on the map, and its reports
 * name no casualties.
 *
 * 5 since patrols (ID-026): a v4 save has the same shape less its patrols and reports (none
 * out, none kept). A v3 save also has only the building materials in its stock (the rest
 * start at 0), and a v2 one less its perks too.
 */
export const SAVE_VERSION = 34;
/** The most a save can have asking to join (ID-150): one, and a second with them (`SQUAD_JOIN`). */
const MAX_JOINING = 2;
/** Rows a save's base holds, and how far down today's field they sit. */
interface Grid {
  rows: number;
  shift: number;
}
const GRID: Grid = { rows: SEGMENTS, shift: 0 };
/** A v1 save (0.4.x and older) had 5 rows; they become rows 3–7 and the new rows are empty. */
const V1_GRID: Grid = { rows: 5, shift: 3 };
/** A full save is about 2 KB; anything far bigger is not ours and is not parsed. */
export const MAX_SAVE_CHARS = 50_000;
const MAX_HORDE = 100_000;
/** The highest gun level any save can hold: a horde of the top mode, at its effective number (ID-218). */
const MAX_GUN_LEVEL = MAX_HORDE + MODES.hell.offset;
const MAX_ROSTER = 100;
/** Latest time a save may name, in ms since the epoch (the year 2286). */
const MAX_TIME = 1e13;
/** A defender id: lowercase, safe in an `<option value>` and a lookup key (never `constructor`, the one built-in object key it could spell; ID-085). */
const ID = /^(?!constructor$)[a-z][a-z0-9-]{0,31}$/;
/** A free recruit's id and its number (design §11). */
const RECRUIT = /^recruit-([0-9]+)$/;
/** A defender name: plain letters, spaces, apostrophes and hyphens; no look-alikes or hidden marks. */
const NAME = /^[A-Za-z][A-Za-z' -]{0,23}$/;
/** Most buildings a place holds, so the most a patrol can tick. */
const MAX_BUILDINGS = Math.max(1, ...Object.values(PLAZAS).map((z) => z.buildings.length));
/** Weapons one patrol can find: a haul's rolls for each building. */
const MAX_FOUND = (PATROL.rolls + PATROL.bonusRolls) * MAX_BUILDINGS;
/**
 * A horde win's bonus gun (ID-122): its drop's uid and `-1` up to `-SQUAD_BONUS.rolls`.
 */
const BONUS = `(?:-(?:${Array.from({ length: SQUAD_BONUS.rolls }, (_, k) => k + 1).join('|')}))?`;
/**
 * An owned weapon's uid: `h` and the horde number that dropped it; `r` and the replay win
 * that dropped it (ID-098), either with a bonus gun's `BONUS` (ID-122); `n` or `x` and the
 * Nightmare or Hell horde that dropped it (ID-218), the same; `p`, the patrol
 * number that found it and its place in the haul; or a survivor's (`SURVIVOR_ID`).
 */
const UID = new RegExp(
  `^(?:h[1-9][0-9]{0,5}${BONUS}|r[1-9][0-9]{0,5}${BONUS}|p[1-9][0-9]{0,5}-(?:${Array.from({ length: MAX_FOUND }, (_, k) => k).join('|')})|s[1-9][0-9]{0,5}-[0-9]|c[1-9][0-9]{0,5}|f[1-9][0-9]{0,4}|n[1-9][0-9]{0,5}${BONUS}|x[1-9][0-9]{0,5}${BONUS}|m[1-9][0-9]{0,5}-[1-4]|t[1-${THEME_IDS.length}])$`,
);
/**
 * The most owned weapons a save holds: the full game's armoury, or the horde-only stash
 * (ID-122: 40, up to `STASH_CAP_MAX` with every slot bought, ID-179) and a primary and secondary in each camp survivor's hands (ID-147: squad
 * and bench).
 */
export const MAX_OWNED = Math.max(ARMOURY_CAP, STASH_CAP_MAX + 2 * SQUAD_JOIN.max);
/** A survivor's id (design §10): `s`, the patrol and its try; or `c` and the camp level. */
const SURVIVOR_ID = /^(?:s([1-9][0-9]{0,5})-([0-9])|c([1-9][0-9]{0,5}))$/;
/** Every research queue entry: each node, and each perk's next level. */
const QUEUE_IDS: readonly QueueId[] = [
  ...RESEARCH_IDS,
  ...PERK_IDS.map((p): QueueId => `level-${p}`),
];
/** Seeds are 32-bit. */
const MAX_SEED = 0xffffffff;
/** Only a free weapon is held by id; any other is an owned item with a uid. */
const FREE_IDS: readonly FreeWeaponId[] = FREE_WEAPONS;
const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/** The parts of `Storage` the save uses, so tests can pass a plain object. */
export type SaveStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface Save {
  game: GameState;
  /** When it was written, in ms since the epoch. */
  savedAt: number;
  /** Set when a 5-row (v1) base was moved onto today's taller field. */
  grew?: true;
  /** Set when an old save's stat points were dropped for the level bonus (ID-146). */
  reworked?: true;
}

/**
 * How a save's old stat points read: `legacy` for a v12 or older save (ID-084: a patrol's
 * strength counted Grit); `points` for a v16 or older save, whose defenders and survivors
 * may hold `stats` and `banked` (ID-146: dropped); `reworked` is set by the readers when
 * anyone past level 1 had their points dropped. `jobSeed` is the seed a v17 or older
 * save's roster rolls its professions with (ID-149), null for a save that has them.
 */
interface StatsRead {
  legacy: boolean;
  points: boolean;
  reworked: boolean;
  jobSeed: number | null;
  /** Whether a survivor may hold `rest` (v19, ID-147). */
  rest: boolean;
  /** Whether a survivor may hold `startHp` (v22, ID-155); before it a rest may be up to `OLD_REST_MAX`. */
  startHp: boolean;
}

/** The page's storage, or null where it is blocked (some private modes throw on access). */
export function browserStorage(): SaveStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function encodeSave(game: GameState, savedAt: number): string {
  return JSON.stringify({ v: SAVE_VERSION, savedAt, game });
}

/** The save in `raw`, or null if it is missing, too big, not JSON or fails any check. */
export function decodeSave(raw: unknown): Save | null {
  if (typeof raw !== 'string' || raw.length > MAX_SAVE_CHARS) return null;
  try {
    return readSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Writes `raw` (from encodeSave); false when storage refuses (full, blocked). */
export function writeRaw(storage: SaveStorage, raw: string): boolean {
  try {
    storage.setItem(SAVE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function writeSave(storage: SaveStorage, game: GameState, savedAt: number): boolean {
  return writeRaw(storage, encodeSave(game, savedAt));
}

/**
 * The stored save, or null with `rejected` when one was there but could not be
 * read; that one is copied to REJECTED_KEY first (if it is of a sane size).
 */
export function loadSave(storage: SaveStorage): { save: Save | null; rejected: boolean } {
  let raw: string | null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return { save: null, rejected: false };
  }
  if (raw === null) return { save: null, rejected: false };
  const save = decodeSave(raw);
  if (save) return { save, rejected: false };
  // Only a value that could be ours is worth keeping; a huge one would just fill storage.
  // Only the latest rejected save is kept.
  if (raw.length <= MAX_SAVE_CHARS) {
    try {
      storage.setItem(REJECTED_KEY, raw);
    } catch {
      // Storage full: the new game still starts.
    }
  }
  return { save: null, rejected: true };
}

// The readers below throw Bad on the first problem. They build new objects field by
// field and check the rules the build actions keep, so a loaded game is one the
// game itself could have reached.

function readSave(v: unknown): Save {
  const o = obj(v, ['v', 'savedAt', 'game']);
  if (
    ![
      SAVE_VERSION,
      33,
      32,
      31,
      30,
      29,
      28,
      27,
      26,
      25,
      24,
      23,
      22,
      21,
      20,
      19,
      18,
      17,
      16,
      15,
      14,
      13,
      12,
      11,
      10,
      9,
      8,
      7,
      6,
      5,
      4,
      3,
      2,
      1,
    ].includes(o.v as number)
  ) {
    fail('version');
  }
  const savedAt = int(o.savedAt, 0, MAX_TIME);
  const ver = o.v as number;
  const materials = ver >= 4 ? MATERIALS : BUILDING_MATERIALS;
  const patrols = ver >= 8 ? 'plazas' : ver >= 6 ? 'risk' : ver === 5 ? 'patrols' : null;
  const camp = ver >= 7 ? (ver >= 10 ? 'cars' : ver === 9 ? 'survivors' : 'camp') : null;
  const queue = ver >= 11;
  const reserve = ver >= 12;
  const farm = ver >= 15;
  const pick = ver >= 16;
  const stats: StatsRead = {
    legacy: ver < 13,
    points: ver < 17,
    reworked: false,
    // A v17 or older save's survivors roll their profession from its time (ID-149).
    jobSeed: ver < 18 ? textSeed(String(savedAt)) : null,
    rest: ver >= 19,
    startHp: ver >= 22,
  };
  const grid = ver === 1 ? V1_GRID : GRID;
  const game = readGame(
    o.game,
    savedAt,
    grid,
    materials,
    patrols,
    camp,
    queue,
    reserve,
    farm,
    pick,
    stats,
    ver >= 20,
    ver >= 21,
    ver >= 23,
    ver >= 24,
    ver >= 25,
    ver >= 26,
    ver >= 27,
    ver >= 28,
    ver >= 29,
    ver >= 30,
    ver >= 31,
    ver >= 32,
    ver >= 33,
    ver >= 34,
  );
  return {
    game,
    savedAt,
    ...(ver === 1 ? { grew: true as const } : {}),
    ...(stats.reworked ? { reworked: true as const } : {}),
  };
}

function readGame(
  v: unknown,
  savedAt: number,
  grid: Grid,
  materials: readonly Material[],
  /** What the save's patrols carry: none (v4 and older), no risk yet (v5), no plazas yet (v6, v7), or all of it. */
  patrols: 'patrols' | 'risk' | 'plazas' | null,
  /** What the save's camp carries: none (v6 and older), no survivors yet (v7, v8), no car yet (v9), or all of it. */
  hasCamp: 'camp' | 'survivors' | 'cars' | null,
  /** Whether the save has the research queue and perk levels (v11). */
  hasQueue: boolean,
  /** Whether the save has the reserve (v12). */
  hasReserve: boolean,
  /** Whether the save has farming (v15). */
  hasFarm: boolean,
  /** Whether the save has the horde-only skill pick (v16). */
  hasPick: boolean,
  stats: StatsRead,
  /** Whether the save may hold `joining` (v20). */
  mayJoin: boolean,
  /** Whether the save may hold `autoSquad` (v21). */
  mayAuto: boolean,
  /** Whether the save may hold `slots` (v23). */
  maySlots: boolean,
  /** Whether the save may hold `mode` and `modes` (v24). */
  mayModes: boolean,
  /** Whether the save may hold `map` and `medicine` (v25). */
  mayMap: boolean,
  /** Whether the save may hold `themes` (v26). */
  mayThemes: boolean,
  /** Whether the save may hold `tech` (v27). */
  mayTech: boolean,
  /** Whether the save may hold `kit` (v28). */
  mayKit: boolean,
  /** Whether the save may hold a Legendary or Mythic gun (v29). */
  mayGrades: boolean,
  /** Whether the save may hold `autoSalvage` (v30). */
  mayAutoSalvage: boolean,
  /** Whether the save may hold `autoBestGun` (v31). */
  mayAutoBestGun: boolean,
  /** Whether the save may hold `cardBlock` (v32). */
  mayCardBlock: boolean,
  /** Whether the save may hold Card Block I and II in `tech` (v33); an older save's Card Block is the third tier. */
  mayCardTiers: boolean,
  /** Whether the save may hold the Skills nodes in `tech` and Gunship Run in `skillPick` (v34). */
  maySkills: boolean,
): GameState {
  const lacks = (key: string): boolean =>
    typeof v === 'object' && v !== null && !Object.hasOwn(v, key);
  // A save from before the armoury (0.4.5 and older) has none: it starts empty. One
  // from before the Lab (0.4.6 and older) has no Lab and nothing researched, and
  // keeps its tiers. One from before the battery bank (0.4.7 and older) gets a new
  // game's power. One from before perks (0.4.24 and older) gets a new game's perk.
  const old = {
    armoury: lacks('armoury'),
    lab: lacks('lab') && lacks('research'),
    power: lacks('power'),
    perks: lacks('perks'),
  };
  const o = obj(v, [
    'hordeNumber',
    'base',
    'stock',
    'tiers',
    'roster',
    ...(old.armoury ? [] : ['armoury']),
    ...(old.lab ? [] : ['lab', 'research']),
    ...(old.power ? [] : ['power']),
    ...(old.perks ? [] : ['perks']),
    ...(patrols ? ['patrols', 'patrolsSent', 'reports'] : []),
    ...(patrols === 'risk' || patrols === 'plazas' ? ['leftBehind'] : []),
    ...(hasCamp ? ['camp'] : []),
    ...(hasQueue ? ['queue', 'perkLevels'] : []),
    ...(hasReserve ? ['reserve'] : []),
    ...(hasFarm ? ['farm'] : []),
    ...(hasPick ? ['skillPick'] : []),
    // Written only while someone is asking to join (ID-150).
    ...(mayJoin && !lacks('joining') ? ['joining'] : []),
    // Written only while ticked (ID-154).
    ...(mayAuto && !lacks('autoSquad') ? ['autoSquad'] : []),
    // Written only once a slot is bought (ID-179).
    ...(maySlots && !lacks('slots') ? ['slots'] : []),
    // Written only on a difficulty mode, or once one has been played (ID-218).
    ...(mayModes && !lacks('mode') ? ['mode'] : []),
    ...(mayModes && !lacks('modes') ? ['modes'] : []),
    // Written only once a blueprint has dropped (ID-209).
    ...(maySlots && !lacks('craft') ? ['craft'] : []),
    // Written only once the map is drawn, and once a patrol brought Medicine (ID-219).
    ...(mayMap && !lacks('map') ? ['map'] : []),
    ...(mayMap && !lacks('medicine') ? ['medicine'] : []),
    // Written only once the game has a theme seed or has beaten a theme (ID-238).
    ...(mayThemes && !lacks('themes') ? ['themes'] : []),
    // Written only once a Research Center node is bought (ID-263).
    ...(mayTech && !lacks('tech') ? ['tech'] : []),
    // Written only once a starting card is picked (ID-284).
    ...(mayKit && !lacks('kit') ? ['kit'] : []),
    // Written only while Auto Salvage is set (ID-318).
    ...(mayAutoSalvage && !lacks('autoSalvage') ? ['autoSalvage'] : []),
    // Written only while Auto Best Gun is on (ID-319).
    ...(mayAutoBestGun && !lacks('autoBestGun') ? ['autoBestGun'] : []),
    // Written only while a card is blocked (ID-334).
    ...(mayCardBlock && !lacks('cardBlock') ? ['cardBlock'] : []),
  ]);
  const craft = Object.hasOwn(o, 'craft') ? readCraft(o.craft) : null;
  const slots = Object.hasOwn(o, 'slots') ? readSlots(o.slots) : null;
  // Exactly `true`; anything else (a string, 1, an object) loads with it off.
  const auto = Object.hasOwn(o, 'autoSquad') && o.autoSquad === true;
  const tiers = readTiers(o.tiers);
  const lab = old.lab ? 0 : int(o.lab, 0, LAB_LEVELS.length);
  const research = old.lab ? [] : readResearch(o.research, lab, tiers);
  const hordeNumber = int(o.hordeNumber, 1, MAX_HORDE);
  const modes = Object.hasOwn(o, 'modes') ? readModes(o.modes) : null;
  const mode = Object.hasOwn(o, 'mode') ? oneOf(o.mode, HIGHER_MODES) : null;
  const progress = { hordeNumber, ...(modes ? { modes } : {}), ...(mode ? { mode } : {}) };
  // Read after the modes (ID-304): a grade node is kept only once its mode is open.
  const tech = Object.hasOwn(o, 'tech')
    ? readTech(o.tech, progress, mayGrades, mayCardTiers, maySkills)
    : [];
  const kit = Object.hasOwn(o, 'kit') ? readKit(o.kit, tech) : null;
  // An exact allow-list; anything else, or a setting whose node is not researched, reads as off (ID-318).
  const autoSalvage =
    Object.hasOwn(o, 'autoSalvage') && tech.includes('auto-salvage')
      ? asAutoSalvage(o.autoSalvage)
      : null;
  // Exactly `true`, and only while its node is researched; anything else reads as off (ID-319).
  const autoBestGun =
    Object.hasOwn(o, 'autoBestGun') && o.autoBestGun === true && tech.includes('auto-best-gun');
  // An allow-list over the pool, and only while its node is researched; anything else reads as none (ID-334).
  const cardBlock = Object.hasOwn(o, 'cardBlock') ? cleanBlocks(o.cardBlock, tech, BLOCK_POOL) : [];
  // A mode is open once the one before has beaten Horde 50; read off the hordes (ID-218).
  for (const m of HIGHER_MODES) {
    const before = modeBefore(m)!;
    if (modes && Object.hasOwn(modes, m) && beatenIn(progress, before) < MODE_UNLOCK_HORDE) {
      fail('mode progress before it is open');
    }
  }
  if (mode && !modeUnlocked(progress, mode)) fail('mode not open');
  const themes = Object.hasOwn(o, 'themes') ? readThemes(o.themes) : null;
  // A theme is cleared on a themed horde beaten, on any mode: no more cleared than themed hordes
  // beaten (ID-238). Which theme each rolled is not re-derived, so a retune never refuses a save.
  if (themes?.cleared && themes.cleared.length > themedSlotsBeaten(progress)) {
    fail('more themes cleared than themed hordes beaten');
  }
  const perkLevels = hasQueue
    ? readPerkLevels(o.perkLevels, research, hordeNumber)
    : ownedLevels(research);
  const queue = hasQueue ? readQueue(o.queue, savedAt, { lab, research, perkLevels }) : newQueue();
  const patrolsSent = patrols ? int(o.patrolsSent, 0, PATROL.max) : 0;
  const roster = readRoster(o.roster, savedAt, hordeNumber, patrolsSent, 1, stats);
  const reserve = hasReserve
    ? readRoster(o.reserve, savedAt, hordeNumber, patrolsSent, 0, stats)
    : [];
  // Only a v20 save gets this far with the key (the allow-list above refuses it before).
  const joining = Object.hasOwn(o, 'joining') ? readJoining(o.joining, savedAt, stats) : [];
  // The checks below treat the reserve as the roster it came from: one camp of people.
  const everyone = [...roster, ...reserve];
  const map = Object.hasOwn(o, 'map')
    ? readMap(o.map, reserve, Math.max(1, topBeaten(progress)), tech)
    : null;
  const medicine = Object.hasOwn(o, 'medicine') ? int(o.medicine, 0, MAP_PATROL.medicineMax) : 0;
  if (new Set(everyone.map((d) => d.id)).size !== everyone.length) fail('id twice');
  if (joining.some((j) => everyone.some((d) => d.id === j.id))) fail('joiner already in the camp');
  if (everyone.length + joining.length > SQUAD_JOIN.max) fail('camp past its cap with joiners');
  const cars = hasCamp === 'cars';
  const survivors = hasCamp === 'survivors' || cars;
  const risk = patrols === 'risk' || patrols === 'plazas';
  const plazas = patrols === 'plazas';
  const out = patrols
    ? readPatrols(o.patrols, savedAt, hordeNumber, patrolsSent, everyone, plazas, cars, stats)
    : [];
  const game: GameState = {
    hordeNumber,
    ...(mode ? { mode } : {}),
    ...(modes ? { modes } : {}),
    ...(themes ? { themes } : {}),
    base: readBase(o.base, tiers, research.includes('auto-turret'), grid),
    stock: readStock(o.stock, materials),
    tiers,
    roster: everyone,
    armoury: old.armoury
      ? []
      : arr(o.armoury, 0, MAX_OWNED).map((w) => readOwned(w, hordeNumber, patrolsSent)),
    lab,
    research,
    queue,
    power: old.power ? newPower() : readPower(o.power, savedAt, bankCap({ research })),
    perks: old.perks ? [START_PERK] : readPerks(o.perks, research, perkLevels),
    perkLevels,
    patrols: out,
    patrolsSent,
    reports: patrols
      ? readReports(o.reports, savedAt, patrolsSent, out, risk, plazas, survivors, stats)
      : [],
    leftBehind: risk ? readLeftBehind(o.leftBehind, hordeNumber, patrolsSent, plazas) : [],
    camp: hasCamp
      ? readCamp(o.camp, savedAt, survivors, cars, carLimit({ research }), stats)
      : newCamp(),
    reserve: [],
    farm: hasFarm ? readFarm(o.farm) : newFarm(),
    skillPick: hasPick ? readSkillPick(o.skillPick, research, tech) : [...START_SKILLS],
  };
  // Each car out is one the camp built, on one patrol at a time.
  const taken = out.flatMap((p) => (p.car === null ? [] : [p.car]));
  if (taken.some((c) => c >= game.camp.cars)) fail('car not built');
  if (new Set(taken).size !== taken.length) fail('car on two patrols');
  // The horde-only camp grows to `SQUAD_JOIN.max` whatever the camp's slots (ID-066,
  // ID-147), and such a save still loads once the full game is back.
  const room = Math.max(campSlots(game), SQUAD_JOIN.max);
  if (game.roster.length > room) fail('more people than camp slots');
  // A free recruit's number comes from the camp's count, so the next one is always new.
  for (const d of [...game.roster, ...joining]) {
    const n = RECRUIT.exec(d.id)?.[1];
    if (n !== undefined && Number(n) > game.camp.recruits) fail('recruit not counted');
  }
  // Each owned weapon is one item, in the armoury, in one pair of hands or left on the
  // map: the camp keeps at most ARMOURY_CAP, the horde-only stash `STASH_CAP` and the squad's hands.
  const owned = [
    ...game.armoury,
    ...game.roster.flatMap((d) => [d.loadout.primary, d.loadout.secondary]),
  ].filter((h): h is OwnedWeapon => typeof h === 'object' && h !== null);
  if (owned.length > MAX_OWNED) fail('too many weapons');
  // Survivors waiting to join, in patrol reports and camp offers (design §10, §11).
  const waiting = [
    ...game.reports.flatMap((r) => r.survivors),
    ...game.camp.offers.flatMap((c) => (c.survivor ? [c.survivor] : [])),
  ];
  const every = [
    ...owned,
    ...game.leftBehind.map((l) => l.weapon),
    ...waiting.map((s) => s.weapon),
  ];
  if (new Set(every.map((w) => w.uid)).size !== every.length) fail('weapon twice');
  // A grade above Relic (ID-304) is a v29 gun: no older save wrote one.
  const isGrade = (w: { rarity: string }): boolean =>
    w.rarity === 'legendary' || w.rarity === 'mythic';
  if (
    !mayGrades &&
    [...every, ...game.reports.flatMap((r) => [...r.weapons, ...r.recovered])].some(isGrade)
  ) {
    fail('grade gun in an old save');
  }
  // A map patrol's guns (`m<no>-<k>`, ID-219) come from one already sent, and reach the camp
  // only once its report is taken.
  const mapOut = new Set(map?.patrols.map((p) => p.no) ?? []);
  for (const w of every) {
    const m = /^m([0-9]+)-/.exec(w.uid);
    if (m && (Number(m[1]) > (map?.sent ?? 0) || mapOut.has(Number(m[1])))) {
      fail('weapon from a map patrol not back');
    }
  }
  // A replay's drop (`r<k>`) comes from a replay already won (ID-098).
  if (
    every.some(
      (w) => w.uid.startsWith('r') && Number(w.uid.slice(1).split('-')[0]) > game.farm.replays,
    )
  ) {
    fail('replay drop from the future');
  }
  // A crafted gun's uid (`f<n>`, ID-209) names a gun already crafted.
  const made = craft?.made ?? 0;
  if (every.some((w) => w.uid.startsWith('f') && Number(w.uid.slice(1)) > made)) {
    fail('crafted gun from the future');
  }
  // A theme's first-clear gun (`t<k>`, ID-238) answers a theme already cleared, at Military or better.
  for (const w of every) {
    const m = new RegExp(`^t([1-${THEME_IDS.length}])$`).exec(w.uid);
    if (!m) continue;
    const id = THEME_IDS[Number(m[1]) - 1]!;
    const answers: readonly string[] = THEMES[id].answers;
    if (
      !game.themes?.cleared?.includes(id) ||
      !answers.includes(w.base) ||
      RARITY_ORDER.indexOf(w.rarity) < RARITY_ORDER.indexOf(THEME.rarityFloor)
    ) {
      fail('theme gun from the future');
    }
  }
  // A first clear on a mode (`n<k>`, `x<k>`, ID-218) names a horde of that mode already beaten.
  for (const w of every) {
    const m = /^([nx])([0-9]+)/.exec(w.uid);
    if (m && Number(m[2]) >= localHorde(game, m[1] === 'n' ? 'nightmare' : 'hell')) {
      fail('mode drop from the future');
    }
  }
  // A gun level (ID-098) only in a v15 save, and from a horde beaten on some mode (as its
  // effective number, ID-218), in every slot: a survivor waiting is read with no horde bound,
  // so this is the check that holds for all.
  const top = Math.max(1, topBeaten(game));
  for (const w of every) {
    if (w.level !== undefined && (!hasFarm || w.level > top)) fail('gun level');
  }
  const people = [...game.roster.map((d) => d.id), ...waiting.map((s) => s.id)];
  if (new Set(people).size !== people.length) fail('survivor twice');
  // A patrol's weapons reach the camp when it comes back, not before.
  const away = new Set(out.map((p) => p.no));
  if (every.some((w) => /^[ps]/.test(w.uid) && away.has(Number(w.uid.slice(1).split('-')[0])))) {
    fail('weapon from a patrol still out');
  }
  // A survivor (and their weapon) comes from a patrol sent or a camp level reached.
  const level = campLevelOf(game.camp.xp).level;
  for (const id of [...people, ...every.map((w) => w.uid)]) {
    const m = SURVIVOR_ID.exec(id);
    if (m && Number(m[1] ?? 0) > patrolsSent) fail('survivor from the future');
    if (m && Number(m[2] ?? 0) >= SURVIVOR.tries) fail('survivor try');
    if (m && Number(m[3] ?? 0) > level) fail('survivor from the future');
  }
  // Loading a save is between hordes: batteries waiting in storage go into the bank.
  // The horde-only build fights with a squad of at most SQUAD_CAP, nobody resting in it
  // (ID-147); the full game takes the reserve back onto the roster.
  const loaded = loadBatteries(game);
  const camp = {
    ...loaded,
    roster,
    reserve,
    ...(joining.length > 0 ? { joining } : {}),
    ...(auto ? { autoSquad: true as const } : {}),
    ...(slots ? { slots } : {}),
    ...(craft ? { craft } : {}),
    ...(map ? { map } : {}),
    ...(medicine > 0 ? { medicine } : {}),
    ...(tech.length > 0 ? { tech } : {}),
    ...(kit ? { kit } : {}),
    ...(autoSalvage ? { autoSalvage } : {}),
    ...(autoBestGun ? { autoBestGun: true as const } : {}),
    ...(cardBlock.length > 0 ? { cardBlock } : {}),
  };
  if (!HORDE_ONLY) return loaded;
  // A stash past the loaded slots' cap (an older save's) is kept as it is and never grows.
  return settleSquad(capSquad(camp));
}

/**
 * The blueprints (ID-209): exactly `blueprints` and `made`. `made` is a whole number from 0 to
 * `CRAFT_MADE_MAX`; `blueprints` a plain object whose keys are known blueprint gun types only
 * (a look-alike, `__proto__` or the free pistol is refused), each a whole count from 1 to
 * `BLUEPRINT.cap`. Written only when there is something to keep, so an empty one is refused
 * too. Copies only the named gun types into a fresh object.
 */
function readCraft(v: unknown): Craft {
  const o = obj(v, ['blueprints', 'made']);
  const made = int(o.made, 0, CRAFT_MADE_MAX);
  const raw = o.blueprints;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('blueprints');
  if (Object.getPrototypeOf(raw) !== Object.prototype) fail('blueprints');
  for (const key of Object.keys(raw)) {
    if (!(BLUEPRINT_GUNS as readonly string[]).includes(key)) fail('unknown blueprint');
  }
  const blueprints: Blueprints = {};
  for (const base of BLUEPRINT_GUNS) {
    if (Object.hasOwn(raw, base)) {
      blueprints[base] = int((raw as Obj)[base], 1, BLUEPRINT.cap);
    }
  }
  if (Object.keys(blueprints).length === 0 && made === 0) fail('empty craft');
  return { blueprints, made };
}

/** A seed: a whole 32-bit number. */
const SEED_MAX = 0xffffffff;
/** The most map patrols a save can count: a found gun's uid (`m<no>-<k>`) has room for it. */
const MAP_SENT_MAX = 999_999;
/** The most a team's power can be (a Squad Power share; far above any reached). */
const POWER_MAX = 1e15;

/**
 * The world map (ID-219): exactly `seed`, `drawn`, `areas`, `patrols`, `sent`. `MAP_PATROL.areas`
 * areas, each a known kind (once) and danger; at most one patrol per area, at an area on the
 * map with its danger, numbered 1 to `sent` (each once). Its members are 1 to
 * `MAP_PATROL.max` ids of `bench` survivors, none twice, none on two patrols; its times are
 * whole, from 0 to `MAX_TIME`, `backAt` exactly the trip after `sentAt`; its best horde 1 to
 * `top`; its power 0 to `POWER_MAX`. Copies only the named fields into fresh objects.
 */
function readMap(
  v: unknown,
  bench: readonly RosterDefender[],
  top: number,
  tech: readonly TechId[],
): WorldMap {
  const o = obj(v, ['seed', 'drawn', 'areas', 'patrols', 'sent']);
  const seed = int(o.seed, 0, SEED_MAX);
  const drawn = int(o.drawn, MAP_PATROL.areas, MAP_DRAWS_MAX);
  const sent = int(o.sent, 0, MAP_SENT_MAX);
  const areas = arr(o.areas, MAP_PATROL.areas, MAP_PATROL.areas).map((a): MapArea => {
    const ao = obj(a, ['kind', 'danger']);
    return { kind: oneOf(ao.kind, AREA_IDS), danger: oneOf(ao.danger, DANGER_IDS) };
  });
  if (new Set(areas.map((a) => a.kind)).size !== areas.length) fail('area twice');
  const patrols = arr(o.patrols, 0, MAP_PATROL.areas).map((p): MapPatrol => {
    const po = obj(p, [
      'no',
      'area',
      'danger',
      'members',
      'sentAt',
      'backAt',
      'seed',
      'best',
      'power',
    ]);
    const area = oneOf(po.area, AREA_IDS);
    const danger = oneOf(po.danger, DANGER_IDS);
    if (!areas.some((a) => a.kind === area && a.danger === danger)) fail('patrol off the map');
    const members = arr(po.members, MAP_PATROL.min, MAP_PATROL.max).map((id) => text(id, 32, ID));
    if (new Set(members).size !== members.length) fail('member twice');
    if (members.some((id) => !bench.some((d) => d.id === id))) fail('member not on the bench');
    const sentAt = int(po.sentAt, 0, MAX_TIME);
    const backAt = int(po.backAt, 0, MAX_TIME + tripMsCut('dangerous', 0));
    // A trip is the full time, or the time of a Swift Patrols node researched (it may have been sent
    // before a later tier was bought, so every researched tier's cut counts; ID-315).
    const cuts = [
      0,
      ...tech.flatMap((id) =>
        Object.hasOwn(TECH_FX.trip, id) ? [TECH_FX.trip[id as keyof typeof TECH_FX.trip]] : [],
      ),
    ];
    if (!cuts.some((cut) => backAt === sentAt + tripMsCut(danger, cut))) fail('trip time');
    return {
      no: int(po.no, 1, sent),
      area,
      danger,
      members,
      sentAt,
      backAt,
      seed: int(po.seed, 0, SEED_MAX),
      best: int(po.best, 1, top),
      power: num(po.power, 0, POWER_MAX),
    };
  });
  if (new Set(patrols.map((p) => p.area)).size !== patrols.length) fail('two patrols at an area');
  if (new Set(patrols.map((p) => p.no)).size !== patrols.length) fail('patrol twice');
  const ids = patrols.flatMap((p) => p.members);
  if (new Set(ids).size !== ids.length) fail('member on two patrols');
  return { seed, drawn, areas, patrols, sent };
}

/**
 * The bought slots (ID-179): exactly `squad` and `stash`, whole numbers from 0 to the
 * purchases there are to make; null (none bought) for anything else, or for none at all.
 * Never throws, and copies only the two numbers.
 */
function readSlots(v: unknown): { squad: number; stash: number } | null {
  try {
    const o = obj(v, ['squad', 'stash']);
    const squad = int(o.squad, 0, SQUAD_SLOT_COSTS.length);
    const stash = int(o.stash, 0, STASH_SLOT.costs.length);
    return squad + stash > 0 ? { squad, stash } : null;
  } catch {
    return null;
  }
}

/**
 * The researched Research Center nodes (ID-263): the known ids of the list, each once, in
 * `TECH_IDS` order, with any node whose prerequisite is missing dropped (`cleanTech`), and
 * nothing else. Never throws: anything that is not a list loads as none researched, and a
 * list cut to twice the node count before any work, so a hostile one costs nothing.
 */
function readTech(
  v: unknown,
  progress: ModeProgress,
  mayGrades: boolean,
  mayCardTiers: boolean,
  maySkills: boolean,
): TechId[] {
  if (!Array.isArray(v)) return [];
  const list = v.slice(0, TECH_IDS.length * 2);
  // The gun grade nodes (ID-304) are v29's: an older save never wrote one, so it has none.
  const graded = mayGrades
    ? list
    : list.filter((id) => id !== 'grade-legendary' && id !== 'grade-mythic');
  // Card Block I and II (ID-345) are v33's: an older save never wrote them, so they are dropped, and an
  // older save's `card-block` (one 1,000 Scrap node, now the third tier) brings both, so its owner keeps
  // every block and is not charged again.
  const tiered = mayCardTiers
    ? graded
    : [
        ...graded.filter((id) => id !== 'card-block-1' && id !== 'card-block-2'),
        ...(graded.includes('card-block') ? ['card-block-1', 'card-block-2'] : []),
      ];
  // The Skills nodes (ID-291) are v34's: an older save never wrote one, so it has none.
  return cleanTech(
    maySkills ? tiered : tiered.filter((id) => !(SKILL_NODES as readonly TechId[]).includes(id)),
    progress,
  );
}

/**
 * The starting pick (ID-284): a plain object whose only keys are `ammo` and `throwable`, each an
 * exact string from its slot's list (`kitCards` of the cleaned `tech`: the card's unlock is
 * researched). Never throws: anything else (not an object, an array, another key, a number, a
 * long, bidi, zero-width or look-alike string, a card of the other slot) reads as none, a bad
 * slot as that slot's none. Null with no pick.
 */
function readKit(v: unknown, tech: readonly TechId[]): Kit | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  if (Object.keys(v).some((key) => key !== 'ammo' && key !== 'throwable')) return null;
  const out: Kit = {};
  for (const slot of ['ammo', 'throwable'] as const) {
    if (!Object.hasOwn(v, slot)) continue;
    const id = (v as Record<string, unknown>)[slot];
    const card =
      typeof id === 'string'
        ? kitCards({ tech: [...tech] }, slot).find((c) => c === id)
        : undefined;
    if (card !== undefined) out[slot] = card;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Who is asking to join (ID-150): 1 to `MAX_JOINING` free recruits (written only while
 * someone waits), each new as a first clear brings them: level 1, the free pistol and
 * nothing else, not resting.
 */
function readJoining(v: unknown, savedAt: number, stats: StatsRead): RosterDefender[] {
  arr(v, 1, MAX_JOINING);
  const list = readRoster(v, savedAt, 1, 0, 1, stats);
  for (const d of list) {
    const { primary, secondary, item } = d.loadout;
    const fresh = d.xp === 0 && primary === 'pistol' && secondary === null && item === null;
    if (
      !RECRUIT.test(d.id) ||
      !fresh ||
      d.rest !== undefined ||
      d.startHp !== undefined ||
      d.injuredUntil !== null
    ) {
      fail('bad joiner');
    }
  }
  return list;
}

/**
 * The camp (design §11): upgrades bought, lifetime camp XP, and picks and offers no more
 * than its levels have earned, each pick within its ranks and each offer distinct picks
 * still below the top. The floor's clock never runs past a recruit's wait from the save
 * (a clock set back is cut to that).
 */
function readCamp(
  v: unknown,
  savedAt: number,
  survivors: boolean,
  cars: boolean,
  maxCars: number,
  stats: StatsRead,
): Camp {
  const o = obj(v, [
    'upgrades',
    'xp',
    'picks',
    'offers',
    'recruitAt',
    'recruits',
    ...(cars ? ['cars'] : []),
  ]);
  const xp = int(o.xp, 0, MAX_COUNT);
  const p = obj(o.picks, CAMP_PICK_IDS);
  const picks = { ...NO_PICKS };
  for (const id of CAMP_PICK_IDS) picks[id] = int(p[id], 0, CAMP_PICK_RANKS);
  const offers = arr(o.offers, 0, CAMP_PICK_IDS.length * CAMP_PICK_RANKS).map((x): CampOffer => {
    // A v7 offer is a bare list of picks.
    const c = survivors ? obj(x, ['picks', 'survivor']) : { picks: x, survivor: null };
    const survivor = c.survivor === null ? null : readSurvivor(c.survivor, 'c', stats);
    // Level 1 to the camp level their offer came with (`c<level>`), at most 5.
    if (survivor && levelOf(survivor.xp).level > Number(survivor.id.slice(1))) {
      fail('survivor level');
    }
    const offer = arr(c.picks, survivor ? 0 : 1, survivor ? 2 : 3).map((id) =>
      oneOf(id, CAMP_PICK_IDS),
    );
    if (new Set(offer).size !== offer.length) fail('pick twice in an offer');
    if (offer.some((id) => picks[id] >= CAMP_PICK_RANKS)) fail('offer at the top rank');
    return { picks: offer, survivor };
  });
  const taken = CAMP_PICK_IDS.reduce((n, id) => n + picks[id], 0);
  if (taken + offers.length > campLevelOf(xp).level - 1) fail('picks not earned');
  return {
    upgrades: int(o.upgrades, 0, CAMP_UPGRADES.length),
    xp,
    picks,
    offers,
    recruitAt:
      o.recruitAt === null
        ? null
        : Math.min(int(o.recruitAt, 0, MAX_TIME), savedAt + CAMP_SIZE.recruitMs),
    recruits: int(o.recruits, 0, MAX_COUNT),
    cars: cars ? int(o.cars, 0, maxCars) : 0,
  };
}

function readTiers(v: unknown): Tier[] {
  const tiers = arr(v, 1, TIER_ORDER.length).map((t) => oneOf(t, TIER_ORDER));
  if (new Set(tiers).size !== tiers.length) fail('tier twice');
  return tiers;
}

/**
 * The skills ID-139 made cards: a save's skill pick, research or research queue may still
 * hold them, and they are dropped as it loads (no version bump: nothing else changed).
 */
const RETIRED_SKILLS: readonly string[] = ['flashbang', 'molotov'];

/** Array `v` of at most `max` entries plus the retired skills, without them. */
function unretired(v: unknown, max: number): unknown[] {
  return arr(v, 0, max + RETIRED_SKILLS.length).filter(
    (x) => typeof x !== 'string' || !RETIRED_SKILLS.includes(x),
  );
}

/**
 * Research the game could have done: known nodes, once each, in an order where each
 * one's earlier node comes first, each within `lab`'s level, and each one's tier
 * unlocked. A tier with no node behind it is allowed: a save from before the Lab
 * keeps its tiers, and must still load after it is saved again.
 */
function readResearch(v: unknown, lab: number, tiers: readonly Tier[]): ResearchId[] {
  const done: ResearchId[] = [];
  for (const x of unretired(v, RESEARCH_IDS.length)) {
    const id = oneOf(x, RESEARCH_IDS);
    const node = RESEARCH[id];
    if (done.includes(id)) fail('research twice');
    if (node.lab > lab) fail('research above the Lab');
    if (node.needs && !done.includes(node.needs)) fail('research out of order');
    if (node.tier && !tiers.includes(node.tier)) fail('tier not unlocked');
    done.push(id);
  }
  return done;
}

/** Equipped perks: known, once each, owned, and no more than the slots researched. */
function readPerks(
  v: unknown,
  research: readonly ResearchId[],
  levels: Readonly<PerkLevels>,
): PerkId[] {
  const perks: PerkId[] = [];
  for (const x of arr(v, 0, perkSlots({ research }))) {
    const id = oneOf(x, PERK_IDS);
    if (perks.includes(id)) fail('perk twice');
    if (levels[id] < 1) fail('perk not owned');
    perks.push(id);
  }
  return perks;
}

/** A v10 save's perk levels: the starting perk and each one researched, at level 1. */
function ownedLevels(research: readonly ResearchId[]): PerkLevels {
  const levels = newPerkLevels();
  for (const id of PERK_IDS) if ((research as readonly string[]).includes(id)) levels[id] = 1;
  return levels;
}

/**
 * Each perk's level, 0 (not owned) to the top: the starting perk and each one researched
 * owned, and no more owned besides than the boss hordes won could have given.
 */
function readPerkLevels(
  v: unknown,
  research: readonly ResearchId[],
  hordeNumber: number,
): PerkLevels {
  const o = obj(v, PERK_IDS);
  const levels = newPerkLevels();
  for (const id of PERK_IDS) levels[id] = int(o[id], 0, PERK_LEVEL.top);
  const base = ownedLevels(research);
  if (PERK_IDS.some((id) => base[id] > levels[id])) fail('researched perk not owned');
  const gifts = PERK_IDS.filter((id) => levels[id] > 0 && base[id] === 0).length;
  if (gifts > Math.floor((hordeNumber - 1) / HORROR.every)) fail('perk from no boss');
  return levels;
}

/**
 * The research queue: known entries, once each, each one the game would let be queued
 * behind the ones before it (Lab level, earlier node, perk owned, the queue's size). The
 * running one ends no later than its full time after the save (a clock set back is cut
 * to that, as rests are); an empty queue has no end.
 */
function readQueue(
  v: unknown,
  savedAt: number,
  game: Pick<GameState, 'lab' | 'research' | 'perkLevels'>,
): ResearchQueue {
  const o = obj(v, ['ids', 'endsAt']);
  const ids: QueueId[] = [];
  for (const x of unretired(o.ids, QUEUE_IDS.length)) {
    const id = oneOf(x, QUEUE_IDS);
    if (queueLock({ ...game, queue: { ids, endsAt: null } }, id) !== null) fail('queue entry');
    ids.push(id);
  }
  const head = ids[0];
  if (head === undefined) {
    // A queue that held only retired skills (ID-139) is empty now, its end with it.
    const retired = Array.isArray(o.ids) && o.ids.length > 0;
    if (o.endsAt !== null && !retired) fail('empty queue with an end');
    return newQueue();
  }
  const full = entryOf(game, head).minutes * 60_000;
  const endsAt = int(o.endsAt, 0, MAX_TIME);
  // A retired skill that was running (ID-139) hands over as if it had finished at its end:
  // the next entry starts then, and takes its own full time, never less.
  const headRetired = Array.isArray(o.ids) && o.ids[0] !== head;
  return { ids, endsAt: Math.min(headRetired ? endsAt + full : endsAt, savedAt + full) };
}

/** Exactly `materials`, each a whole count; any the save predates start at 0. */
function readStock(v: unknown, materials: readonly Material[]): Stock {
  const o = obj(v, materials);
  const stock = stockOf();
  for (const m of materials) stock[m] = int(o[m], 0, MAX_COUNT);
  return stock;
}

/**
 * The bank (0 to the cap), whole counts of Gas and each battery, and the generator.
 * Its clock never runs past the save: a later one (a clock set back) is cut to it.
 */
function readPower(v: unknown, savedAt: number, cap: number): Power {
  const o = obj(v, ['bank', 'gas', 'batteries', 'generator']);
  const b = obj(o.batteries, BATTERY_IDS);
  const batteries = {} as Power['batteries'];
  for (const id of BATTERY_IDS) batteries[id] = int(b[id], 0, MAX_COUNT);
  let generator: Power['generator'] = null;
  if (o.generator !== null) {
    const g = obj(o.generator, ['at']);
    generator = { at: g.at === null ? null : Math.min(int(g.at, 0, MAX_TIME), savedAt) };
  }
  return { bank: num(o.bank, 0, cap), gas: int(o.gas, 0, MAX_COUNT), batteries, generator };
}

function readBase(
  v: unknown,
  tiers: readonly Tier[],
  turretsResearched: boolean,
  grid: Grid,
): Base {
  // A base from before turrets (0.4.6 and older) has none, and one from before traps
  // (0.4.9 and older) has no traps key and loads with none. A base with traps but no
  // turrets key was never written, so its traps key is refused as unknown.
  const old = typeof v === 'object' && v !== null && !Object.hasOwn(v, 'turrets');
  const noTraps = old || (typeof v === 'object' && v !== null && !Object.hasOwn(v, 'traps'));
  const o = obj(v, ['layers', 'posts', ...(old ? [] : ['turrets']), ...(noTraps ? [] : ['traps'])]);
  const layers = arr(o.layers, 1, COLUMNS.length).map((l) => readLayer(l, tiers, grid));
  for (let i = 1; i < layers.length; i++) {
    if (layers[i]!.column <= layers[i - 1]!.column) fail('layers out of order');
  }
  // Each kind once per slot, plus a wall-walk's extra spots.
  const postSlots = POST_KINDS.length + WALK_SPOTS - 1;
  const posts = arr(o.posts, 0, COLUMNS.length * SEGMENTS * postSlots).map((p) =>
    readPost(p, grid),
  );
  for (let i = 1; i < posts.length; i++) {
    if (postOrder(posts[i - 1]!, posts[i]!) >= 0) fail('posts out of order');
  }
  for (const p of posts) {
    const layer = layers.find((l) => l.column === p.column);
    // The rules buildPost keeps: a wall-walk sits on a wall, the others behind one.
    if (p.kind === 'wall-walk' ? !layer?.slots[p.row] : !layer) fail('post with no wall');
  }
  const turrets = old
    ? []
    : arr(o.turrets, 0, COLUMNS.length * SEGMENTS * (TURRET_MOUNTS.length + WALK_SPOTS - 1)).map(
        (t) => readTurret(t, grid),
      );
  if (turrets.length > 0 && !turretsResearched) fail('turret not researched');
  for (let i = 1; i < turrets.length; i++) {
    if (turretOrder(turrets[i - 1]!, turrets[i]!) >= 0) fail('turrets out of order');
  }
  for (const t of turrets) {
    // The rules buildTurret keeps: a wall mount sits on a wall, a tower behind one, and a spot holds a post or a turret.
    const layer = layers.find((l) => l.column === t.column);
    if (t.mount === 'wall-walk' ? !layer?.slots[t.row] : !layer) fail('turret with no wall');
    if (
      posts.some(
        (p) =>
          p.kind === t.mount && p.column === t.column && p.row === t.row && spotOf(p) === spotOf(t),
      )
    ) {
      fail('turret on a post');
    }
  }
  const traps = noTraps ? [] : arr(o.traps, 0, SEGMENTS).map((t) => readTrap(t, grid));
  // The order buildTrap keeps, which also means one trap per cell.
  for (let i = 1; i < traps.length; i++) {
    if (traps[i]!.row <= traps[i - 1]!.row) fail('traps out of order');
  }
  return { layers, posts, turrets, traps };
}

function readTrap(v: unknown, grid: Grid): BaseTrap {
  const o = obj(v, ['kind', 'row', 'durability']);
  return {
    kind: oneOf(o.kind, TRAP_KINDS),
    row: int(o.row, 0, grid.rows - 1) + grid.shift,
    durability: int(o.durability, 0, TRAP_DURABILITY) + 0, // + 0 turns -0 into 0
  };
}

function readTurret(v: unknown, grid: Grid): BaseTurret {
  const keys = ['mount', 'column', 'row', 'condition'];
  const o = obj(v, hasSpot(v) ? [...keys, 'spot'] : keys);
  const mount = oneOf(o.mount, TURRET_MOUNTS);
  return {
    mount,
    column: int(o.column, 0, COLUMNS.length - 1),
    row: int(o.row, 0, grid.rows - 1) + grid.shift,
    ...readSpot(o, mount),
    condition: num(o.condition, 0, MAX_CONDITION) + 0, // + 0 turns -0 into 0
  };
}

const hasSpot = (v: unknown): boolean =>
  typeof v === 'object' && v !== null && Object.hasOwn(v, 'spot');

/**
 * A wall-walk's spot past the first, as `spotField` writes it: spot 0 is never written,
 * and only a wall-walk has others. A post from before spots (0.4.15 and older) has none:
 * it keeps the first spot of its segment.
 */
function readSpot(o: Obj, kind: PostKind): { spot?: number } {
  if (!Object.hasOwn(o, 'spot')) return {};
  if (kind !== 'wall-walk') fail('spot off a wall');
  return { spot: int(o.spot, 1, WALK_SPOTS - 1) };
}

function readLayer(v: unknown, tiers: readonly Tier[], grid: Grid): BaseLayer {
  const o = obj(v, ['column', 'slots']);
  const read = arr(o.slots, grid.rows, grid.rows).map((s) =>
    s === null ? null : readSegment(s, tiers),
  );
  const slots = Array.from({ length: SEGMENTS }, (_, row) => read[row - grid.shift] ?? null);
  if (slots.every((s) => s === null)) fail('empty layer');
  if (slots.filter((s) => s?.kind === 'gate').length > 1) fail('two gates');
  return { column: int(o.column, 0, COLUMNS.length - 1), slots };
}

function readSegment(v: unknown, tiers: readonly Tier[]): BaseSegment {
  const o = obj(v, ['kind', 'tier', 'hp', 'maxHp']);
  const kind = oneOf(o.kind, ['wall', 'gate'] as const);
  const tier = oneOf(o.tier, TIER_ORDER);
  if (!tiers.includes(tier)) fail('locked tier');
  // Max HP comes from today's numbers, not the save, so retuning a tier never
  // refuses an older save; HP above it is cut to it.
  num(o.maxHp, 1, MAX_COUNT); // shape only; the value is not used
  const maxHp = segmentMaxHp(kind, tier);
  return { kind, tier, hp: Math.min(int(o.hp, 0, MAX_COUNT), maxHp), maxHp };
}

function readPost(v: unknown, grid: Grid): BasePost {
  const keys = ['kind', 'column', 'row'];
  const o = obj(v, hasSpot(v) ? [...keys, 'spot'] : keys);
  const kind = oneOf(o.kind, POST_KINDS);
  return {
    kind,
    column: int(o.column, 0, COLUMNS.length - 1),
    row: int(o.row, 0, grid.rows - 1) + grid.shift,
    ...readSpot(o, kind),
  };
}

/**
 * The keys an old save's defender or survivor `v` may also hold (ID-146): `stats` and
 * `banked` in a v16 or older save, dropped as it loads (never read). Marks the save
 * `reworked` when someone at `xp` past level 1 had them.
 */
function oldPointKeys(v: unknown, read: StatsRead): string[] {
  if (!read.points || typeof v !== 'object' || v === null) return [];
  return ['stats', 'banked'].filter((k) => Object.hasOwn(v, k));
}

/** Notes an old save's points dropped from someone with lifetime `xp` past level 1 (ID-146). */
function dropPoints(xp: number, read: StatsRead): void {
  if (read.points && levelOf(xp).level > 1) read.reworked = true;
}

/** The order buildPost keeps posts in: column, then kind, then row, then spot. */
function postOrder(a: BasePost, b: BasePost): number {
  return (
    a.column - b.column ||
    (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) ||
    a.row - b.row ||
    spotOf(a) - spotOf(b)
  );
}

/** The order buildTurret keeps turrets in: column, then mount, then row, then spot. */
function turretOrder(a: BaseTurret, b: BaseTurret): number {
  return (
    a.column - b.column ||
    (a.mount < b.mount ? -1 : a.mount > b.mount ? 1 : 0) ||
    a.row - b.row ||
    spotOf(a) - spotOf(b)
  );
}

/** A loadout the game allows (design §6): a gun as primary, a shield only with a blade. */
function readLoadout(v: unknown, hordeNumber: number, patrolsSent: number): Loadout {
  const o = obj(v, ['primary', 'secondary', 'item']);
  const loadout: Loadout = {
    primary: readHeld(o.primary, hordeNumber, patrolsSent),
    secondary: o.secondary === null ? null : readHeld(o.secondary, hordeNumber, patrolsSent),
    item: o.item === null ? null : oneOf(o.item, ITEM_IDS),
  };
  if (loadoutError(loadout) !== null) fail('bad loadout');
  return loadout;
}

/** A free weapon by id, or an owned one. */
function readHeld(v: unknown, hordeNumber: number, patrolsSent: number): Held {
  return typeof v === 'string' ? oneOf(v, FREE_IDS) : readOwned(v, hordeNumber, patrolsSent);
}

/**
 * An LMG's slow affix from before ID-135 (5–15%, the LMG's slow is gone) read as the crit
 * affix it rolls now: 5 → 3% … 15 → 8%. Anything else, or a value out of range, as it is
 * (the range check that follows refuses a bad one).
 */
function lmgSlow(base: string, x: Obj): Obj {
  if (base !== 'lmg' || x.id !== 'slow' || typeof x.value !== 'number') return x;
  if (!Number.isInteger(x.value) || x.value < 5 || x.value > 15) return x;
  return { id: 'crit', value: 3 + Math.round((x.value - 5) / 2) };
}

/**
 * An owned weapon the game could have dropped: a uid from a horde already won or a
 * patrol already sent, and exactly its rarity's affixes, each one that fits the
 * weapon, once, in range.
 */
function readOwned(
  v: unknown,
  hordeNumber: number,
  patrolsSent: number,
  allowStep = true,
): OwnedWeapon {
  // A gun level (ID-098) is written only by v15 saves; absent, it is 1.
  const levelled = typeof v === 'object' && v !== null && Object.hasOwn(v, 'level');
  // An upgrade step (ID-208) is written only once a gun has one; absent, it is +0.
  // Only a gun in the stash or in hand can have one: a weapon left on the map or carried by a
  // survivor waiting to join was never in the camp's hands, so a step there is refused (the
  // key is unknown to it).
  const stepped = allowStep && typeof v === 'object' && v !== null && Object.hasOwn(v, 'step');
  const o = obj(v, [
    'uid',
    'base',
    'rarity',
    'affixes',
    ...(levelled ? ['level'] : []),
    ...(stepped ? ['step'] : []),
  ]);
  const uid = text(o.uid, 8 + String(MAX_FOUND - 1).length, UID);
  const from = Number(uid.slice(1).split('-')[0]);
  // A survivor's camp-level weapon (`c`) is checked against the camp, a replay's (`r`)
  // against the replays won, a mode's (`n`, `x`) against its horde and a map patrol's (`m`,
  // ID-219) against the patrols sent, once they are read.
  if (!/^[crfnxmt]/.test(uid) && from >= (uid.startsWith('h') ? hordeNumber : patrolsSent + 1)) {
    fail('weapon from the future');
  }
  const base = oneOf(o.base, WEAPON_IDS);
  const rarity = oneOf(o.rarity, RARITY_ORDER);
  const count = affixCount(base, rarity);
  const fits = affixesFor(base);
  const affixes = arr(o.affixes, count, count).map((a): Affix => {
    const x = lmgSlow(base, obj(a, ['id', 'value']));
    const id = oneOf(x.id, fits);
    const { min, max } = affixBounds(id, base);
    return { id, value: int(x.value, min, max) };
  });
  if (new Set(affixes.map((a) => a.id)).size !== affixes.length) fail('affix twice');
  // Whole, 0 to the top step; +0 is no field, so a gun has one form in the save.
  const step = stepped ? int(o.step, 0, GUN_UPGRADE.max) : 0;
  const gun: OwnedWeapon = { uid, base, rarity, affixes };
  // From a horde beaten: 1 to the highest, at least 1; `readGame` holds it to the highest beaten
  // on any mode (ID-218), which this reader does not know.
  if (levelled) gun.level = int(o.level, 1, MAX_GUN_LEVEL);
  if (step > 0) gun.step = step;
  return gun;
}

/**
 * Each higher mode's next horde (ID-218): a plain object with `nightmare`, `hell` or both, each
 * a whole number from 1 to `MAX_HORDE`; nothing else (`__proto__` and look-alikes included),
 * and never empty. Copies only the named keys into a fresh object.
 */
function readModes(v: unknown): NonNullable<GameState['modes']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail('modes');
  if (Object.getPrototypeOf(v) !== Object.prototype) fail('modes');
  const keys = Object.keys(v);
  if (keys.length === 0 || keys.some((k) => !(HIGHER_MODES as readonly string[]).includes(k))) {
    fail('unknown mode');
  }
  const out: NonNullable<GameState['modes']> = {};
  for (const m of HIGHER_MODES) {
    if (Object.hasOwn(v, m)) out[m] = int((v as Obj)[m], 1, MAX_HORDE);
  }
  return out;
}

/**
 * Themed hordes (ID-238): a plain object with `seed` (a 32-bit whole number), `cleared` (up to
 * every theme, each once, known ids only) or both; nothing else (`__proto__` and look-alikes
 * included), and never empty. Copies only the named keys into a fresh object, `cleared` in
 * `THEME_IDS` order. Whether `cleared` fits the hordes beaten is `readGame`'s check.
 */
function readThemes(v: unknown): NonNullable<GameState['themes']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail('themes');
  if (Object.getPrototypeOf(v) !== Object.prototype) fail('themes');
  const keys = Object.keys(v);
  if (keys.length === 0 || keys.some((k) => k !== 'seed' && k !== 'cleared'))
    fail('unknown theme key');
  const out: NonNullable<GameState['themes']> = {};
  if (Object.hasOwn(v, 'seed')) out.seed = int((v as Obj).seed, 0, MAX_SEED);
  if (Object.hasOwn(v, 'cleared')) {
    const list = arr((v as Obj).cleared, 1, THEME_IDS.length).map((t) => oneOf(t, THEME_IDS));
    if (new Set(list).size !== list.length) fail('theme twice');
    out.cleared = THEME_IDS.filter((t) => list.includes(t));
  }
  return out;
}

/** Farming (ID-098): replay wins, and the bad-luck count up to its guarantee. */
function readFarm(v: unknown): Farm {
  const o = obj(v, ['replays', 'badLuck']);
  // No more than a replay drop's uid can name (past it a replay drops nothing).
  return {
    replays: int(o.replays, 0, FARM.maxReplays),
    badLuck: int(o.badLuck, 0, FARM.guarantee),
  };
}

/**
 * The horde-only skill pick (ID-100): up to `SQUAD_SKILLS.max` known skills, each once. A
 * pick the retired skills leave empty (ID-139) falls back to Airstrike if it is researched.
 */
function readSkillPick(
  v: unknown,
  research: readonly ResearchId[],
  tech: readonly TechId[],
): SkillId[] {
  const raw = arr(v, 0, SQUAD_SKILLS.max);
  const known = unretired(raw, SQUAD_SKILLS.max).map((k) => oneOf(k, SKILL_IDS));
  if (new Set(known).size !== known.length) fail('skill twice');
  // Gunship Run (ID-291) is kept only while its node is in the cleaned `tech`; a locked one is dropped, not refused.
  const pick = known.filter((k) => k !== 'gunship' || tech.includes('gunship'));
  // A pick the drop (or the retired skills, ID-139) leaves empty falls back to Airstrike; a pick saved empty stays empty.
  if (pick.length === 0 && raw.length > 0) {
    if (known.length > 0) return ['airstrike'];
    if (research.includes('airstrike')) return ['airstrike'];
  }
  return pick;
}

function readRoster(
  v: unknown,
  savedAt: number,
  hordeNumber: number,
  patrolsSent: number,
  /** Fewest it may hold: 1 for the roster, 0 for the reserve. */
  min: number,
  stats: StatsRead,
): RosterDefender[] {
  const list = arr(v, min, MAX_ROSTER);
  const lacks = (key: string): boolean =>
    list.every((d) => typeof d === 'object' && d !== null && !Object.hasOwn(d, key));
  // A save from before loadouts (0.4.3 and older) has a single `weapon` on each instead.
  const old = { loadout: lacks('loadout') };
  const roster = list.map((d) => readDefender(d, savedAt, hordeNumber, patrolsSent, old, stats));
  if (new Set(roster.map((d) => d.id)).size !== roster.length) fail('id twice');
  return roster;
}

const DEFENDER_KEYS = ['id', 'name', 'xp', 'injuredUntil'];

function readDefender(
  v: unknown,
  savedAt: number,
  hordeNumber: number,
  patrolsSent: number,
  old: { loadout: boolean },
  read: StatsRead,
): RosterDefender {
  const has = (key: string): boolean =>
    typeof v === 'object' && v !== null && Object.hasOwn(v, key);
  const keys = [
    ...DEFENDER_KEYS,
    old.loadout ? 'weapon' : 'loadout',
    ...(read.jobSeed === null ? ['job'] : []),
    ...oldPointKeys(v, read),
    ...(read.rest && has('rest') ? ['rest'] : []),
    ...(read.startHp && has('startHp') ? ['startHp'] : []),
  ];
  const o = obj(v, keys);
  // Patched up (ID-155) means not resting: never both.
  if (Object.hasOwn(o, 'rest') && Object.hasOwn(o, 'startHp')) fail('rest and startHp');
  const xp = int(o.xp, 0, MAX_COUNT);
  dropPoints(xp, read);
  const id = text(o.id, 32, ID);
  return {
    id,
    name: text(o.name, 24, NAME),
    loadout: old.loadout
      ? loadoutFrom(oneOf(o.weapon, FREE_IDS))
      : readLoadout(o.loadout, hordeNumber, patrolsSent),
    xp,
    // Allow-listed (ID-149); an older save rolls one, the same each time it loads.
    job: read.jobSeed === null ? oneOf(o.job, JOB_IDS) : jobFor(id, read.jobSeed),
    // A rest never runs past RECOVERY_MS from when the game was saved; a later one (a
    // clock set back, a code from a device whose clock runs ahead) is cut to that.
    injuredUntil:
      o.injuredUntil === null
        ? null
        : Math.min(num(o.injuredUntil, 0, MAX_TIME), savedAt + RECOVERY_MS),
    // Allow-listed (ID-147): written only while resting, so never 0. A v19–v21 rest of up
    // to `OLD_REST_MAX` loads cut to today's most (ID-155).
    ...(Object.hasOwn(o, 'rest')
      ? {
          rest: Math.min(
            INJURY_REST.max,
            int(o.rest, 1, read.startHp ? INJURY_REST.max : OLD_REST_MAX),
          ),
        }
      : {}),
    // Allow-listed (ID-155): written only while patched up, from `PATCH_UP.hp` to `hpCap`.
    ...(Object.hasOwn(o, 'startHp')
      ? { startHp: num(o.startHp, PATCH_UP.hp, PATCH_UP.hpCap) }
      : {}),
  };
}

/**
 * Parties out (design §10): each sent once, in order, from patrol 1 to `patrolsSent`, to
 * a location on the map, after patrols opened. Each member is on the roster, on one
 * patrol only, and was fit when it left. A start after the save (a clock set back) is cut
 * to it, as the generator's is. Its strength is never above what the party has now:
 * levels and weapons don't change while away.
 */
function readPatrols(
  v: unknown,
  savedAt: number,
  hordeNumber: number,
  patrolsSent: number,
  roster: readonly RosterDefender[],
  plazas: boolean,
  /** Whether a patrol names the car it took (v10); an older one went on foot. */
  cars: boolean,
  stats: StatsRead,
): Patrol[] {
  const seen = new Set<string>();
  const patrols = arr(v, 0, roster.length).map((x): Patrol => {
    const o = obj(x, [
      'no',
      'location',
      'members',
      'sentAt',
      'sentHorde',
      'strength',
      'seed',
      ...(plazas ? ['buildings', 'focus', 'order'] : []),
      ...(cars ? ['car'] : []),
    ]);
    const no = int(o.no, 1, patrolsSent);
    const sentHorde = int(o.sentHorde, PATROL.unlock, hordeNumber);
    const location = oneOf(o.location, plazas ? PLACE_IDS : LOCATION_IDS);
    const reveal = revealOf(location);
    if (reveal === null || reveal > sentHorde) fail('location not on the map');
    const { buildings, focus, order } = plazas
      ? readOrders(o, location)
      : {
          buildings: [location as LocationId],
          focus: 'anything' as const,
          order: 'balanced' as const,
        };
    const sentAt = Math.min(int(o.sentAt, 0, MAX_TIME), savedAt);
    const members = arr(o.members, 1, roster.length).map((m) => {
      const id = text(m, 32, ID);
      const d = roster.find((r) => r.id === id);
      if (!d) fail('patrol member not on the roster');
      if (seen.has(id)) fail('member on two patrols');
      if (d.injuredUntil !== null && d.injuredUntil > sentAt) fail('sent injured');
      seen.add(id);
      return d;
    });
    const most = partyStrength(members);
    // A v12 or older patrol's strength counted Grit, which no longer adds to it (ID-084).
    const strength = stats.legacy
      ? Math.min(num(o.strength, 0, MAX_COUNT), most)
      : num(o.strength, 0, MAX_COUNT);
    if (strength > most) fail('patrol stronger than its party');
    return {
      no,
      location,
      buildings,
      focus,
      order,
      members: members.map((d) => d.id),
      sentAt,
      sentHorde,
      strength,
      seed: int(o.seed, 0, MAX_SEED),
      car: !cars || o.car === null ? null : int(o.car, 0, CAR.limit + CAR.more - 1),
    };
  });
  for (let i = 1; i < patrols.length; i++) {
    if (patrols[i]!.no <= patrols[i - 1]!.no) fail('patrols out of order');
  }
  return patrols;
}

/**
 * A patrol's or report's buildings, focus and order (ID-029): buildings of the place,
 * each once, in its order; a focus its buildings can drop; a known order.
 */
function readOrders(
  o: Obj,
  location: PlaceId,
): { buildings: LocationId[]; focus: Patrol['focus']; order: Patrol['order'] } {
  const buildings = arr(o.buildings, 1, MAX_BUILDINGS).map((b) => oneOf(b, LOCATION_IDS));
  const inOrder = buildingsOf(location).filter((b) => buildings.includes(b));
  if (inOrder.length !== buildings.length || inOrder.some((b, i) => b !== buildings[i])) {
    fail('buildings not in the place');
  }
  const focus = oneOf(o.focus, FOCUS_IDS);
  if (!focusOptions(buildings).includes(focus)) fail('focus not found there');
  return { buildings, focus, order: oneOf(o.order, ORDER_IDS) };
}

/**
 * Weapons the dead left on the map (design §10): at most `PATROL.left`, each an owned
 * weapon at a place that has been on the map.
 */
function readLeftBehind(
  v: unknown,
  hordeNumber: number,
  patrolsSent: number,
  plazas: boolean,
): LeftWeapon[] {
  return arr(v, 0, PATROL.left).map((x): LeftWeapon => {
    const o = obj(x, ['location', 'weapon']);
    const location = oneOf(o.location, plazas ? PLACE_IDS : LOCATION_IDS);
    const reveal = revealOf(location);
    if (reveal === null || reveal > hordeNumber) fail('location not on the map');
    return { location, weapon: readOwned(o.weapon, hordeNumber, patrolsSent, false) };
  });
}

/**
 * A survivor waiting to join (design §10): from a patrol (`s`) or a camp level-up (`c`),
 * a plain name, the XP of a level no higher than any tier, and an owned weapon whose uid is their id. Where the id comes from is checked
 * with the rest of the game.
 */
function readSurvivor(v: unknown, from: 's' | 'c', stats: StatsRead): Survivor {
  const o = obj(v, ['id', 'name', 'xp', 'weapon', ...oldPointKeys(v, stats)]);
  const id = text(o.id, 9, SURVIVOR_ID);
  if (!id.startsWith(from)) fail('survivor id');
  const xp = int(o.xp, 0, MAX_COUNT);
  const { level } = levelOf(xp);
  if (level > SURVIVOR.campLevel || xp !== xpForLevel(level)) fail('survivor level');
  // The weapon's uid is the survivor's own, so the future checks pass it through.
  const weapon = readOwned(o.weapon, MAX_HORDE, PATROL.max, false);
  if (weapon.uid !== id) fail('survivor weapon');
  dropPoints(xp, stats);
  return { id, name: text(o.name, 24, NAME), xp, weapon };
}

/** How a big horde ended; only a plaza has one. */
function readBigHorde(v: unknown, location: PlaceId): BigHorde | null {
  if (v === null) return null;
  if (!isPlaza(location)) fail('big horde at a single building');
  return oneOf(v, ['defeat', 'fence', 'overrun'] as const);
}

const noLost = (): Lost => ({
  stock: stockOf(),
  gas: 0,
  batteries: Object.fromEntries(BATTERY_IDS.map((b) => [b, 0])) as Record<Battery, number>,
  weapons: 0,
});

/** What a retreat dropped, at most `found` weapons. */
function readLost(v: unknown, found: number): Lost {
  const o = obj(v, ['stock', 'gas', 'batteries', 'weapons']);
  const b = obj(o.batteries, BATTERY_IDS);
  const batteries = {} as Record<Battery, number>;
  for (const id of BATTERY_IDS) batteries[id] = int(b[id], 0, MAX_COUNT);
  return {
    stock: readStock(o.stock, MATERIALS),
    gas: int(o.gas, 0, MAX_COUNT),
    batteries,
    weapons: int(o.weapons, 0, found),
  };
}

function readReportWeapon(w: unknown): ReportWeapon {
  const x = obj(w, ['base', 'rarity', 'kept']);
  if (typeof x.kept !== 'boolean') fail('kept');
  return {
    base: oneOf(x.base, WEAPON_IDS),
    rarity: oneOf(x.rarity, RARITY_ORDER),
    kept: x.kept,
  };
}

/**
 * Patrol reports: at most `PATROL.reports`, each from a patrol sent and back, oldest
 * first. The injured and dead are members named in it, never both; a wiped-out party
 * lost every member and brought back nothing. A v5 report (`risk` false) has no
 * casualties.
 */
function readReports(
  v: unknown,
  savedAt: number,
  patrolsSent: number,
  out: readonly Patrol[],
  risk: boolean,
  plazas: boolean,
  /** Whether reports list survivors waiting (v9). */
  survivors: boolean,
  stats: StatsRead,
): PatrolReport[] {
  const reports = arr(v, 0, PATROL.reports).map((x): PatrolReport => {
    const o = obj(x, [
      'no',
      'location',
      'names',
      'returnedAt',
      'stock',
      'gas',
      'batteries',
      'weapons',
      'xp',
      ...(risk ? ['injured', 'dead', 'wiped', 'recovered'] : []),
      ...(plazas ? ['buildings', 'searched', 'bigHorde', 'order', 'focus', 'lost'] : []),
      ...(survivors ? ['survivors'] : []),
    ]);
    const no = int(o.no, 1, patrolsSent);
    if (out.some((p) => p.no === no)) fail('report from a patrol still out');
    const b = obj(o.batteries, BATTERY_IDS);
    const batteries = {} as Record<Battery, number>;
    for (const id of BATTERY_IDS) batteries[id] = int(b[id], 0, MAX_COUNT);
    const names = arr(o.names, 0, MAX_ROSTER).map((n) => text(n, 24, NAME));
    const named = (list: unknown): string[] =>
      arr(list, 0, names.length).map((n) => text(n, 24, NAME));
    const injured = risk ? named(o.injured) : [];
    const dead = risk ? named(o.dead) : [];
    // Each member is hurt or killed once at most; names may repeat, so they are counted.
    const count = (list: readonly string[], name: string) => list.filter((n) => n === name).length;
    for (const n of [...injured, ...dead]) {
      if (count(injured, n) + count(dead, n) > count(names, n)) fail('casualty not in the party');
    }
    if (risk && typeof o.wiped !== 'boolean') fail('wiped');
    const wiped = risk && o.wiped === true;
    if (wiped !== (names.length > 0 && dead.length === names.length)) fail('wipe');
    const location = oneOf(o.location, plazas ? PLACE_IDS : LOCATION_IDS);
    const { buildings, focus, order } = plazas
      ? readOrders(o, location)
      : {
          buildings: [location as LocationId],
          focus: 'anything' as const,
          order: 'balanced' as const,
        };
    const bigHorde = plazas ? readBigHorde(o.bigHorde, location) : null;
    const searched = plazas ? int(o.searched, 0, buildings.length) : 1;
    // Only a retreat searches less than every building.
    if (searched !== buildings.length && bigHorde !== 'fence' && bigHorde !== 'overrun') {
      fail('searched less without a retreat');
    }
    // A building's haul has at most `PATROL.rolls + PATROL.bonusRolls` weapons.
    const maxWeapons = (PATROL.rolls + PATROL.bonusRolls) * buildings.length;
    const lost = plazas ? readLost(o.lost, maxWeapons) : noLost();
    const report: PatrolReport = {
      no,
      location,
      buildings,
      searched,
      bigHorde,
      order,
      focus,
      lost,
      names,
      injured,
      dead,
      wiped,
      returnedAt: Math.min(int(o.returnedAt, 0, MAX_TIME), savedAt),
      stock: readStock(o.stock, MATERIALS),
      gas: int(o.gas, 0, MAX_COUNT),
      batteries,
      weapons: arr(o.weapons, 0, maxWeapons).map(readReportWeapon),
      recovered: risk ? arr(o.recovered, 0, PATROL.left).map(readReportWeapon) : [],
      xp: int(o.xp, 0, MAX_COUNT),
      survivors: survivors
        ? arr(o.survivors, 0, SURVIVOR.tries).map((x) => {
            const s = readSurvivor(x, 's', stats);
            if (!s.id.startsWith(`s${no}-`)) fail('survivor from another patrol');
            if (levelOf(s.xp).level > tripOf(location, buildings).tier) fail('survivor level');
            return s;
          })
        : [],
    };
    const found =
      report.xp > 0 ||
      report.gas > 0 ||
      report.weapons.length > 0 ||
      report.recovered.length > 0 ||
      report.survivors.length > 0 ||
      MATERIALS.some((m) => report.stock[m] > 0) ||
      BATTERY_IDS.some((id) => batteries[id] > 0);
    if (wiped && found) {
      fail('a wiped-out party brought something back');
    }
    return report;
  });
  if (new Set(reports.map((r) => r.no)).size !== reports.length) fail('report twice');
  return reports;
}
