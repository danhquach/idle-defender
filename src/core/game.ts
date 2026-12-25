// The game between hordes (design §2): its state, a new game, XP and what a defender
// carries. Pure: every function returns new state. The horde-only loop is `hordeonly.ts`.
import { isOwned, type Held, type OwnedWeapon } from './armoury.ts';
import { newBase, type Base, type Tier } from './base.ts';
import type { Craft } from './craft.ts';
import { newCamp, recruit, type Camp } from './camp.ts';
import {
  DEFENDER_XP,
  START_PERK,
  START_SKILLS,
  START_STOCK,
  START_TIERS,
  ITEMS,
  FREE_WEAPONS,
  type AutoSalvage,
  type HigherMode,
  type JobId,
  type PerkId,
  type ResearchId,
  type SkillId,
  type Stock,
  type ThemeId,
} from './data.ts';
import { type TechId } from './techdata.ts';
import type { DefenderSpec, HordeState, UpgradeId } from './hordetypes.ts';
import { loadoutError, type Loadout } from './loadout.ts';
import type { LeftWeapon, Patrol, PatrolReport } from './patrol.ts';
import type { WorldMap } from './scout.ts';
import { newPerkLevels, type PerkLevels } from './perks.ts';
import { loadBatteries, newPower, type Power } from './power.ts';
import { newQueue, type ResearchQueue } from './research.ts';
import type { Refusal } from './refusal.ts';
import { jobFor } from './jobs.ts';
import { levelOf } from './stats.ts';

/**
 * A defender on the camp's roster: lifetime XP (the level and its bonus come from it, ID-146)
 * and a profession (ID-149).
 */
export interface RosterDefender extends DefenderSpec {
  xp: number;
  job: JobId;
  /** Injured until this time (ms); null when fit. */
  injuredUntil: number | null;
  /**
   * Horde-only (ID-147): hordes left to rest after an injury, 1 to `INJURY_REST.max`; absent
   * (or 0) when fit. Counts down one per horde played.
   */
  rest?: number;
  /**
   * Horde-only (ID-155): patched up by Paramedics after being downed, they fight the next
   * horde at this share of max HP (`PATCH_UP.hp` to `PATCH_UP.hpCap`); absent at full HP.
   * Gone once a horde is played.
   */
  startHp?: number;
}

/** The starting pick (ID-284): one ammo card and one throwable, each optional. */
export interface Kit {
  ammo?: UpgradeId;
  throwable?: UpgradeId;
}

