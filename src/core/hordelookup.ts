// Pure reads of the fight state (ID-331): due-time check, card / research / Mk / perk
// lookups, shop buffs.
import { gunCrit, type Held } from './armoury.ts';
import {
  type BuffId,
  CARD,
  CARD_MAX_LEVEL,
  type PerkId,
  SHOP,
  SKILLS,
  type SkillId,
  PERK_LEVEL,
} from './data.ts';
import { TECH_FX, type TechId } from './techdata.ts';
import { gunOf, isGun } from './loadout.ts';
import { critChance, magazineBonus, reloadTime } from './stats.ts';
import { timedHp, timedScale } from './timedhorde.ts';
import { enemyHp } from './waves.ts';
import type { HordeState, UpgradeId } from './hordetypes.ts';

// Accumulated float time can land a hair before a due time; count it as due.
export const EPS = 1e-9;
export const due = (time: number, at: number): boolean => time >= at - EPS;

/** Whether the bought buff `id` is still running (fight time stops during picks, so it does too). */
export function buffOn(state: Pick<HordeState, 'time' | 'buffs'>, id: BuffId): boolean {
  return !due(state.time, state.buffs[id]);
}

/** The `damage` or `fireRate` factor the running shop buffs give defenders and turrets. */
export function boost(
  state: Pick<HordeState, 'time' | 'buffs'>,
  stat: 'damage' | 'fireRate',
): number {
  let f = 1;
  if (buffOn(state, 'adrenaline')) f *= SHOP.adrenaline[stat];
  if (buffOn(state, 'overdrive')) f *= SHOP.overdrive[stat];
  return f;
}

/** Whether upgrade card `id` is held this horde. */
export const took = (state: Pick<HordeState, 'taken'>, id: UpgradeId): boolean =>
  state.taken.includes(id);

/**
 * Whether card `id` is the add-on its slot took this horde (ID-350). An add-on acts beside the held
 * card but is never in `taken`, so no Mk (`mkOf`) and no card level reach it.
 */
export const addedOn = (state: Pick<HordeState, 'addOn'>, id: UpgradeId): boolean =>
  state.addOn?.ammo === id || state.addOn?.throw === id;

/** Whether card `id` is held, or is its slot's add-on (ID-350). */
export const holds = (state: Pick<HordeState, 'taken' | 'addOn'>, id: UpgradeId): boolean =>
  took(state, id) || addedOn(state, id);

/** Whether Research Center node `id` is researched for this fight (ID-263); false with none. */
export const hasTech = (state: Pick<HordeState, 'tech'>, id: TechId): boolean =>
  state.tech?.includes(id) === true;

/** The wall HP share the researched wall nodes add (ID-263): the highest counts, not the sum. */
export const wallTechShare = (tech: readonly TechId[]): number =>
  Math.max(
    0,
    ...(Object.keys(TECH_FX.wallHp) as (keyof typeof TECH_FX.wallHp)[]).map((id) =>
      tech.includes(id) ? TECH_FX.wallHp[id] : 0,
    ),
  );

/** The seven cards the Research Center upgrades Mk II and Mk III (ID-284). */
export type MkCard =
  | 'incendiary-rounds'
  | 'shock-rounds'
  | 'toxin-rounds'
  | 'frag-grenades'
  | 'flashbang'
  | 'molotov'
  | 'toxin-canister'
  | 'piercing-rounds';

/**
 * Card `card`'s Mk this fight (ID-284): 0 (none), 1 (Mk II) or 2 (Mk III), the highest researched
 * counting, and only while the card is held, so a card from an offer and one from the starting
 * pick are the same card and nothing else gets its Mk.
 */
export const mkOf = (state: Pick<HordeState, 'tech' | 'taken'>, card: MkCard): 0 | 1 | 2 => {
  if (!took(state, card)) return 0;
  if (hasTech(state, `${card}-mk3`)) return 2;
  return hasTech(state, `${card}-mk2`) ? 1 : 0;
};

/** `n` raised by card `card`'s Mk factor from `factors` (Mk II, Mk III); `n` untouched with none. */
export const mkTimes = (
  s: Pick<HordeState, 'tech' | 'taken'>,
  card: MkCard,
  factors: readonly number[],
  n: number,
): number => {
  const mk = mkOf(s, card);
  return mk === 0 ? n : n * factors[mk - 1]!;
};

/** A Frag Grenade's burst reach in px, wider by `TECH_FX.mk.reach` at Mk III (ID-284). */
export const fragRadius = (s: Pick<HordeState, 'tech' | 'taken'>): number =>
  mkOf(s, 'frag-grenades') === 2 ? CARD.frag.radius * TECH_FX.mk.reach : CARD.frag.radius;

