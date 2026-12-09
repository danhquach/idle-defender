// The loop between hordes (design §2): build on the base, fight a horde, carry the
// damage, payout, XP and injuries back. Pure: every function returns new state, and
// real time comes in as `now` (ms since the epoch), never read from a clock.
import { gunSalvage, isOwned, rollDrop, type Held, type OwnedWeapon } from './armoury.ts';
import { newBase, type Base, type Tier } from './base.ts';
import type { Craft } from './craft.ts';
import {
  campXpAfter,
  cashRate,
  hordeCampOffers,
  newCamp,
  recoveryMs,
  recruit,
  startCash,
  type Camp,
} from './camp.ts';
import {
  ARMOURY_CAP,
  BOSS_PERK_GENES,
  DEFENDER_XP,
  FIND,
  GAS_PER_WIN,
  GENES,
  HORDE_PAYOUT,
  MATERIALS,
  MAX_COUNT,
  PERK_IDS,
  RECOVERY_MS,
  SKILL_IDS,
  START_PERK,
  START_SKILLS,
  START_STOCK,
  START_TIERS,
  ITEMS,
  FREE_WEAPONS,
  THEME,
  type AutoSalvage,
  type HigherMode,
  type JobId,
  type PerkId,
  type ResearchId,
  type SkillId,
  type Stock,
  type ThemeId,
  stockOf,
} from './data.ts';
import { type TechId } from './techdata.ts';
import { baseAfter, newHorde } from './horde.ts';
import { bossHorde } from './hordeboss.ts';
import type { DefenderSpec, HordeState, Injury, UpgradeId } from './hordetypes.ts';
import { loadoutError, type Loadout } from './loadout.ts';
import type { LeftWeapon, Patrol, PatrolReport } from './patrol.ts';
import type { WorldMap } from './scout.ts';
import { newPerkLevels, type PerkLevels } from './perks.ts';
import { bankCap, loadBatteries, newPower, runGenerator, type Power } from './power.ts';
import { advanceResearch, dropEntry, newQueue, type ResearchQueue } from './research.ts';
import { chance, createRng, pick, rngFrom } from './rng.ts';
import type { Refusal } from './refusal.ts';
import { jobFor } from './jobs.ts';
import { levelOf } from './stats.ts';
import { themeCleared, themeOf, withCleared } from './themes.ts';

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

function finite(name: string, now: number): void {
  if (!Number.isFinite(now)) throw new RangeError(`${name}: bad time ${now}`);
}

/** Fit to defend at `now`: never injured, or rested until then (design §11). */
export function available(d: RosterDefender, now: number): boolean {
  return d.injuredUntil === null || now >= d.injuredUntil;
}

/** Whether defender `id` is out on a patrol. */
export const onPatrol = (game: Pick<GameState, 'patrols'>, id: string): boolean =>
  game.patrols.some((p) => p.members.includes(id));

/** Clears every injury that has healed by `now`; returns `game` itself when none has. */
export function recover(game: GameState, now: number): GameState {
  finite('recover', now);
  if (!game.roster.some((d) => d.injuredUntil !== null && available(d, now))) return game;
  const g = structuredClone(game);
  for (const d of g.roster) if (available(d, now)) d.injuredUntil = null;
  return g;
}

/**
 * Scrap, Wood and Mutated Genes for a finished horde: a win pays in full; a loss pays a
 * quarter of the Scrap and Wood scaled by the wave reached, rounded down, so losing
 * never beats winning, and no Genes (§2).
 */
export function hordePayout(
  h: Pick<HordeState, 'hordeNumber' | 'outcome' | 'wave' | 'waveCount' | 'mutantKills' | 'bosses'>,
): Stock {
  if (h.outcome === 'fighting') throw new RangeError('hordePayout: the horde is still on');
  const { win, lossShare } = HORDE_PAYOUT;
  const share = h.outcome === 'won' ? 1 : (lossShare * h.wave) / h.waveCount;
  const pay = (m: { base: number; perHorde: number }): number =>
    Math.floor((m.base + m.perHorde * h.hordeNumber) * share);
  return stockOf({ scrap: pay(win.scrap), wood: pay(win.wood), genes: hordeGenes(h) });
}