export interface GameState {
  /** The next horde to fight; on a difficulty mode's own run, Normal's (ID-218). */
  hordeNumber: number;
  /**
   * The difficulty mode being played (ID-218, `modes.ts`): absent on Normal. Only one that
   * is unlocked; switched only between fights.
   */
  mode?: HigherMode;
  /** Each higher mode's next horde (ID-218, 1 to start); a mode never played is absent. */
  modes?: { nightmare?: number; hell?: number };
  /**
   * Themed hordes (ID-238): the `seed` the themes are picked from (`themeAt`; absent = 0) and
   * the themes `cleared` so far, in `THEME_IDS` order. Written only once there is one.
   */
  themes?: { seed?: number; cleared?: ThemeId[] };
  base: Base;
  stock: Stock;
  tiers: Tier[];
  roster: RosterDefender[];
  /** Owned weapons no defender carries (design §6 Gear). */
  armoury: OwnedWeapon[];
  /** Research Lab level; 0 = not built (design §11). */
  lab: number;
  /** Research nodes done, in the order researched. */
  research: ResearchId[];
  /** Research and perk levels queued, paid for, the first one running (design §11). */
  queue: ResearchQueue;
  /** The battery bank, batteries, Gas and generator (design §7). */
  power: Power;
  /** Commander perks equipped, one per perk slot (design §5). */
  perks: PerkId[];
  /** Each perk's level; 0 = not owned (design §5). */
  perkLevels: PerkLevels;
  /** Parties out on patrol (design §10), in the order sent. */
  patrols: Patrol[];
  /** Patrols sent so far; the next one is number `patrolsSent + 1`. */
  patrolsSent: number;
  /** The latest patrol reports, oldest first. */
  reports: PatrolReport[];
  /** Weapons the dead left on the map, oldest first, for the next patrol there (design §10). */
  leftBehind: LeftWeapon[];
  /** Capacity, camp XP and level picks, and the roster floor (design §11). */
  camp: Camp;
  /**
   * The horde-only bench (ID-147): survivors outside the squad (`roster`), resting or not
   * picked, in join order. The full game takes them back onto the roster.
   */
  reserve: RosterDefender[];
  /**
   * Horde-only (ID-150): survivors asking to join after a first clear, waiting for the
   * player's Accept or Refuse; absent (or empty) with nobody waiting. Each is already
   * counted in `camp.recruits`, so a refused one never comes back.
   */
  joining?: RosterDefender[];
  /**
   * Horde-only (ID-154): "Auto" ticked on the Roster, so `bestSquad` runs after each horde,
   * an accepted joiner, a let-go and "Best gun for everyone". Absent when off.
   */
  autoSquad?: true;
  /**
   * Horde-only (ID-318, Auto Salvage): new guns of this rarity or lower turn into Scrap as they arrive.
   * Absent when off; read only while the `auto-salvage` node is researched (`autoSalvageOf`).
   */
  autoSalvage?: AutoSalvage;
  /**
   * Horde-only (ID-319, Auto Best Gun): after each win, "Best gun for everyone" runs by itself.
   * Exactly `true`; absent when off; read only while the `auto-best-gun` node is researched (`autoBestGunOf`).
   */
  autoBestGun?: true;
  /**
   * Horde-only (ID-334, Card Block): upgrade cards never offered in a fight, up to the top Card Block tier's cap (6), in
   * `BLOCK_POOL` order. Absent while empty; read only while the `card-block` node is researched (`blocksOf`).
   */
  cardBlock?: UpgradeId[];
  /**
   * Horde-only (ID-179): the Scrap purchases made so far, `squad` slots (one each, at
   * `SQUAD_SLOT_COSTS`) and `stash` ones (`STASH_SLOT.add` slots each). Absent with none.
   */
  slots?: { squad: number; stash: number };
  /**
   * Horde-only (ID-263): the Research Center nodes bought with Scrap, in `TECH_IDS` order.
   * Absent with none (like `slots`), so an unresearched game saves and plays as before.
   */
  tech?: TechId[];
  /**
   * Horde-only (ID-284): the ammo card and the throwable picked to start the next horde with, each
   * kept from horde to horde until changed. Absent with none (like `tech`).
   */
  kit?: Kit;
  /**
   * Horde-only (ID-209): the blueprints held and the guns crafted so far; absent until a
   * blueprint drops.
   */
  craft?: Craft;
  /** Farming beaten hordes (ID-098): replay wins so far, and the bad-luck count. */
  farm: Farm;
  /**
   * The skills picked for the next horde-only fight (ID-100): up to `SQUAD_SKILLS.max`, in
   * pick order, each once. Kept between hordes, so the last pick is pre-selected.
   */
  skillPick: SkillId[];
  /**
   * Horde-only (ID-219): the world map's areas and the patrols out on it (`scout.ts`); absent
   * until the map is first drawn (a new game, or an older save, gets a fresh one).
   */
  map?: WorldMap;
  /** Horde-only (ID-219): Medicine patrols brought back, 0 to `MAP_PATROL.medicineMax`; absent at 0. */
  medicine?: number;
}

/**
 * Whether survivor `id` is out on a world-map patrol (ID-219): they can't fight, swap in,
 * join the squad or earn a bench share until the patrol's report is taken.
 */
export const onMapPatrol = (game: Pick<GameState, 'map'>, id: string): boolean =>
  game.map?.patrols.some((p) => p.members.includes(id)) ?? false;