/** A Flashbang's landing reach in px, wider by `TECH_FX.mk.reach` at Mk III (ID-284). */
export const flashRadius = (s: Pick<HordeState, 'tech' | 'taken'>): number =>
  mkOf(s, 'flashbang') === 2 ? CARD.flashbang.radius * TECH_FX.mk.reach : CARD.flashbang.radius;

/** The seconds a Flashbang thrown now stuns for, at card level `seconds` plus its Mk's (ID-284). */
export const stunSeconds = (s: Pick<HordeState, 'tech' | 'taken'>, seconds: number): number => {
  const mk = mkOf(s, 'flashbang');
  return mk === 0 ? seconds : seconds + TECH_FX.mk.stun[mk - 1]!;
};

/** The seconds a Molotov fire thrown now burns for, at card level `seconds`, +1 s at Mk III (ID-284). */
export const fireSeconds = (s: Pick<HordeState, 'tech' | 'taken'>, seconds: number): number =>
  mkOf(s, 'molotov') === 2 ? seconds + TECH_FX.mk.fireSeconds : seconds;

/** The seconds a Toxin Canister cloud thrown now lasts, at card level `seconds`, +2 s at Mk III (ID-286). */
export const gasSeconds = (s: Pick<HordeState, 'tech' | 'taken'>, seconds: number): number =>
  mkOf(s, 'toxin-canister') === 2 ? seconds + TECH_FX.mk.gasSeconds : seconds;

/**
 * Card `id`'s level this horde (ID-097): 0 when not held. A card held with no level
 * recorded (a scene built by hand) counts at `CARD_MAX_LEVEL`.
 */
export const cardLevel = (
  state: Pick<HordeState, 'taken'> & { readonly cardLevels?: HordeState['cardLevels'] },
  id: UpgradeId,
): number => (took(state, id) ? (state.cardLevels?.[id] ?? CARD_MAX_LEVEL) : 0);

/** A per-level number of `levels` at card `id`'s level (held, so at least 1). */
export const atLevel = (
  state: Parameters<typeof cardLevel>[0],
  id: UpgradeId,
  levels: readonly number[],
): number => levels[Math.min(levels.length, cardLevel(state, id)) - 1]!;

/** Whether the commander has perk `id` equipped in this fight. */
export const perkOn = (state: Pick<HordeState, 'perks'>, id: PerkId): boolean =>
  state.perks.includes(id);

export type PerkView = Pick<HordeState, 'perks' | 'perkLevels'>;

/** How much of its level-1 bonus a perk at `level` gives: 1, 1.5, 2 (design §5, ID-035). */
export const levelScale = (level: number): number => 1 + PERK_LEVEL.step * (level - 1);

/** How much of its level-1 bonus perk `id` gives in this fight: 0 unequipped, else 1, 1.5, 2 by level. */
export const perkScale = (state: PerkView, id: PerkId): number =>
  perkOn(state, id) ? levelScale(state.perkLevels[id] ?? 1) : 0;

/** Perk `id`'s factor, from its level-1 factor `base` (design §5, ID-035): 1 + (base − 1) × scale. */
export const perkFactor = (state: PerkView, id: PerkId, base: number): number =>
  1 + (base - 1) * perkScale(state, id);

/** Scavenged Ammo's chance (ID-132) that a squad gun's shot uses no round, at its level. */
export const scavengeOf = (s: Parameters<typeof cardLevel>[0]): number =>
  Math.min(1, atLevel(s, 'scavenged-ammo', CARD.scavenge));

/**
 * Rounds a full magazine of gun `id` holds in this fight: Extended Mags (design §8) adds to
 * it, and so does a Soldier's profession with their guns (`d`, ID-149).
 */
export const magazineOf = (
  s: Parameters<typeof cardLevel>[0],
  id: Held,
  d?: Parameters<typeof magazineBonus>[0],
): number =>
  Math.round(
    gunOf(id).magazine *
      (took(s, 'extended-mags') ? atLevel(s, 'extended-mags', CARD.mags) : 1) *
      (d ? 1 + magazineBonus(d, id) : 1),
  );

/** Speed Loaders' factor at its level (ID-320): it cuts reload time and the throw gap alike. */
export const loadersFactor = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'speed-loaders') ? atLevel(s, 'speed-loaders', CARD.loaders) : 1;

/**
 * Seconds `d` takes to reload gun `id` in this fight: Speed Loaders (design §8) cut it,
 * Heavy Rounds (ID-136) add to it.
 */