/** Mutated Genes horde `h` pays (design §4, §11): a win only, more for mutants and a boss. */
export function hordeGenes(
  h: Pick<HordeState, 'hordeNumber' | 'outcome' | 'mutantKills' | 'bosses'>,
): number {
  if (h.outcome !== 'won') return 0;
  return (
    GENES.base +
    Math.floor(h.hordeNumber / GENES.every) +
    Math.floor(h.mutantKills / GENES.perMutants) +
    (bossHorde(h) ? GENES.boss : 0)
  );
}

/** A win's material find: what it is and how many. */
export interface Find {
  material: (typeof FIND.materials)[number];
  amount: number;
}

/**
 * The materials horde `h` finds (design §4), or null (most wins, every loss). Rolled
 * from where the fight's RNG ended, after the weapon drop's roll so those odds don't
 * move, so the result screen and `finishHorde` agree.
 */
export function hordeFind(h: Pick<HordeState, 'hordeNumber' | 'outcome' | 'rng'>): Find | null {
  if (h.outcome !== 'won') return null;
  const rng = rngFrom({ ...h.rng });
  rollDrop(rng, h.hordeNumber);
  if (!chance(rng, FIND.chance)) return null;
  return {
    material: pick(rng, FIND.materials),
    amount: FIND.base + Math.floor(h.hordeNumber / FIND.every),
  };
}

/** What a boss horde win adds (design §5): a perk not owned yet, or Genes once every perk is. */
export type BossReward = { perk: PerkId } | { genes: number };

/**
 * The reward for winning boss horde `h`, or null (no boss, or a loss): a perk `game` doesn't
 * own, or `BOSS_PERK_GENES` Genes once it owns them all. Pass `game` with its research run
 * to the horde's end. The perk is rolled from where the fight's RNG ended, on a stream of
 * its own, so the drop and the find don't move.
 */