/** Farming beaten hordes (ID-098, horde-only). */
export interface Farm {
  /** Replay wins so far; replay drop `n` has uid `r<n>`. */
  replays: number;
  /** Replay wins in a row whose drop was no upgrade, at most `FARM.guarantee`. */
  badLuck: number;
}

/** A new game's farming: nothing replayed. */
export const newFarm = (): Farm => ({ replays: 0, badLuck: 0 });

// The starter roster: one per profession, each with a pistol (design §6, §11).
const STARTER_ROSTER: readonly DefenderSpec[] = [
  { id: 'bob', name: 'Bob', loadout: { primary: 'pistol', secondary: null, item: null } },
  { id: 'jack', name: 'Jack', loadout: { primary: 'pistol', secondary: 'knife', item: null } },
  { id: 'john', name: 'John', loadout: { primary: 'pistol', secondary: 'toolkit', item: null } },
];

/**
 * A new game: the full game's (`'full'`), or the horde-only build's (`'horde'`, ID-066):
 * Horde 1 with one survivor carrying a pistol, free recruit 1. The rest is the full
 * game's, kept as it is (each horde-only fight is on a fresh `squadBase`).
 */
export function newGame(preset: 'full' | 'horde' = 'full', seed = 0): GameState {
  // A seed other than 0 also seeds the themed hordes (ID-238); 0 shares the older saves' sequence.
  const themes = seed === 0 ? {} : { themes: { seed: seed >>> 0 } };
  const game = { ...fullGame(), ...themes };
  if (preset === 'full') return game;
  return { ...game, roster: [recruit(1, seed)], camp: { ...game.camp, recruits: 1 } };
}

function fullGame(): GameState {
  return loadBatteries({
    hordeNumber: 1,
    base: newBase(),
    stock: { ...START_STOCK },
    tiers: [...START_TIERS],
    roster: STARTER_ROSTER.map((d) => ({
      ...d,
      loadout: { ...d.loadout },
      xp: 0,
      job: jobFor(d.id),
      injuredUntil: null,
    })),
    armoury: [],
    lab: 0,
    research: [],
    queue: newQueue(),
    power: newPower(),
    perks: [START_PERK],
    perkLevels: newPerkLevels(),
    patrols: [],
    patrolsSent: 0,
    reports: [],
    leftBehind: [],
    camp: newCamp(),
    reserve: [],
    farm: newFarm(),
    skillPick: [...START_SKILLS],
  });
}

/** Whether defender `id` is out on a patrol. */
const onPatrol = (game: Pick<GameState, 'patrols'>, id: string): boolean =>
  game.patrols.some((p) => p.members.includes(id));

/** Defender XP each defender who took part gets for winning horde `hordeNumber`. */
export function hordeXp(hordeNumber: number): number {
  return DEFENDER_XP.base + DEFENDER_XP.perHorde * hordeNumber;
}

/**
 * XP per defender who took part, in join order, and whether they were injured; none on a
 * loss. The fight's XP rate (ID-066) multiplies it, rounded down.
 */
export function xpGains(
  h: HordeState,
): { id: string; name: string; xp: number; injured: boolean }[] {
  if (h.outcome !== 'won') return [];
  const everyone = [
    ...h.defenders,
    ...h.bench,
    ...h.injured.map((i) => i.defender),
    // Pulled back in a mid-fight swap (ID-148).
    ...(h.swaps ?? []).map((x) => ({ id: x.outId, name: x.outName })),
  ];
  return h.tookPart.map((id) => ({
    id,
    name: everyone.find((d) => d.id === id)!.name,
    xp: Math.floor(hordeXp(h.hordeNumber) * (h.xpRate ?? 1)),
    injured: h.injured.some((i) => i.defender.id === id),
  }));
}