export const reloadIn = (
  s: Parameters<typeof cardLevel>[0],
  d: Parameters<typeof reloadTime>[0],
  id: Held,
): number =>
  reloadTime(d, id) * loadersFactor(s) * (took(s, 'hollow-points') ? CARD.heavyRounds.reload : 1);

/** Seconds of Field Repairs' fire-rate cost still to run (ID-137), 0 when none is running. */
export const repairsLeft = (s: Pick<HordeState, 'time' | 'repairsUntil'>): number =>
  s.repairsUntil !== undefined && !due(s.time, s.repairsUntil) ? s.repairsUntil - s.time : 0;

/** When Adrenaline's boost is over, whichever trigger runs longest (ID-356). */
export const rushEnd = (r: NonNullable<HordeState['rush']>): number =>
  Math.max(r.until, r.wallUntil ?? -Infinity);

/**
 * Adrenaline's window in force now (ID-245, ID-356): the largest of the windows running, never
 * their sum: `heavyRate` for a heavy survivor hit, `rate` for a survivor hit, `wallRate` for a
 * wall hit, with the end of that window; null when none runs.
 */
export const rushWindow = (
  s: Pick<HordeState, 'time' | 'rush'>,
): { rate: number; end: number; heavy: boolean } | null => {
  const r = s.rush;
  if (r === undefined) return null;
  if (r.heavyUntil !== undefined && !due(s.time, r.heavyUntil))
    return { rate: CARD.rush.heavyRate, end: r.heavyUntil, heavy: true };
  if (!due(s.time, r.until)) return { rate: CARD.rush.rate, end: r.until, heavy: false };
  return r.wallUntil !== undefined && !due(s.time, r.wallUntil)
    ? { rate: CARD.rush.wallRate, end: r.wallUntil, heavy: false }
    : null;
};

/** The rate of `rushWindow`, 0 when none runs. */
export const rushRate = (s: Pick<HordeState, 'time' | 'rush'>): number => rushWindow(s)?.rate ?? 0;

/** Adrenaline's fire-rate factor now: `1 + rushRate`. */
export const rushFactor = (s: Pick<HordeState, 'time' | 'rush'>): number => 1 + rushRate(s);

/**
 * The squad's fire-rate factor from the epic cards' costs (ID-137): Concussion Rounds while
 * held, and Field Repairs for a few seconds after its use; Adrenaline's boost (ID-245)
 * while it runs. They multiply.
 */
export const cardFireRate = (
  s: Pick<HordeState, 'taken' | 'time' | 'repairsUntil' | 'rush'>,
): number =>
  (took(s, 'concussion-rounds') ? CARD.concussion.fireRate : 1) *
  (repairsLeft(s) > 0 ? CARD.repairCrew.fireRate : 1) *
  rushFactor(s);

/** Aim for the Head (ID-130): squad crit chance it adds in this fight, 0 when not held. */
export const cardCrit = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'aim-for-the-head') ? atLevel(s, 'aim-for-the-head', CARD.crit) : 0;

/**
 * Long Sight's far crit (ID-355): crit chance it adds to a gun shot at an enemy `dist` px away
 * when the gun reaches `range` px (this card's range counted in): `CARD.sight.farCrit` a pick,
 * capped, only past `CARD.sight.far` of the range; 0 when not held.
 */
export const farCrit = (s: Parameters<typeof cardLevel>[0], dist: number, range: number): number =>
  took(s, 'long-sight') && dist > CARD.sight.far * range
    ? Math.min(CARD.sight.farCrit * cardLevel(s, 'long-sight'), CARD.sight.farCritCap)
    : 0;

/** Speed Loaders (ID-355): damage added to the first shot after a reload at the level held, 0 when not held. */
export const loadersFirst = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'speed-loaders') ? atLevel(s, 'speed-loaders', CARD.loadersFirst) : 0;

/** Hollow Points (ID-130): squad crit damage it adds to the ×2 in this fight, 0 when not held. */
export const cardCritDamage = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'hollow-point-rounds') ? atLevel(s, 'hollow-point-rounds', CARD.critDamage) : 0;

/** Vests & Medkits (ID-354, the vests): armour it adds to each survivor on the line, 0 when not held. */
export const cardArmour = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'vests-medkits') ? atLevel(s, 'vests-medkits', CARD.vests.armour) : 0;

/** Vests & Medkits (ID-354, the medkit): share of max HP it heals at once at the level held, 0 when not held. */
export const cardMedkit = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'vests-medkits') ? atLevel(s, 'vests-medkits', CARD.vests.heal) : 0;