export function hordeBossReward(
  game: Pick<GameState, 'perkLevels'>,
  h: Pick<HordeState, 'outcome' | 'bosses' | 'rng'>,
): BossReward | null {
  if (h.outcome !== 'won' || !bossHorde(h)) return null;
  const missing = PERK_IDS.filter((id) => game.perkLevels[id] < 1);
  if (missing.length === 0) return { genes: BOSS_PERK_GENES };
  return { perk: pick(createRng(h.rng.s ^ 0x85ebca6b), missing) };
}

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
export function ownedWeapons(game: GameState): OwnedWeapon[] {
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

/** A win's weapon drop: the weapon, and whether it fits in the armoury or was salvaged for `scrap`. */
export interface Drop {
  weapon: OwnedWeapon;
  kept: boolean;
  /** Scrap it was salvaged for; 0 when kept. */
  scrap: number;
}

/**
 * The weapon horde `h` drops for `game` (design §4), or null: a win only, rolled from
 * where the fight's RNG ended, so the result screen and `finishHorde` agree. With
 * `ARMOURY_CAP` owned weapons already it is salvaged for Scrap.
 */
export function hordeDrop(game: GameState, h: HordeState): Drop | null {
  if (h.outcome !== 'won') return null;
  const weapon = rollDrop(rngFrom({ ...h.rng }), h.hordeNumber);
  if (!weapon) return null;
  const kept = ownedWeapons(game).length < ARMOURY_CAP;
  return { weapon, kept, scrap: kept ? 0 : gunSalvage(weapon) };
}

/**
 * When `injury` heals, for a horde that ended at `now`: `rest` (`RECOVERY_MS` less any
 * Field Medic) from the injury, counted back from `now` in fight time (which stops during
 * offers, so never early).
 */
export function injuredUntil(
  horde: HordeState,
  injury: Injury,
  now: number,
  rest = RECOVERY_MS,
): number {
  finite('injuredUntil', now);
  return now - (horde.time - injury.at) * 1000 + rest;
}

/** Horde `game.hordeNumber` on the current base, with the defenders fit and home at `now`; `postId` indexes `game.base.posts`. */
export function startHorde(
  game: GameState,
  seed: number,
  defenderId: string,
  postId: number,
  now: number,
): HordeState {
  finite('startHorde', now);
  const fit = game.roster.filter((d) => available(d, now) && !onPatrol(game, d.id));
  if (!fit.some((d) => d.id === defenderId)) {
    throw new RangeError(`startHorde: ${String(defenderId)} can't defend`);
  }
  const theme = themeOf(game);
  return newHorde(seed, {
    hordeNumber: game.hordeNumber,
    ...(theme ? { theme } : {}),
    roster: fit.map(({ id, name, loadout, xp }) => ({ id, name, loadout: { ...loadout }, xp })),
    startDefenderId: defenderId,
    base: game.base,
    startPostId: postId,
    bank: game.power.bank,
    startedAt: now,
    // Gunship Run (ID-291) is unlocked by a Research Center node: the full game, which has none, never gets it.
    skills: SKILL_IDS.filter((id) => id === 'airstrike' && game.research.includes(id)),
    perks: game.perks,
    perkLevels: game.perkLevels,
    research: game.research,
    bankCap: bankCap(game),
    cashRate: cashRate(game.camp),
    startCash: startCash(game.camp),
  });
}

/**
 * Back to building at `now` (when the horde ended): the fight's damage stays and the
 * payout is added. A win gives XP, camp XP and its level-up offers, maybe a weapon or a
 * find, and moves on. The injured rest (`injuredUntil`). The bank keeps the charge left;
 * the generator's clock skips the fight, then it runs to `now` and batteries load.
 */
export function finishHorde(game: GameState, horde: HordeState, now: number): GameState {
  finite('finishHorde', now);
  if (horde.outcome === 'fighting') throw new RangeError('finishHorde: the horde is still on');
  if (horde.hordeNumber !== game.hordeNumber) {
    throw new RangeError(`finishHorde: horde ${horde.hordeNumber} is not this game's`);
  }
  const payout = hordePayout(horde);
  // Research that finished during the fight takes effect first, so a boss perk never
  // refunds a node that was already done.
  let g = structuredClone(advanceResearch(game, now));
  g.base = baseAfter(game.base, horde);
  const drop = hordeDrop(game, horde);
  if (drop?.kept) g.armoury.push(drop.weapon);
  else if (drop) payout.scrap += drop.scrap;
  const find = hordeFind(horde);
  if (find) payout[find.material] += find.amount;
  const reward = hordeBossReward(g, horde);
  if (reward && 'genes' in reward) payout.genes += reward.genes;
  // A theme beaten for the first time pays Genes (ID-238), once.
  if (horde.outcome === 'won' && horde.theme && !themeCleared(game, horde.theme)) {
    payout.genes += THEME.genes;
    g.themes = withCleared(game, horde.theme);
  }
  if (reward && 'perk' in reward) {
    // A perk node still queued is refunded: the boss gave the perk.
    const queued = (g.queue.ids as readonly string[]).indexOf(reward.perk);
    if (queued >= 0) g = dropEntry(g, queued, now);
    g.perkLevels[reward.perk] = 1;
  }
  // Capped where a save reads it, so a win never leaves a save that won't load.
  for (const m of MATERIALS) g.stock[m] = Math.min(MAX_COUNT, g.stock[m] + payout[m]);
  for (const gain of xpGains(horde)) {
    const d = g.roster.find((r) => r.id === gain.id);
    if (d) d.xp += gain.xp;
  }
  for (const i of horde.injured) {
    const d = g.roster.find((r) => r.id === i.defender.id);
    if (d) d.injuredUntil = injuredUntil(horde, i, now, recoveryMs(game.camp));
  }
  if (horde.outcome === 'won') {
    g.camp.offers.push(...hordeCampOffers(game, horde));
    g.camp.xp = campXpAfter(game, horde);
    g.hordeNumber += 1;
    // Capped where a save reads it, so a win never leaves a save that won't load.
    g.power.gas = Math.min(MAX_COUNT, g.power.gas + GAS_PER_WIN);
  }
  g.power.bank = Math.min(bankCap(g), Math.max(0, horde.energy));
  const gen = g.power.generator;
  if (gen && gen.at !== null) gen.at = Math.min(now, gen.at + Math.max(0, now - horde.startedAt));
  return loadBatteries(runGenerator(g, now));
}