/** A win's XP line for one defender: the gain and the level after it. */
export interface LevelGain {
  id: string;
  name: string;
  xp: number;
  injured: boolean;
  level: number;
  /** XP into `level`, and what `level` costs. */
  into: number;
  next: number;
  /** Levels gained by this win. */
  levels: number;
}

/** `xpGains` against the roster of `game` (the game the horde was fought from): the levels each gain brings. */
export function levelGains(
  game: GameState,
  h: HordeState,
  gains: ReturnType<typeof xpGains> = xpGains(h),
): LevelGain[] {
  return gains.map((g) => {
    const before = game.roster.find((d) => d.id === g.id)?.xp ?? 0;
    const was = levelOf(before).level;
    const now = levelOf(before + g.xp);
    return {
      ...g,
      level: now.level,
      into: now.into,
      next: now.next,
      levels: now.level - was,
    };
  });
}

/** The owned weapons defender `d` carries. */
const carried = (d: Pick<RosterDefender, 'loadout'>): OwnedWeapon[] =>
  [d.loadout.primary, d.loadout.secondary].filter(isOwned);

/** Every owned weapon: the armoury's, then each defender's in roster order. */
function ownedWeapons(game: GameState): OwnedWeapon[] {
  return [...game.armoury, ...game.roster.flatMap(carried)];
}

/** Who carries owned weapon `uid`, or null when it is in the armoury (or unknown). */
export function carrierOf(game: GameState, uid: string): RosterDefender | null {
  return game.roster.find((d) => carried(d).some((w) => w.uid === uid)) ?? null;
}

/**
 * Gives `defenderId` the loadout `loadout` (design §6: free, any time between hordes,
 * injured or not); refused when the game doesn't allow it. An owned weapon is named by
 * its uid and comes out of the armoury; one it replaces goes back. Unknown ids throw.
 */
export function equip(
  game: GameState,
  defenderId: string,
  loadout: Loadout,
): { ok: true; game: GameState } | Refusal {
  const i = game.roster.findIndex((d) => d.id === defenderId);
  if (i < 0) throw new RangeError(`equip: no defender ${String(defenderId)}`);
  const me = game.roster[i]!;
  // A patrol takes its weapons with it (design §10).
  if (onPatrol(game, me.id)) return { ok: false, code: 'on-patrol', who: me.name };
  const known = (id: string | null, table: object): boolean =>
    id === null || Object.hasOwn(table, id);
  const owned = [...game.armoury, ...carried(me)];
  // An owned weapon is looked up by uid, so its numbers always come from the game, not the caller.
  const resolve = (h: Held | null): Held | null | undefined =>
    isOwned(h)
      ? (owned.find((w) => w.uid === h.uid) ?? ownedWeapons(game).find((w) => w.uid === h.uid))
      : h === null || (FREE_WEAPONS as readonly string[]).includes(h)
        ? h
        : undefined;
  const primary = resolve(loadout.primary);
  const secondary = resolve(loadout.secondary);
  if (
    primary === null ||
    primary === undefined ||
    secondary === undefined ||
    !known(loadout.item, ITEMS)
  ) {
    throw new RangeError(`equip: unknown loadout ${JSON.stringify(loadout)}`);
  }
  for (const h of [primary, secondary]) {
    if (!isOwned(h)) continue;
    const by = carrierOf(game, h.uid);
    if (by && by.id !== me.id) return { ok: false, code: 'carries', who: by.name, held: h };
  }
  if (isOwned(primary) && isOwned(secondary) && primary.uid === secondary.uid) {
    return { ok: false, code: 'one-weapon-two-slots' };
  }
  const next: Loadout = { primary, secondary, item: loadout.item };
  const why = loadoutError(next);
  if (why !== null) return why;
  const holding = new Set(carried({ loadout: next }).map((w) => w.uid));
  const roster = [...game.roster];
  roster[i] = { ...me, loadout: next };
  const armoury = owned.filter((w) => !holding.has(w.uid));
  return { ok: true, game: { ...game, roster, armoury } };
}