/**
 * Whether any survivor on the field can crit (ID-130): Aim for the Head or Long Sight (ID-355) held, or a weapon
 * with crit chance from the level, the Gunner's handling or the gun itself.
 */
export function squadCanCrit(
  s: Pick<HordeState, 'defenders'> & Parameters<typeof cardLevel>[0],
): boolean {
  if (cardCrit(s) > 0 || took(s, 'long-sight')) return true;
  return s.defenders.some((d) =>
    (['primary', 'secondary'] as const).some((slot) => {
      const id = d.loadout[slot];
      if (id === null) return false;
      const gun = isGun(id);
      return critChance(d, gun, id) + (gun ? gunCrit(id) : 0) > 0;
    }),
  );
}

/** How many times as hard each skill use works this fight (ID-100): 1 unless picked alone. */
export const skillPower = (s: Pick<HordeState, 'freeSkills'>): number => s.freeSkills?.power ?? 1;

/**
 * This wave's Shambler HP, on the fight's HP curve: what the skills and cards that keep up
 * with the hordes deal a share of (ID-114, ID-124).
 */
export const shamblerHp = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed'>,
): number =>
  s.timed
    ? timedHp('shambler', s.hordeNumber, timedScale(s))
    : enemyHp('shambler', s.hordeNumber, s.wave, s.hpScale);

/**
 * A skill's research tier on one of its two paths this fight (ID-291): 0 (none), 1 or 2, the highest
 * researched counting, not the sum. Readiness (`ready`) and Firepower (`fire`) are separate paths and
 * stack. Not gated on a card or a pick: a skill's nodes act on that skill alone.
 */
export const skillTier = (
  s: Pick<HordeState, 'tech'>,
  skill: SkillId,
  path: 'ready' | 'fire',
): 0 | 1 | 2 => {
  if (hasTech(s, `${skill}-${path}-2`)) return 2;
  return hasTech(s, `${skill}-${path}-1`) ? 1 : 0;
};

/** Skill `id`'s cooldown in fight seconds (ID-291): Readiness takes 10% / 20% off; the plain number at tier 0. */
export const skillCooldown = (s: Pick<HordeState, 'tech'>, id: SkillId): number => {
  const tier = skillTier(s, id, 'ready');
  return tier === 0 ? SKILLS[id].cooldown : SKILLS[id].cooldown * TECH_FX.skill.cooldown[tier - 1]!;
};

/** How many bombs an Airstrike drops (ID-291): Readiness adds 3 / 6 to `SKILLS.airstrike.count`. */
export const bombCount = (s: Pick<HordeState, 'tech'>): number => {
  const tier = skillTier(s, 'airstrike', 'ready');
  return tier === 0
    ? SKILLS.airstrike.count
    : SKILLS.airstrike.count + TECH_FX.skill.bombs[tier - 1]!;
};

/** An Airstrike bomb's blast radius in px (ID-291): Firepower widens it 10% / 20%; the plain number at tier 0. */
export const bombRadius = (s: Pick<HordeState, 'tech'>): number => {
  const tier = skillTier(s, 'airstrike', 'fire');
  return tier === 0
    ? SKILLS.airstrike.radius
    : SKILLS.airstrike.radius * TECH_FX.skill.blast[tier - 1]!;
};

/** Skill `id`'s Firepower damage factor (ID-291): 1.1 / 1.2; 1 with none. */
export const skillBoost = (s: Pick<HordeState, 'tech'>, id: SkillId): number => {
  const tier = skillTier(s, id, 'fire');
  return tier === 0 ? 1 : TECH_FX.skill.damage[tier - 1]!;
};

/** Seconds the Gunship Run's helicopter fires (ID-291): Readiness adds 2 / 4 to `SKILLS.gunship.stay`. */
export const gunshipStay = (s: Pick<HordeState, 'tech'>): number => {
  const tier = skillTier(s, 'gunship', 'ready');
  return tier === 0 ? SKILLS.gunship.stay : SKILLS.gunship.stay + TECH_FX.skill.stay[tier - 1]!;
};

/** The Gunship Run's fire circle in px (ID-291): Firepower widens it 20% / 40% (50 to 60 / 70). */
export const gunshipRadius = (s: Pick<HordeState, 'tech'>): number => {
  const tier = skillTier(s, 'gunship', 'fire');
  return tier === 0
    ? SKILLS.gunship.radius
    : SKILLS.gunship.radius * TECH_FX.skill.circle[tier - 1]!;
};
