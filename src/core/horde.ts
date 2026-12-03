import {
  postXY,
  spotOf,
  type Base,
  type PostKind,
  type SegmentKind,
  type Tier,
  type TrapKind,
  type TurretMount,
} from './base.ts';
import { levelUp, postUsable } from './cards.ts';
import { levelScale } from './perks.ts';
import {
  BANK_CAP,
  CAMP,
  CARD,
  CARD_MAX_LEVEL,
  TECH_FX,
  COLUMNS,
  CRIT_DAMAGE,
  TOP_CRIT,
  ENEMIES,
  ENGINEER_BUFF,
  ENEMY_RADIUS,
  PERK,
  PIERCE,
  FALL_WARNING,
  FIELD,
  GAP_SENSE,
  HEAVY_KINDS,
  MAX_CONDITION,
  POST_RANGE,
  SEGMENT_HEIGHT,
  SEGMENTS,
  SEPARATION_SPEED,
  SHIELD,
  SIDEARM_CLOSE,
  SQUAD_LINE,
  MID_SWAP,
  STEP,
  STRIKE_FLASH,
  MUZZLE_FLASH,
  MUTANTS,
  ARC_CAP,
  ARC_FLASH,
  IMPACT_FLASH,
  DAMAGE_POP,
  TRAP_RESEARCH,
  TRAP_STRIP,
  TRAPS,
  TURRET,
  TURRET_RANGE,
  WALK_SPEED,
  WALL,
  SHOP,
  SKILL_FLASH,
  IGNITE_FLASH,
  IGNITE_CAP,
  SKILLS,
  SWOLLEN,
  BRUTE,
  CRAWLER,
  HORROR,
  BOSS_SKILL,
  type GunClass,
  type HigherMode,
  type ModeCard,
  ELITE,
  SCREAMER,
  SPEWER,
  SWARM,
  TIMED_SKILLS,
  TRAIT,
  TRAIT_WORDS,
  type BossSkill,
  type BuffId,
  type EnemyKind,
  type ThemeId,
  type PerkId,
  type ResearchId,
  type SkillId,
  type TechId,
  type JobId,
  type Tracer,
  type Weapon,
} from './data.ts';
import { affixShare, baseOf, gunCrit, gunCritDamage, pierceOf, type Held } from './armoury.ts';
import { classFactor, classOf, fitOf } from './traits.ts';
import {
  gunOf,
  isGun,
  isSidearm,
  meleeOf,
  professionOf,
  toolOf,
  weaponOf,
  type Loadout,
} from './loadout.ts';
import type { Refusal } from './refusal.ts';
import { openReplace } from './replace.ts';
import { chance, int, rngFrom, type Rng, type RngState } from './rng.ts';
import {
  critChance,
  critDamageOf,
  damageFactor,
  damageTaken,
  dodgeChance,
  fieldBonus,
  fieldMaxHp,
  fireRateFactor,
  magazineBonus,
  maxHpOf,
  reloadTime,
  spreadOf,
} from './stats.ts';
import {
  enemyHp,
  hordeBosses,
  kindFor,
  swarmWave,
  themeKind,
  themeScale,
  waveCount,
  waveMix,
  waveSize,
  type BossSpec,
} from './waves.ts';
import { nextWaveDue, wavePace } from './pacing.ts';

export type UpgradeId =
  | 'sharpshooter'
  | 'rapid-fire'
  | 'long-sight'
  | 'patch-up'
  | 'reinforce'
  | 'piercing-rounds'
  | 'ricochet'
  | 'speed-loaders'
  | 'extended-mags'
  | 'incendiary-rounds'
  | 'concussion-rounds'
  | 'frag-grenades'
  | 'flashbang'
  | 'molotov'
  | 'shock-rounds'
  | 'toxin-rounds'
  | 'toxin-canister'
  | 'barbed-wire'
  | 'aim-for-the-head'
  | 'hollow-point-rounds'
  | 'kevlar-vests'
  | 'first-aid-kits'
  | 'sandbags'
  | 'scavenged-ammo'
  | 'oil-bomb'
  | 'recharge'
  | 'power-surge'
  | 'hollow-points'
  | 'field-repairs'
  | 'wall-machine-gun'
  | 'shock-net'
  | 'tar-moat'
  | ModeCard;

/** The owner of the Wall Machine Gun's rounds and flash (ID-264): a `turret:` owner, so no card effect applies. */
export const WALL_GUN = 'turret:wall-gun';

export interface DefenderSpec {
  id: string;
  name: string;
  loadout: Loadout;
  /** Lifetime XP from the roster, the level and its bonus come from it (design §6, ID-146); none means level 1. */
  xp?: number;
  /** A horde-only survivor (ID-066): no profession, its bonuses, title or badge. */
  plain?: true;
  /** Their profession from before the outbreak (ID-149); none means none. */
  job?: JobId;
  /** Patched up after being downed (ID-155): they come in at this share of max HP; none is full. */
  startHp?: number;
}

/** The spec a fight defender came from, XP and all. */
export function specOf(d: DefenderSpec): DefenderSpec {
  const { id, name, xp } = d;
  const loadout = { ...d.loadout };
  const spec: DefenderSpec = xp === undefined ? { id, name, loadout } : { id, name, loadout, xp };
  if (d.plain) spec.plain = true;
  if (d.job !== undefined) spec.job = d.job;
  // No `startHp` (ID-155): it sets HP only as `standing` brings them in, never again.
  return spec;
}
export interface HordeSetup {
  hordeNumber: number;
  /** The horde's theme (ID-238): its waves are built around one enemy kind at equal total HP. */
  theme?: ThemeId;
  /**
   * The bosses and mini-bosses (ID-218: a difficulty mode's own), instead of the ones
   * `hordeBosses` gives `hordeNumber`. Absent: those.
   */
  bosses?: BossSpec[];
  roster: DefenderSpec[];
  startDefenderId: string;
  base: Base;
  /** Index into `base.posts`; valid only for this `base` (building a post re-sorts them). */
  startPostId: number;
  /** The battery bank's charge at the start (design §7). */
  bank: number;
  /** When the fight started (ms since the epoch), so the generator skips it. */
  startedAt: number;
  /** Active skills researched at the Lab (design §4). */
  skills: readonly SkillId[];
  /** The commander's equipped perks (design §5). */
  perks: readonly PerkId[];
  /** Each perk's level (design §5, ID-035); an equipped perk missing here is level 1. */
  perkLevels?: Readonly<Partial<Record<PerkId, number>>>;
  /** Research done (ID-035): trap upgrades and research cards act in the fight. */
  research?: readonly ResearchId[];
  /** The battery bank's cap (design §7); `BANK_CAP` by default. */
  bankCap?: number;
  /** Kill-cash factor and starting cash from camp-level picks (design §11); 1 and 0 by default. */
  cashRate?: number;
  startCash?: number;
  /** The only upgrade cards this fight may offer (ID-066); every card when absent. */
  cards?: readonly UpgradeId[];
  /** Enemy HP's factor for this horde (ID-066); `HP_GROWTH` per horde when absent. */
  hpScale?: number;
  /** Multiplies the defender XP a win gives (ID-066); 1 when absent. */
  xpRate?: number;
  /**
   * The horde-only firing line's slots (ID-068), after `base.posts` as `'line'` posts in
   * this order: slot `i` is post `base.posts.length + i`, which `startPostId` may name.
   */
  line?: readonly { x: number; y: number }[];
  /** Where enemies spawn along `x` (ID-068); `FIELD.right` when absent. */
  spawnX?: number;
  /**
   * The horde-only build's harder hordes (ID-099): swarm waves, several bosses with two
   * skills each, mini-bosses and a growing brood. The full game's rules when absent.
   */
  harder?: boolean;
  /**
   * The horde-only build's skills (ID-100): no cash, so they run on cooldown only, and
   * each use works `power` times as hard (`SQUAD_SKILLS.solo` for one picked alone). The
   * full game's paid skills, at 1×, when absent.
   */
  freeSkills?: { power: number };
  /** The Research Center nodes researched (ID-263, horde-only); none when absent. */
  tech?: readonly TechId[];
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
  /** The wave it came with (ID-128: horde-only waves overlap); none for a test's own. */
  wave?: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  nextAttackAt: number;
  /** Past every layer: it hunts defenders and walls no longer stop it (sticky). */
  inCamp: boolean;
  /** Fight time a flashbang stuns it until (no moving, no attacking); 0 = never. */
  stunnedUntil: number;
  /** Velocity over the last step in px/s, which shooters lead (design §6 Ballistics). */
  vx: number;
  vy: number;
  /** A Crawler on a wall: fight time it drops behind it; 0 = not climbing. */
  climbUntil: number;
  /** A Crawler that has climbed a wall: it climbs only once (design §9). */
  climbed: boolean;
  /** A boss's or mini-boss's skill clocks (design §9, ID-024, ID-099); no one else has one. */
  horror?: HorrorClock;
  /** A mini-boss (ID-099): drawn `ELITE.size` times as big, its body too. */
  elite?: true;
  /** A boss's Roar (ID-099): fight time it moves faster until; absent = never roared at. */
  roarUntil?: number;
  /** Incendiary Rounds (design §8): fight time it burns until; absent or 0 = not burning. */
  burnUntil?: number;
  /** Incendiary Rounds: what its burn deals a second, set by the hit that lit it (ID-097). */
  burnDps?: number;
  /**
   * Toxin Rounds (ID-285): fight time its poison runs until, what it deals a second and what it
   * bursts for if it dies poisoned, all set by the hit that poisoned it; absent = never poisoned.
   * A poison a burst spread has no `toxBurst`, so a burst never chains.
   */
  toxUntil?: number;
  toxDps?: number;
  toxBurst?: number;
  /**
   * Piercing Rounds Mk III's bleed (ID-296): the fight times its stacks end, oldest first (one
   * stack per squad bullet hit, at most `CARD.pierceBleed.stacks`, each with its own timer);
   * absent = not bleeding.
   */
  bleeds?: number[];
  /** A flashbang (ID-107): fight time its daze ends, for the view's stars; absent = never. */
  dazedUntil?: number;
  /** Shock Net (ID-264): fight time its latest net stun ends; absent = never netted. */
  nettedUntil?: number;
  /** Shock Rounds (ID-097): fight time its latest paralysis ends; absent = never shocked. */
  shockUntil?: number;
  /**
   * Concussion Rounds (ID-097): fight time of its last hit that could push it (it may have
   * been at its push cap); a daze runs from it (ID-137); absent = never.
   */
  pushedAt?: number;
  /** Concussion Rounds (ID-124): px it has been knocked back in all; absent = 0. */
  pushed?: number;
  /**
   * A gun's knockback (ID-135): px it has been knocked back in all, and the shot that last
   * pushed it (`owner@shot`, so a shotgun's pellets push once a shot); absent = never.
   */
  knocked?: number;
  knockedBy?: string;
  /**
   * All the HP fire has taken from it so far (Incendiary Rounds and molotov fires), and Barbed
   * Wire's bleed (ID-236); absent = 0. Cosmetic: the view (ID-089) flashes a hit only for HP
   * lost beyond it, so a burning or bleeding enemy doesn't strobe white every step.
   */
  burnt?: number;
  /**
   * A Hell boss's Shield covers it (ID-222): set and cleared each step, only in a horde whose
   * bosses have the skill; absent otherwise.
   */
  shielded?: true;
  /** Suppressing Fire (ID-235): fight time it is under fire until; absent = never hit with it. */
  fireUntil?: number;
  /**
   * Cauterise (ID-245): fight time it is scorched until (+`CARD.cauterise.taken` damage from
   * every source, and a Regen boss can't heal); absent = never scorched.
   */
  scorchUntil?: number;
}
/** Fight times are when, so they stop during picks; a stun pushes them back. */
export interface HorrorClock {
  /** Which of the horde's `bosses` it is. */
  boss: number;
  /** Its skills, in the boss bar's order. */
  skills: BossSkill[];
  /** When each of its timed skills (`TIMED_SKILLS`) goes off next; it winds up before. */
  next: Partial<Record<BossSkill, number>>;
  /** When each timed skill last went off (the boss bar keeps naming it a while). */
  fired: Partial<Record<BossSkill, number>>;
  /** A charge runs until then; 0 = not charging. */
  chargeUntil: number;
  /** Its first wall hit in this charge is done. */
  charged: boolean;
  /** When it last lost HP, and its HP after the last step, to tell a hit. */
  hitAt: number;
  seenHp: number;
  /** Broods it has spawned: a horde-only brood grows with each (ID-099). */
  broods: number;
  /** Armour plates: broken once `BOSS_SKILL.plates.share` of its HP is gone, for good. */
  platesOff: boolean;
  /**
   * The Hell skills and the cards that answer them (ID-222); each absent until it happens, so
   * Normal's fights never carry them. Enrage: it went off, for good. Shield: it went off.
   */
  enraged?: true;
  shieldOn?: true;
  /**
   * Suppressing Fire (ID-235): seconds each skill's current wind-up has been stretched by while
   * under fire; gone when the skill goes off.
   */
  longer?: Partial<Record<BossSkill, number>>;
}
/**
 * A boss's Poison glob (ID-222), thrown at `at` from `(fromX, fromY)` to a survivor's slot at
 * `(x, y)`, landing at `lands` as a `Pool`; drawn until it lands.
 */
export interface Glob {
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  at: number;
  lands: number;
}
/** A Poison pool on the ground (ID-222): centred on `(x, y)`, from `at` until `until`. */
export interface Pool {
  x: number;
  y: number;
  at: number;
  until: number;
}
/**
 * A boss's thrown slab (ID-099), from `(fromX, fromY)` at `at` to `(x, y)`, landing at
 * `lands`: on Barbed Wire's row `row` (`column` null) or on that row of layer `column`'s
 * wall (the nearest standing segment when it lands). Drawn until `BOSS_SKILL.slab.flight`
 * after it lands; it hits once.
 */
export interface Slab {
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  at: number;
  lands: number;
  row: number;
  column: number | null;
  landed: boolean;
}
/** An unbuilt slot is `{ kind: null, tier: null, hp: 0, maxHp: 0 }`: an open gap. */
export interface Segment {
  index: number;
  kind: SegmentKind | null;
  tier: Tier | null;
  hp: number;
  maxHp: number;
  /** When its latest hit flash began (ID-072): a blow that took HP, at most one per `HIT_MARK_GAP` s; absent = none this fight. */
  hitAt?: number;
  /** When a repair card last healed it (ID-075); absent = none this fight. A segment already whole gets none. */
  repairAt?: number;
  /** Max HP a Construction worker on the field adds to it now (ID-149); absent = none. */
  built?: number;
}
/** One wall layer: `SEGMENTS` segments, top to bottom. */
export interface Layer {
  column: number;
  x: number;
  segments: Segment[];
}
/**
 * A fight post's kind: a base post's, or a slot on the horde-only firing line (ID-068),
 * on the ground behind the wall. A line slot exists only in a fight, never in a base.
 */
export type FightPostKind = PostKind | 'line';
export interface Post {
  id: number;
  kind: FightPostKind;
  column: number;
  row: number;
  /** A wall-walk's spot on its segment; absent = 0. */
  spot?: number;
  x: number;
  y: number;
  /** Occupied by, or reserved for a defender walking to it. */
  defenderId: string | null;
}
/** A turret in the fight; ids = `base.turrets` index. */
export interface Turret {
  id: number;
  mount: TurretMount;
  column: number;
  row: number;
  /** A wall mount's spot on its segment; absent = 0. */
  spot?: number;
  x: number;
  y: number;
  condition: number;
  nextShotAt: number;
}
/** A trap in the fight; ids = `base.traps` index. Its cell spans `TRAP_STRIP` along `x` and row `row`. */
export interface Trap {
  id: number;
  kind: TrapKind;
  row: number;
  durability: number;
  /** Ids of the enemies that triggered it: each one only once (design §7). */
  hit: number[];
}
/**
 * One row of Barbed Wire's band (ID-090): `durability`, its HP left (ID-236). `max`: its full
 * HP this wave at the card's level (ID-123). `broken`: it hit 0 HP and has not healed back to
 * `CARD.wire.back` of `max` yet (ID-236); a broken row slows and cuts no one. `hit`: the
 * enemies that wore it, each only once.
 */
export interface WireRow {
  durability: number;
  max: number;
  broken: boolean;
  hit: number[];
}
/** How a turret looks and whether it fires: lit, dark (no charge), jammed (0 condition), or offline (its wall broke). */
export type TurretState = 'lit' | 'dark' | 'jammed' | 'offline';
export type Slot = 'primary' | 'secondary';
/** A defender in the fight always holds a post: it stands on it, or walks to it. */
export interface Defender extends DefenderSpec {
  nextShotAt: number;
  /** Rounds left in each gun's magazine (0 for a blade, a tool or none). */
  ammo: Record<Slot, number>;
  /**
   * When an empty gun's reload ends; for a gun loaded shell by shell (ID-135), when its next
   * shell is in.
   */
  reloadedAt: Record<Slot, number>;
  /** Shots fired in the current burst of a burst-fire gun (ID-135); absent = 0. */
  burst?: number;
  /**
   * Hand-loads (ID-284), per gun slot: absent = the next round is a hand-load. Set to 0 when it
   * is fired; a clip gun's refill clears it; a shell-loaded gun's counts the shells loaded since
   * and clears at a full magazine's worth. Written only with Hand-loads researched.
   */
  hand?: Partial<Record<Slot, number>>;
  /** Throws they carry for the throwable slot (ID-178); absent = a full `CARD.throws.carry`. */
  throws?: number;
  /** Fight time their next throw comes back (ID-178); absent while they carry a full load. */
  throwBackAt?: number;
  x: number;
  y: number;
  postId: number;
  walking: boolean;
  /** Running in to take over a slot in a mid-fight swap (ID-148): `MID_SWAP.run`× the walk. */
  running?: true;
  hp: number;
  maxHp: number;
  /** The kind of enemy that hit them last; null before any hit. */
  hitBy: EnemyKind | null;
  /** Max HP a Chef on the field adds to theirs now (ID-149); absent = none. */
  fed?: number;
}
/** A defender injured in this fight, and the post they held (stood on or walked to). */
export interface Injury {
  defender: DefenderSpec;
  postId: number;
  /** Fight time of the injury, in s: rest is timed from here (design §11). */
  at: number;
  /** A replacement was offered (taken or skipped); each injury gets one offer. */
  offered: boolean;
  /** The kind of enemy that landed the last hit; null if none did. */
  by: EnemyKind | null;
}
/** The first crossing of a layer by an enemy from outside, for the defeat screen (design §2). */
export interface Breach {
  column: number;
  row: number;
  /** The wave under way at the crossing. */
  wave: number;
  /**
   * What the enemy went through: a broken wall or gate, a slot never built, or over a
   * standing segment (a Crawler, `climbed`).
   */
  through: SegmentKind | 'gap' | 'climbed';
}
/**
 * A mid-fight swap (ID-148): bench survivor `inId` took over survivor `outId`'s slot when
 * `outId` was down to `hp` of `maxHp`, at fight time `at`.
 */
export interface Swap {
  inId: string;
  inName: string;
  outId: string;
  outName: string;
  hp: number;
  maxHp: number;
  at: number;
}
/** The open replacement offer: post `postId` is the injured one's, or null for the player's pick. */
export interface ReplaceOffer {
  injuredId: string;
  postId: number | null;
}
export type MoveResult = { ok: true; state: HordeState } | Refusal;
/** A blade or tool strike by defender `owner` landing on `(x, y)`, drawn for `STRIKE_FLASH` s. */
export interface Strike {
  x: number;
  y: number;
  at: number;
  owner: string;
}
/**
 * A gun's bullet in flight (design §6 Ballistics): it moves `speed` px/s along the unit
 * heading `(dx, dy)` and hits the first living enemy whose body it crosses.
 */
export interface Bullet {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
  /** Dealt on a hit; the crit was rolled at the trigger. */
  damage: number;
  /** The shooter: a defender's id, or `turret:<id>`. */
  owner: string;
  /** The muzzle, and how far from it the shot was aimed (the renderer drops it to body height over that). */
  fromX: number;
  fromY: number;
  aim: number;
  /** Px it can still fly; at 0 it falls with no damage. */
  left: number;
  /** Enemies it can still go through; after each it flies at most `PIERCE.reach` on. */
  pierce: number;
  /** Ids of the enemies it hit: never the same one twice. */
  hit: number[];
  /** How it looks in flight: its gun's. */
  tracer: Tracer;
  /** A Ricochet's bounce (design §8): it never bounces again. */
  ricochet?: true;
  /** Its damage is a crit's (ID-082: its damage number stands out). */
  crit?: true;
  /** A crit at `TOP_CRIT` or more (ID-262): its damage number is orange. */
  top?: true;
  /** A Sniper rifle's round: it ignores armour, a boss's plates too (ID-099, ID-101). */
  ap?: true;
  /** Its gun's class (ID-237): set by a squad gun's shot in a higher mode only, never a turret's. */
  cls?: GunClass;
  /**
   * Gun traits and role affixes (ID-101), as shares: extra damage near the wall (an SMG's),
   */
  close?: number;
  /** a Sniper rifle's (or a Hand Cannon's affix) extra damage to bosses and heavies, */
  heavy?: number;
  /**
   * and a knockback, px (ID-135): a Hand Cannon's at any range, a shotgun's `near` the wall
   * only; `shot` is the fight time the shot was fired, so its pellets push once.
   */
  knock?: number;
  near?: true;
  shot?: number;
}
/**
 * A gun going off: `owner` (as on its bullet) fired in the step ending at `at`, when it
 * is first drawn; drawn for `MUZZLE_FLASH` s.
 */
export interface Shot {
  owner: string;
  at: number;
}
/**
 * Where a bullet ended in the step ending at `at`, drawn for `IMPACT_FLASH` s: on an
 * enemy it hit (`hit`), or where it fell past its range with no damage.
 */
export interface Impact {
  x: number;
  y: number;
  hit: boolean;
  at: number;
}
/** A chain-lightning arc (ID-294) from `(fromX, fromY)` to `(x, y)`, from `at` for `ARC_FLASH` s. */
export interface Arc {
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  at: number;
}
/** A Spewer's glob flying from `(fromX, fromY)` to `(x, y)`, from `at` for `SPEWER.splash` s. */
export interface Spit {
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  at: number;
}
/** Swollen `id` blowing up at `(x, y)` in the step ending at `at` (not a kill), drawn for `SWOLLEN.burst` s. */
export interface Burst {
  id: number;
  x: number;
  y: number;
  at: number;
}
/**
 * A damage number (ID-082) at `(x, y)` from `at`: what an enemy (`on` its kind) or a wall
 * segment (`on` 'wall') took, hits merged per `DAMAGE_POP`; `key` names the target.
 */
export interface Pop {
  x: number;
  y: number;
  amount: number;
  crit: boolean;
  on: EnemyKind | 'wall';
  key: string;
  at: number;
  /** A gun class's weakness or resistance on the target (ID-237); absent otherwise. */
  fit?: 'weak' | 'resist';
  /** One of the first `TRAIT_WORDS` numbers of its fit in the fight: drawn with a word (ID-237). */
  word?: true;
  /** A crit at `TOP_CRIT` or more (ID-262): drawn orange, not the crit yellow. */
  top?: true;
}
/**
 * Something a survivor did (ID-085), for their chatter: `by` killed an enemy with a bullet
 * or a strike, landed a crit round, or threw a Frag Grenade, in the step starting at `at`.
 */
export interface Feat {
  kind: 'kill' | 'crit' | 'throw';
  by: string;
  at: number;
}
/** How long a feat stays listed, fight s: longer than the most one frame runs at 3×. */
export const FEAT_KEEP = 1;
/**
 * Scavenged Ammo's cue (ID-132): a saved round shows over its survivor for `keep` s, at most
 * one every `gap` s each, so steady fire doesn't turn it into noise.
 */
export const SAVE_CUE = { keep: 0.8, gap: 1.5 } as const;
/** A Molotov's fire on the ground (ID-139), lit at `at`, burning enemies inside until `until` (fight time). */
export interface Fire {
  x: number;
  y: number;
  at: number;
  until: number;
  /** Molotov Mk II / Mk III (ID-284): the factor on its damage, fixed at the throw; absent = 1. */
  factor?: number;
}
/**
 * A Toxin Canister's cloud on the ground (ID-286), landed at `at`, centred on `(x, y)`: it ticks
 * every enemy inside until `until` (fight time) unless fire sets it off first (`litAt`), when it
 * bursts and is used up. `share` (of this wave's Shambler HP a second) and `burst` (the same, once)
 * are fixed at the throw, level and Mk both, so a card swap leaves the cloud as thrown.
 */
export interface Cloud {
  x: number;
  y: number;
  at: number;
  until: number;
  share: number;
  burst: number;
  litAt?: number;
}
/** An airstrike bomb still in the air, landing at `(x, y)` at `at` (ID-041). */
export interface Incoming {
  skill: SkillId;
  x: number;
  y: number;
  at: number;
}
/** What a survivor throws (ID-139): the throwable card held when it was thrown. */
export type Throwable = 'frag' | 'flashbang' | 'molotov' | 'canister';
/**
 * A Frag Grenade (design §8), or a thrown Flashbang or Molotov (`item`, ID-139): thrown by
 * defender `by` from `(fromX, fromY)` at `at`, landing at `(x, y)` at `lands`, when it bursts
 * (`burst`); a Frag Grenade's blast is drawn until `lands + CARD.frag.flash`. A Flashbang's
 * stun or a Molotov's fire lasts `seconds`, its card's level when thrown, so one in the air
 * when the card is swapped lands as it was.
 */
export interface Grenade {
  /** Absent: a Frag Grenade (and every tar bomb). */
  item?: Exclude<Throwable, 'frag'>;
  seconds?: number;
  /**
   * Mk II / Mk III (ID-284), fixed at the throw like `seconds`, so a swap of the card leaves it as
   * thrown: the burst or landing reach in px, and the factor on a burst's or a fire's damage.
   * Absent without a Mk (or a reach the card's own).
   */
  reach?: number;
  dmg?: number;
  /** Toxin Canister (ID-286): the explosion's share of a Shambler's HP, level and Mk, fixed at the throw. */
  burstDmg?: number;
  by: string;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  at: number;
  lands: number;
  burst: boolean;
}
/**
 * Oil Bomb's tar on the ground (ID-132): landed at `at`, centred on `(x, y)`, slowing the
 * enemies inside until `until`; once an Incendiary Rounds hit or a Molotov's fire (ID-181)
 * lights it (`litAt`), it burns them and `until` is when it has burnt out.
 */
export interface Slick {
  x: number;
  y: number;
  at: number;
  until: number;
  litAt?: number;
  /** Wide Slick (ID-263): this slick's radius; absent = `CARD.oil.radius`. */
  radius?: number;
}
/**
 * Tar Moat (ID-264): full (no field), fusing from `touchedAt` (the first enemy stepped in),
 * lit from `litAt` (burning until `litAt` + `CARD.oil.burnFor`), then gone until `refillAt`.
 */
export interface Moat {
  touchedAt?: number;
  litAt?: number;
  refillAt?: number;
}
/** A bomb or flashbang going off at `(x, y)`, drawn for `SKILL_FLASH` seconds (an 'ignite' burst for `IGNITE_FLASH`). */
export interface Blast {
  skill: 'airstrike' | 'flashbang' | 'toxin' | 'canister' | 'ignite';
  x: number;
  y: number;
  at: number;
  /** A Flashbang's reach in px when its Mk widened it (ID-284), a Toxin or ignite burst's (ID-285, ID-295); absent = `CARD.flashbang.radius`. */
  radius?: number;
}
/** Multipliers from upgrade cards; all start at 1. */
export interface Mods {
  damage: number;
  fireRate: number;
  range: number;
  /** Spread cone factor (ID-320, Long Sight); absent until one is picked, so a game without it is unchanged. */
  spread?: number;
}
export type Card = { kind: 'upgrade'; id: UpgradeId } | { kind: 'recruit'; defender: DefenderSpec };
export type Outcome = 'fighting' | 'won' | 'lost';
export interface HordeState {
  time: number;
  acc: number;
  rng: RngState;
  /** The seed the fight started from (uint32): what a horde-only drop rolls from (ID-067). */
  seed: number;
  /** The horde's strength: for a difficulty mode (`mode`) its mode horde plus the mode's offset (ID-218). */
  hordeNumber: number;
  /** The difficulty mode the horde is fought in (ID-218); absent on Normal. */
  mode?: HigherMode;
  /** The horde's theme (ID-238); written only when it has one, so a plain horde's state is as ever. */
  theme?: ThemeId;
  /** The fraction of an XP a themed horde's kills owe (ID-238, `killXp`); absent until one is. */
  xpCarry?: number;
  /** Test only (balance fixtures, ID-237): a squad's bullets carry no gun class, so no trait applies. */
  noTraits?: true;
  /** How many damage numbers of each fit have carried a word so far (ID-237); never saved. */
  fitWords?: { weak?: number; resist?: number };
  wave: number;
  waveCount: number;
  toSpawn: number;
  nextSpawnAt: number;
  breakUntil: number;
  enemies: Enemy[];
  nextEnemyId: number;
  layers: Layer[];
  posts: Post[];
  turrets: Turret[];
  traps: Trap[];
  /** Barbed Wire's band, row by row (one per segment, top to bottom), worn down as enemies cross it (ID-090). */
  wire: WireRow[];
  /** Battery bank charge left (design §7). */
  energy: number;
  /** The bank's cap, which the Recharge card fills up to (ID-035). */
  bankCap: number;
  /** When the fight started (ms since the epoch). */
  startedAt: number;
  defenders: Defender[];
  bench: DefenderSpec[];
  /** In injury order; never on the bench, so never back in this fight. */
  injured: Injury[];
  /** At most one per layer, in crossing order. */
  breaches: Breach[];
  /** Ids of everyone who took part (starter, recruits, replacements), in join order. */
  tookPart: string[];
  /**
   * The horde-only bench (ID-148): fit survivors waiting to take over from one about to
   * fall, in pick order. Absent in the full game, which has no mid-fight swaps.
   */
  subs?: DefenderSpec[];
  /** Mid-fight swaps left this fight (ID-148); absent with `subs`. */
  swapsLeft?: number;
  /** The mid-fight swaps made (ID-148), in order; absent with `subs`. */
  swaps?: Swap[];
  /**
   * Survivors pulled back in a swap (ID-148), limping off behind the line until
   * `MID_SWAP.away` px back; only drawn: they don't fire and can't be hit.
   */
  leaving?: Defender[];
  /** Seconds the camp has been falling (an enemy inside, no defender left); 0 when not. */
  fallingFor: number;
  replace: ReplaceOffer | null;
  xp: number;
  level: number;
  offer: Card[] | null;
  mods: Mods;
  /** Upgrade cards held this horde, in pick order, each once (design §8). */
  taken: UpgradeId[];
  /**
   * Each held card's level (ID-097): 1 to its max for a levelled card, 1 for a unique one,
   * and how often it was picked for a repeatable one. Gone with the card when the other
   * ammo card replaces it.
   */
  cardLevels: Partial<Record<UpgradeId, number>>;
  /** When the latest barrier card was picked (ID-075), so the wall can pulse; absent = none this horde. */
  barrierAt?: number;
  /** The only upgrade cards offered (ID-066); every card when absent. */
  cardPool?: UpgradeId[];
  /** Enemy HP's factor for this horde (ID-066); `HP_GROWTH` per horde when absent. */
  hpScale?: number;
  /** Multiplies the defender XP a win gives (ID-066); 1 when absent. */
  xpRate?: number;
  /** Where enemies spawn along `x` (ID-068); `FIELD.right` when absent. */
  spawnX?: number;
  /** Power Surge: turrets draw no charge while `wave` is this one; 0 = none. */
  freeWave: number;
  /** Horde cash from kills (design §4); spent in the shop, never kept after the horde. */
  cash: number;
  /** Kill-cash factor from camp-level picks (design §11). */
  cashRate: number;
  /** Mutants killed this horde; a win pays Mutated Genes for them (design §11). */
  mutantKills: number;
  /** Fight time each bought buff runs until; 0 = never bought. */
  buffs: Record<BuffId, number>;
  /** Active skills researched at the Lab; only these can be used. */
  skills: SkillId[];
  /** Fight time each skill is ready again at; 0 = never used. */
  cooldowns: Record<SkillId, number>;
  /** The commander's perks, fixed for the fight (design §5). */
  perks: PerkId[];
  /** Each equipped perk's level, fixed for the fight (ID-035). */
  perkLevels: Partial<Record<PerkId, number>>;
  /** Research done when the fight started (ID-035). */
  research: ResearchId[];
  /** The Research Center nodes researched when the fight started (ID-263); absent with none. */
  tech?: TechId[];
  /** Card rerolls used this horde (ID-210). */
  rerolls: number;
  /** Card picks skipped this horde (ID-210): each gives a reroll. */
  skips: number;
  /** Bans used this horde (ID-210). */
  bans: number;
  /** Cards banned this horde (ID-210): never offered again, until the horde ends. */
  banned: UpgradeId[];
  fires: Fire[];
  /** Toxin Canister's clouds on the ground (ID-286); absent until one lands, cleared when the horde ends. */
  clouds?: Cloud[];
  blasts: Blast[];
  incoming: Incoming[];
  /** Player-picked target; null = each defender shoots the enemy closest to it. */
  focusId: number | null;
  strikes: Strike[];
  /** In flight; cleared when the horde ends and never saved. */
  bullets: Bullet[];
  /** Recent muzzle flashes and bullet ends, for the renderer; cleared when the horde ends. */
  shots: Shot[];
  impacts: Impact[];
  /** Chain-lightning arcs (ID-294); absent until the first jump, cleared when the horde ends. */
  arcs?: Arc[];
  /** Damage numbers (ID-082); cleared when the horde ends and never saved. */
  pops: Pop[];
  /** Survivors' kills, crits and throws (ID-085); cleared when the horde ends and never saved. */
  feats: Feat[];
  /** Scavenged Ammo's saved rounds (ID-132), for the view's cue; cleared when the horde ends and never saved. */
  saves: { by: string; at: number }[];
  spits: Spit[];
  bursts: Burst[];
  /** Frag Grenades in the air or bursting (design §8); cleared when the horde ends. */
  grenades: Grenade[];
  /**
   * When the throwable slot's next throw may come (ID-139; Frag Grenades' alone before);
   * absent until the first throwable card is picked, kept across a swap.
   */
  nextThrowAt?: number;
  /** Oil Bomb's tar bombs in the air (ID-132; `burst` once landed); cleared when the horde ends. */
  tarBombs: Grenade[];
  /** Oil Bomb's slicks on the ground (ID-132); cleared when the horde ends. */
  slicks: Slick[];
  /** When the next tar bomb may be thrown; absent until Oil Bomb is picked. */
  nextTarAt?: number;
  /** Wall Machine Gun (ID-264): the gun's damage a second, fixed at the fight's start; absent unless researched. */
  gunDps?: number;
  /** When the Wall Machine Gun's next burst may fire; absent until the card is picked. */
  nextGunAt?: number;
  /** When Shock Net's next pulse may come; absent until the card is picked. */
  nextNetAt?: number;
  /** Tar Moat's state (ID-264); absent until the card is picked. */
  moat?: Moat;
  /**
   * Field Repairs' cost (ID-137): the squad fires slower until this fight time; absent before.
   * Set when the skill is used (ID-231), so it also marks the use: set = spent.
   */
  repairsUntil?: number;
  /**
   * Momentum (ID-245): kills counted toward the next reload (`CARD.momentum.kills`); absent
   * until the first counted kill.
   */
  streak?: number;
  /** Momentum: fight time every gun was last reloaded by the streak (the view's flash). */
  reloadedAllAt?: number;
  /**
   * Adrenaline (ID-245): the squad's fire-rate boost. `at`, `by` (the survivor hit) and
   * `heavy` are written when a boost starts (none running) and kept after it ends, so a long
   * frame still sees the new `at`; a refresh only moves `until` (and `heavyUntil` on a
   * heavy hit). Absent until the card is taken and a survivor is hurt.
   */
  rush?: { at: number; by: string; heavy?: true; until: number; heavyUntil?: number };
  /**
   * This horde's bosses and mini-boss (design §9, ID-099), fixed by its number; `id` is the
   * enemy's once it has come (with the first spawn of its wave), null before.
   */
  bosses: (BossSpec & { id: number | null })[];
  /** The harder hordes' rules (ID-099, `HordeSetup.harder`). */
  harder?: true;
  /** Skills on cooldown only, at `power`× (ID-100, `HordeSetup.freeSkills`). */
  freeSkills?: { power: number };
  /** The wave under way is a swarm wave (ID-099). */
  swarm: boolean;
  /** Boss slabs in flight or just landed (ID-099); cleared when the horde ends. */
  slabs: Slab[];
  /** Poison globs in flight and pools on the ground (ID-222); absent until a boss throws one. */
  globs?: Glob[];
  pools?: Pool[];
  outcome: Outcome;
}

// Accumulated float time can land a hair before a due time; count it as due.
const EPS = 1e-9;
const due = (time: number, at: number): boolean => time >= at - EPS;
/**
 * When the shot after one that fell due `at` and went off at `now` is due: `interval` after
 * `at` if it went off in the tick it fell due, so a fire rate is not rounded up to whole
 * ticks (ID-125); else (it waited on a target or a reload) `interval` after `now`. At most
 * one shot a tick, so a rate faster than the tick can't build up a backlog.
 */
const nextShot = (now: number, at: number, interval: number): number =>
  (now - at < STEP ? at : now) + interval;
/** Waiting on the player: a card pick or a replacement. */
const paused = (s: HordeState): boolean =>
  s.offer !== null || s.replace !== null || s.outcome !== 'fighting';

export function newHorde(seed: number, setup: HordeSetup): HordeState {
  const {
    hordeNumber,
    theme,
    roster,
    startDefenderId,
    base,
    startPostId,
    bank,
    startedAt,
    skills,
    perks,
    perkLevels = {},
    research = [],
    bankCap = BANK_CAP,
    cashRate = 1,
    startCash = 0,
    cards,
    hpScale,
    xpRate,
    line = [],
    spawnX,
    harder = false,
    freeSkills,
    tech = [],
    bosses = hordeBosses(hordeNumber, harder),
  } = setup;
  if (freeSkills && !(Number.isInteger(freeSkills.power) && freeSkills.power >= 1)) {
    throw new RangeError(`newHorde: bad skill power ${freeSkills.power}`);
  }
  const levels: Partial<Record<PerkId, number>> = {};
  for (const id of perks) levels[id] = perkLevels[id] ?? 1;
  const start = roster.find((d) => d.id === startDefenderId);
  if (!start) throw new RangeError(`newHorde: unknown start defender ${startDefenderId}`);
  const { layers, posts, turrets, traps } = layoutOf(base);
  for (const at of line) {
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y) || at.y < 0 || at.y >= FIELD.height) {
      throw new RangeError(`newHorde: bad line slot (${at.x}, ${at.y})`);
    }
    const row = Math.floor(at.y / SEGMENT_HEIGHT);
    posts.push({
      id: posts.length,
      kind: 'line',
      column: 0,
      row,
      x: at.x,
      y: at.y,
      defenderId: null,
    });
  }
  if (spawnX !== undefined && !(Number.isFinite(spawnX) && spawnX > 0 && spawnX <= FIELD.right)) {
    throw new RangeError(`newHorde: bad spawn x ${spawnX}`);
  }
  const fortifyFactor = perkFactor(
    { perks: [...perks], perkLevels: levels },
    'fortify',
    PERK.fortify,
  );
  if (fortifyFactor !== 1) {
    for (const seg of layers.flatMap((l) => l.segments)) {
      seg.hp *= fortifyFactor;
      seg.maxHp *= fortifyFactor;
    }
  }
  // Reinforced Wall / Steel Plating (ID-263): the wall comes in tougher, full, as Fortify does.
  const techWall = 1 + wallTechShare(tech);
  if (techWall !== 1) {
    for (const seg of layers.flatMap((l) => l.segments)) {
      seg.hp *= techWall;
      seg.maxHp *= techWall;
    }
  }
  const startPost = posts[startPostId];
  if (!Number.isInteger(startPostId) || !startPost || !postUsable(layers, startPost)) {
    throw new RangeError(`newHorde: start post ${startPostId} is not usable`);
  }
  startPost.defenderId = start.id;
  const toSpawn = waveEnemies({
    hordeNumber,
    wave: 1,
    harder,
    swarm: harder && swarmWave(hordeNumber, 1),
    ...(theme ? { theme } : {}),
  });
  return {
    time: 0,
    acc: 0,
    rng: { s: seed >>> 0 },
    seed: seed >>> 0,
    hordeNumber,
    ...(theme ? { theme } : {}),
    wave: 1,
    waveCount: waveCount(hordeNumber),
    toSpawn,
    nextSpawnAt: 0,
    breakUntil: 0,
    enemies: [],
    nextEnemyId: 0,
    layers,
    posts,
    turrets,
    traps,
    // At level 1's full durability for the first wave: the card's first pick (ID-104, ID-123).
    wire: Array.from({ length: SEGMENTS }, () => {
      const max = wireMax(1, toSpawn, tech.includes('thick-coils') ? TECH_FX.wireHp : 1);
      return { durability: max, max, broken: false, hit: [] };
    }),
    energy: bank,
    bankCap,
    startedAt,
    defenders: [standing(start, startPost, 0)],
    bench: roster.filter((d) => d !== start).map((d) => ({ ...d })),
    injured: [],
    breaches: [],
    tookPart: [start.id],
    fallingFor: 0,
    replace: null,
    xp: 0,
    level: 1,
    offer: null,
    mods: { damage: 1, fireRate: 1, range: 1 },
    taken: [],
    cardLevels: {},
    ...(cards ? { cardPool: [...cards] } : {}),
    ...(hpScale === undefined ? {} : { hpScale }),
    ...(xpRate === undefined ? {} : { xpRate }),
    ...(spawnX === undefined ? {} : { spawnX }),
    freeWave: 0,
    cash: startCash,
    cashRate,
    mutantKills: 0,
    buffs: { adrenaline: 0, overdrive: 0 },
    skills: [...skills],
    cooldowns: { airstrike: 0 },
    perks: [...perks],
    perkLevels: levels,
    research: [...research],
    ...(tech.length > 0 ? { tech: [...tech] } : {}),
    rerolls: 0,
    skips: 0,
    bans: 0,
    banned: [],
    fires: [],
    blasts: [],
    incoming: [],
    focusId: null,
    strikes: [],
    bullets: [],
    shots: [],
    impacts: [],
    pops: [],
    feats: [],
    saves: [],
    spits: [],
    bursts: [],
    grenades: [],
    tarBombs: [],
    slicks: [],
    bosses: bosses.map((b) => ({ ...b, id: null })),
    ...(harder ? { harder: true as const } : {}),
    ...(freeSkills ? { freeSkills: { power: freeSkills.power } } : {}),
    swarm: harder && swarmWave(hordeNumber, 1),
    slabs: [],
    outcome: 'fighting',
  };
}

/** HP out of `max` a fighter comes in with at `share` of it (ID-155): whole, at least 1; all of it with none. */
export const startingHp = (max: number, share?: number): number =>
  share === undefined ? max : Math.max(1, Math.round(max * share));

/**
 * `spec` standing on `post`, ready to fire at `nextShotAt`: at full HP, or at its `startHp`
 * share (ID-155, whole HP, at least 1). Does not touch the post.
 */
export function standing(spec: DefenderSpec, post: Post, nextShotAt: number): Defender {
  const max = maxHpOf(spec);
  const hp = startingHp(max, spec.startHp);
  const full = (id: Held | null): number =>
    id !== null && isGun(id) ? magazineOf({ taken: [], cardLevels: {} }, id, spec) : 0;
  return {
    ...specOf(spec),
    nextShotAt,
    ammo: { primary: full(spec.loadout.primary), secondary: full(spec.loadout.secondary) },
    reloadedAt: { primary: 0, secondary: 0 },
    x: post.x,
    y: post.y,
    postId: post.id,
    walking: false,
    hp,
    maxHp: max,
    hitBy: null,
  };
}

/** The base laid out on the field: layers at their wall `x`, posts unmanned, ids = `base.posts` / `base.turrets` / `base.traps` index. */
export function layoutOf(base: Base): {
  layers: Layer[];
  posts: Post[];
  turrets: Turret[];
  traps: Trap[];
} {
  const layers: Layer[] = base.layers.map((l) => ({
    column: l.column,
    x: COLUMNS[l.column]!,
    segments: l.slots.map((slot, index) =>
      slot
        ? { index, kind: slot.kind, tier: slot.tier, hp: slot.hp, maxHp: slot.maxHp }
        : { index, kind: null, tier: null, hp: 0, maxHp: 0 },
    ),
  }));
  const posts: Post[] = base.posts.map((p, id) => ({
    id,
    ...p,
    ...postXY(p),
    defenderId: null,
  }));
  const turrets: Turret[] = base.turrets.map((t, id) => ({
    id,
    ...t,
    ...postXY({ kind: t.mount, column: t.column, row: t.row, spot: spotOf(t) }),
    nextShotAt: 0,
  }));
  const traps: Trap[] = base.traps.map((t, id) => ({ id, ...t, hit: [] }));
  return { layers, posts, turrets, traps };
}

/** Advances the fight by `dt` seconds in fixed steps; returns a new state. */
export function tick(state: HordeState, dt: number): HordeState {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError(`tick: bad dt ${dt}`);
  return tickInPlace(structuredClone(state), dt);
}

/**
 * `tick` without the copy (ID-105): advances `s` itself and returns it. Only for a state
 * nothing else holds, such as one `tick` just returned; the scripted player's fights look
 * at the state every second, and copying it each time was a fifth of their cost.
 */
export function tickInPlace(s: HordeState, dt: number): HordeState {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError(`tick: bad dt ${dt}`);
  if (paused(s)) {
    s.acc = 0;
    return s;
  }
  const rng = rngFrom(s.rng);
  s.acc += dt;
  while (s.acc >= STEP - EPS) {
    s.acc = Math.max(0, s.acc - STEP);
    step(s, rng);
    if (paused(s)) {
      s.acc = 0;
      break;
    }
  }
  return s;
}

/**
 * How far `weapon` (a gun) reaches from `post`: its range × the post's × the cards', and ×
 * Flashbang's glare while that card is held (its cost, ID-139).
 */
export function gunRange(state: HordeState, post: Pick<Post, 'kind'>, weapon: Held): number {
  const factor = post.kind === 'line' ? SQUAD_LINE.range : POST_RANGE[post.kind];
  const glare = took(state, 'flashbang') ? CARD.flashbang.glare : 1;
  return gunOf(weapon).range * factor * state.mods.range * glare;
}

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

/** Fire-rate factor for `defender` from a standing Engineer within reach (never stacked, never self). */
export function engineerBuff(state: HordeState, defender: Defender): number {
  if (defender.walking) return 1;
  const near = state.defenders.some(
    (e) =>
      e !== defender &&
      !e.walking &&
      professionOf(e.loadout) === 'engineer' &&
      Math.hypot(e.x - defender.x, e.y - defender.y) <=
        toolOf(e.loadout.secondary!).buffRadius + EPS,
  );
  return near ? 1 + ENGINEER_BUFF : 1;
}

/** Whether `t` can fire, and how it shows: a broken wall under a wall mount, then jammed, then the bank. */
export function turretState(
  state: Pick<HordeState, 'layers' | 'energy'> & Partial<Pick<HordeState, 'wave' | 'freeWave'>>,
  t: Turret,
): TurretState {
  if (t.mount === 'wall-walk') {
    const seg = state.layers.find((l) => l.column === t.column)?.segments[t.row];
    if (!seg || seg.hp <= 0) return 'offline';
  }
  if (t.condition <= 0) return 'jammed';
  return state.energy > 0 || freePower(state) ? 'lit' : 'dark';
}

/** Whether a Power Surge runs turrets free this wave (design §8). */
const freePower = (state: Partial<Pick<HordeState, 'wave' | 'freeWave'>>): boolean =>
  state.freeWave !== undefined && state.freeWave > 0 && state.freeWave === state.wave;

/** Whether upgrade card `id` is held this horde. */
export const took = (state: Pick<HordeState, 'taken'>, id: UpgradeId): boolean =>
  state.taken.includes(id);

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
const mkTimes = (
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

/** An Oil Bomb slick's radius (ID-263): wider with Wide Slick, which writes it at landing. */
export const slickRadius = (k: Pick<Slick, 'radius'>): number => k.radius ?? CARD.oil.radius;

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

type PerkView = Pick<HordeState, 'perks' | 'perkLevels'>;

/** How much of its level-1 bonus perk `id` gives in this fight: 0 unequipped, else 1, 1.5, 2 by level. */
export const perkScale = (state: PerkView, id: PerkId): number =>
  perkOn(state, id) ? levelScale(state.perkLevels[id] ?? 1) : 0;

/** Perk `id`'s factor, from its level-1 factor `base` (design §5, ID-035): 1 + (base − 1) × scale. */
export const perkFactor = (state: PerkView, id: PerkId, base: number): number =>
  1 + (base - 1) * perkScale(state, id);

/**
 * Damage and fire-rate factor a turret gets from the best standing Engineer within
 * their tool's reach (never stacked): `ENGINEER_BUFF`.
 */
export function turretBuff(state: HordeState, t: Turret): number {
  return engineersNear(state, t).length > 0 ? 1 + ENGINEER_BUFF : 1;
}

/** Standing Engineers whose tool reaches `t`. */
function engineersNear(state: HordeState, t: Turret): Defender[] {
  return state.defenders.filter(
    (e) =>
      !e.walking &&
      professionOf(e.loadout) === 'engineer' &&
      Math.hypot(e.x - t.x, e.y - t.y) <= toolOf(e.loadout.secondary!).buffRadius + EPS,
  );
}

/**
 * The base after a fight: each built segment keeps the fight's HP, rounded up (a
 * sliver left standing stays standing) and capped at the base's max HP (so an
 * in-fight Reinforce never sticks); under Fortify, scaled back by its factor first.
 * Returns a new base.
 */
export function baseAfter(base: Base, horde: HordeState): Base {
  const b = structuredClone(base);
  const match =
    b.layers.length === horde.layers.length &&
    b.layers.every(
      (l, i) =>
        l.column === horde.layers[i]!.column &&
        l.slots.every((slot, row) => {
          const seg = horde.layers[i]!.segments[row];
          return (
            seg !== undefined &&
            seg.kind === (slot?.kind ?? null) &&
            seg.tier === (slot?.tier ?? null)
          );
        }),
    );
  const sameTurrets =
    b.turrets.length === horde.turrets.length &&
    b.turrets.every((t, i) => {
      const h = horde.turrets[i]!;
      return (
        h.mount === t.mount && h.column === t.column && h.row === t.row && spotOf(h) === spotOf(t)
      );
    });
  const sameTraps =
    b.traps.length === horde.traps.length &&
    b.traps.every((t, i) => horde.traps[i]!.kind === t.kind && horde.traps[i]!.row === t.row);
  if (!match || !sameTurrets || !sameTraps) {
    throw new RangeError('baseAfter: the horde was not fought on this base');
  }
  // Turrets keep their exact wear, so a few shots per horde still add up (a whole-point
  // round-up would erase every shot's 0.2).
  b.turrets.forEach((t, i) => {
    t.condition = Math.min(MAX_CONDITION, Math.max(0, horde.turrets[i]!.condition));
  });
  b.traps.forEach((t, i) => {
    t.durability = Math.min(t.durability, Math.max(0, horde.traps[i]!.durability));
  });
  b.layers.forEach((l, i) => {
    l.slots.forEach((slot, row) => {
      // EPS: float noise from card maths (150 + 1e-12) must not round up a whole point.
      // Fortify's extra HP lasts the fight: the base keeps the same share of its own max.
      // So does a Construction worker's extra max HP (ID-149): the same share, of the max without it.
      if (slot) {
        const fortifyFactor = perkFactor(horde, 'fortify', PERK.fortify);
        const seg = horde.layers[i]!.segments[row]!;
        const share = seg.maxHp > 0 ? (seg.maxHp - (seg.built ?? 0)) / seg.maxHp : 1;
        const hp = Math.ceil((seg.hp * share) / fortifyFactor - EPS);
        slot.hp = Math.min(slot.maxHp, Math.max(0, hp));
      }
    });
  });
  return b;
}

/** Focuses every defender on enemy `enemyId` (null clears); returns a new state. */
export function setFocus(state: HordeState, enemyId: number | null): HordeState {
  if (
    enemyId !== null &&
    !(Number.isSafeInteger(enemyId) && state.enemies.some((e) => e.id === enemyId && e.hp > 0))
  ) {
    throw new RangeError(`setFocus: no living enemy ${String(enemyId)}`);
  }
  const s = structuredClone(state);
  s.focusId = enemyId;
  return s;
}

/**
 * Sends a defender walking to post `postId`: its old post is free at once and the new
 * one is reserved. Refuses with a code (core/refusal.ts); throws on an unknown id.
 */
export function moveDefender(state: HordeState, defenderId: string, postId: number): MoveResult {
  const defender = state.defenders.find((d) => d.id === defenderId);
  if (!defender) throw new RangeError(`moveDefender: no defender ${String(defenderId)}`);
  const target = Number.isInteger(postId) ? state.posts[postId] : undefined;
  if (!target) throw new RangeError(`moveDefender: no post ${postId}`);
  if (state.outcome !== 'fighting') return { ok: false, code: 'fight-over' };
  if (state.offer !== null) return { ok: false, code: 'pick-card' };
  if (state.replace !== null) return { ok: false, code: 'pick-replacement' };
  // The firing line's slots are fixed (ID-068): nobody moves onto or off them.
  if (target.kind === 'line' || state.posts[defender.postId]?.kind === 'line') {
    return { ok: false, code: 'hold-slots' };
  }
  if (defender.postId === postId) {
    return { ok: false, code: defender.walking ? 'on-the-way' : 'already-there' };
  }
  if (target.defenderId !== null) {
    const holder = state.defenders.find((d) => d.id === target.defenderId);
    return { ok: false, code: holder?.walking ? 'post-reserved' : 'post-taken' };
  }
  if (!postUsable(state.layers, target)) return { ok: false, code: 'no-wall' };
  const s = structuredClone(state);
  const d = s.defenders.find((x) => x.id === defenderId)!;
  s.posts[d.postId]!.defenderId = null;
  s.posts[postId]!.defenderId = d.id;
  d.postId = postId;
  d.walking = true;
  return { ok: true, state: s };
}

function step(s: HordeState, rng: Rng): void {
  spawn(s, rng);
  walk(s);
  fire(s, rng);
  throwHeld(s);
  throwTar(s);
  fireTurrets(s, rng);
  fireWallGun(s);
  shockNet(s);
  fly(s, rng);
  land(s);
  landSlabs(s);
  blowFrags(s);
  landTar(s);
  burn(s);
  toxin(s);
  moatTick(s);
  gas(s);
  bleed(s);
  roundBleed(s);
  spikes(s);
  mendWire(s);
  poison(s);
  repair(s);
  mend(s);
  feed(s);
  fortify(s);
  heal(s);
  treat(s);
  repairTurrets(s);
  springTraps(s);
  toxicBursts(s);
  removeDead(s);
  mutate(s, rng);
  shieldAura(s);
  // Moving and separating keep the enemies' order, so their old places line up by index.
  const es = s.enemies;
  const n = es.length;
  const wasX = new Float64Array(n);
  const wasY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    wasX[i] = es[i]!.x;
    wasY[i] = es[i]!.y;
  }
  const moved = move(s);
  separate(s);
  for (let i = 0; i < n; i++) {
    const e = es[i]!;
    e.vx = (e.x - wasX[i]!) / STEP;
    e.vy = (e.y - wasY[i]!) / STEP;
  }
  attack(s, moved, rng);
  swapOut(s);
  injure(s);
  drop(s);
  advanceWave(s);
  fall(s);
  if (s.outcome !== 'fighting') clearFight(s);
  // A finished fight has no card to pick, so its XP stays banked.
  if (s.outcome === 'fighting') levelUp(s, rng);
  s.time += STEP;
}

/** A finished fight's field: nothing left in flight or drawn mid-effect under the result. */
export function clearFight(s: HordeState): void {
  s.bullets = [];
  // Nobody left frozen mid-limp under the result (ID-148).
  if (s.leaving) s.leaving = [];
  s.shots = [];
  s.impacts = [];
  delete s.arcs;
  s.pops = [];
  s.feats = [];
  s.saves = [];
  s.spits = [];
  s.bursts = [];
  s.grenades = [];
  s.tarBombs = [];
  s.slicks = [];
  s.incoming = [];
  s.slabs = [];
  delete s.globs;
  delete s.pools;
  delete s.clouds;
}

/** How often each timed boss skill goes off, in s. */
const SKILL_EVERY: Readonly<Partial<Record<BossSkill, number>>> = {
  brood: HORROR.brood.every,
  charge: HORROR.charge.every,
  roar: BOSS_SKILL.roar.every,
  slab: BOSS_SKILL.slab.every,
  poison: BOSS_SKILL.poison.every,
};

/** The Hell skills that go off once (ID-222): their clock is dropped when they do. */
const ONE_SHOT: readonly BossSkill[] = ['enrage', 'shield'];

/**
 * When timed skill `k` of a boss spawned at `time` first goes off (ID-222): Enrage has no
 * clock until the boss falls to its HP (`mutate` arms it), Shield `BOSS_SKILL.shield.after` s
 * in, the rest their `SKILL_EVERY` after the spawn.
 */
function firstAt(k: BossSkill, time: number): number | undefined {
  if (k === 'enrage') return undefined;
  if (k === 'shield') return time + BOSS_SKILL.shield.after;
  return time + SKILL_EVERY[k]!;
}

function spawn(s: HordeState, rng: Rng): void {
  if (due(s.time, s.breakUntil)) {
    s.bosses.forEach((b, i) => {
      if (b.id !== null || b.wave !== s.wave) return;
      const e = place(s, b.kind, s.spawnX ?? FIELD.right, 0);
      if (b.elite) e.elite = true;
      const r = radiusOf(e);
      e.y = int(rng, Math.ceil(r), Math.floor(FIELD.height - r));
      e.hp = e.maxHp = Math.round(e.hp * b.hp);
      b.id = e.id;
      const next: Partial<Record<BossSkill, number>> = {};
      for (const k of b.skills) {
        const at = TIMED_SKILLS.includes(k) ? firstAt(k, s.time) : undefined;
        if (at !== undefined) next[k] = at;
      }
      e.horror = {
        boss: i,
        skills: [...b.skills],
        next,
        fired: {},
        chargeUntil: 0,
        charged: false,
        hitAt: s.time,
        seenHp: e.hp,
        broods: 0,
        platesOff: false,
      };
    });
  }
  const interval = wavePace(s.hordeNumber, s.harder === true).interval;
  // A themed wave (ID-238) sends `count` times as many, so each comes that much sooner.
  const scale = s.theme ? themeScale(s.theme, s.hordeNumber, s.swarm) : null;
  const gap = (s.swarm ? interval / SWARM.size : interval) / (scale?.count ?? 1);
  while (s.toSpawn > 0 && due(s.time, s.nextSpawnAt) && due(s.time, s.breakUntil)) {
    // Shamblers only (the tutorial) roll nothing, so its seeds play as before.
    const kind = s.theme
      ? themeKind(s.theme, rng())
      : waveMix(s.hordeNumber).length > 1
        ? kindFor(s.hordeNumber, rng(), s.swarm)
        : 'shambler';
    const r = ENEMIES[kind].radius;
    const e = place(s, kind, s.spawnX ?? FIELD.right, int(rng, r, FIELD.height - r));
    // Past the count cap the rest of the plain wave's HP is in each enemy.
    if (scale && scale.hp !== 1) e.hp = e.maxHp = Math.round(e.hp * scale.hp);
    s.toSpawn -= 1;
    s.nextSpawnAt = s.time + gap;
  }
}

/** Whether the horde is a boss horde: a Mutated Horror comes, not just a mini-boss (ID-099). */
export const bossHorde = (s: Pick<HordeState, 'bosses'>): boolean => s.bosses.some((b) => !b.elite);

/** An enemy's body radius: its kind's, `ELITE.size` times that for a mini-boss (ID-099). */
export const radiusOf = (e: Pick<Enemy, 'kind' | 'elite'>): number =>
  ENEMIES[e.kind].radius * (e.elite ? ELITE.size : 1);

/** A new enemy of `kind` at `(x, y)` with this wave's HP. */
function place(s: HordeState, kind: EnemyKind, x: number, y: number): Enemy {
  const hp = enemyHp(kind, s.hordeNumber, s.wave, s.hpScale);
  const e: Enemy = {
    id: s.nextEnemyId++,
    kind,
    wave: s.wave,
    x,
    y,
    hp,
    maxHp: hp,
    nextAttackAt: 0,
    inCamp: false,
    stunnedUntil: 0,
    vx: 0,
    vy: 0,
    climbUntil: 0,
    climbed: false,
    // Every optional field up front, in one order (ID-142): enemies that gained them in
    // different orders mid-fight took many hidden shapes, and every read of `e.x` slowed.
    horror: undefined,
    elite: undefined,
    roarUntil: undefined,
    burnUntil: undefined,
    burnDps: undefined,
    toxUntil: undefined,
    toxDps: undefined,
    toxBurst: undefined,
    bleeds: undefined,
    dazedUntil: undefined,
    shockUntil: undefined,
    pushedAt: undefined,
    pushed: undefined,
    knocked: undefined,
    knockedBy: undefined,
    burnt: undefined,
    fireUntil: undefined,
  };
  s.enemies.push(e);
  return e;
}

/**
 * Design §9, as built ID-024 and ID-099: each boss's and mini-boss's skills. Brood spawns
 * Shamblers beside it, on its side of every wall; Charge starts a charge; Roar speeds up
 * the enemies around it; Slab throw lobs a slab at the Barbed Wire or the wall; Regen heals
 * once it has gone `HORROR.regen.after` s without losing HP; Armour plates break once
 * `BOSS_SKILL.plates.share` of its HP is gone. Stunned, its clocks wait.
 */
function mutate(s: HordeState, rng: Rng): void {
  // Up to today's length: a brood joins the end and has no clock.
  for (let i = 0, n = s.enemies.length; i < n; i++) {
    const e = s.enemies[i]!;
    const h = e.horror;
    if (!h) continue;
    if (e.hp < h.seenHp) h.hitAt = s.time;
    if (h.skills.includes('plates') && e.hp <= e.maxHp * (1 - BOSS_SKILL.plates.share) + EPS) {
      h.platesOff = true;
    }
    // Enrage (ID-222): its tell starts at exactly `at` of its max HP, armed once; it goes off
    // one wind-up later, and a stun pushes it as any clock.
    if (
      h.skills.includes('enrage') &&
      h.enraged === undefined &&
      h.next.enrage === undefined &&
      e.hp <= e.maxHp * BOSS_SKILL.enrage.at + EPS
    ) {
      h.next.enrage = s.time + BOSS_SKILL.windUp;
    }
    if (stunned(s, e)) {
      for (const k of Object.keys(h.next) as BossSkill[]) h.next[k]! += STEP;
      if (h.chargeUntil > 0) h.chargeUntil += STEP;
      h.hitAt += STEP;
      h.seenHp = e.hp;
      continue;
    }
    if (underFire(s, e)) suppress(s, h);
    if (
      h.skills.includes('regen') &&
      due(s.time, h.hitAt + HORROR.regen.after) &&
      !scorched(s, e)
    ) {
      e.hp = Math.min(e.maxHp, e.hp + HORROR.regen.rate * e.maxHp * STEP);
    }
    // A charge's end takes its step: no skill goes off in it.
    if (h.chargeUntil > 0 && due(s.time, h.chargeUntil)) h.chargeUntil = 0;
    else {
      for (const k of h.skills) {
        const at = h.next[k];
        if (at === undefined || !due(s.time, at)) continue;
        if (ONE_SHOT.includes(k)) delete h.next[k];
        else h.next[k] = s.time + SKILL_EVERY[k]!;
        h.fired[k] = s.time;
        if (h.longer) {
          delete h.longer[k];
          if (Object.keys(h.longer).length === 0) delete h.longer;
        }
        // Every timed skill has its own branch: a new one can't fall through to a slab.
        if (k === 'charge') {
          h.chargeUntil = s.time + HORROR.charge.time;
          h.charged = false;
        } else if (k === 'brood') brood(s, e, rng);
        else if (k === 'roar') roar(s, e);
        else if (k === 'slab') throwSlab(s, e);
        else if (k === 'enrage') h.enraged = true;
        else if (k === 'shield') h.shieldOn = true;
        else if (k === 'poison') throwPoison(s, e);
      }
    }
    h.seenHp = e.hp;
  }
}

/**
 * The timed skill `e` is winding up (ID-099): the one due within `BOSS_SKILL.windUp` s,
 * soonest first; null when none is, or it is stunned. The view's glow, pose and sound.
 */
export function windingUp(s: Pick<HordeState, 'time'>, e: Enemy): BossSkill | null {
  const h = e.horror;
  if (!h || stunned(s, e)) return null;
  let best: BossSkill | null = null;
  for (const k of h.skills) {
    const at = h.next[k];
    if (at === undefined || at - s.time > BOSS_SKILL.windUp + (h.longer?.[k] ?? 0) + EPS) continue;
    if (best === null || at < h.next[best]!) best = k;
  }
  return best;
}

/**
 * Suppressing Fire (ID-235) on a boss under fire, for one step: each skill clock runs
 * `CARD.suppress.recharge` slower and a wind-up `CARD.suppress.windUp` slower. A wind-up's
 * stretch is kept in `longer`, so its tell stays lit and the view measures it against it.
 */
function suppress(s: HordeState, h: HorrorClock): void {
  for (const k of Object.keys(h.next) as BossSkill[]) {
    const at = h.next[k]!;
    const winding = at - s.time <= BOSS_SKILL.windUp + (h.longer?.[k] ?? 0) + EPS;
    const drag = STEP * (winding ? CARD.suppress.windUp : CARD.suppress.recharge);
    h.next[k] = at + drag;
    if (winding) (h.longer ??= {})[k] = (h.longer[k] ?? 0) + drag;
  }
}

/** Whether Suppressing Fire (ID-235) holds `e` under fire now: slower, a boss's skills too. */
export const underFire = (s: Pick<HordeState, 'time'>, e: Pick<Enemy, 'fireUntil'>): boolean =>
  e.fireUntil !== undefined && !due(s.time, e.fireUntil);

/** Whether `e`'s armour plates still hold (ID-099). */
export const plated = (e: Pick<Enemy, 'horror'>): boolean =>
  e.horror !== undefined && e.horror.skills.includes('plates') && !e.horror.platesOff;

/** Whether a boss's Roar still speeds `e` up (ID-099). */
export const roared = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.roarUntil !== undefined && !due(s.time, e.roarUntil);

/** Whether `e`'s Enrage has gone off (ID-222): it is faster and hits harder for good. */
export const enraged = (e: Pick<Enemy, 'horror'>): boolean => e.horror?.enraged === true;

/**
 * Whether Cauterise (ID-245) has `e` scorched now (any enemy): it takes `CARD.cauterise.taken`
 * more damage from every source, and a scorched Regen boss can't heal. The view's scorch.
 */
export const scorched = (s: Pick<HordeState, 'time'>, e: Pick<Enemy, 'scorchUntil'>): boolean =>
  e.scorchUntil !== undefined && !due(s.time, e.scorchUntil);

/**
 * `dmg` as `e` takes it (ID-245): a scorched enemy takes `CARD.cauterise.taken` more, after
 * armour; `dmg` itself, untouched, when it isn't (Normal's fights never change).
 */
const taken = (s: Pick<HordeState, 'time'>, e: Enemy, dmg: number): number =>
  scorched(s, e) ? dmg * (1 + CARD.cauterise.taken) : dmg;

/** Whether a Shield boss's aura covers `e` now (ID-222). */
export const shielded = (e: Pick<Enemy, 'shielded'>): boolean => e.shielded === true;

/**
 * Shield (ID-222): each step, in a horde whose bosses have the skill only, the other living
 * enemies within `BOSS_SKILL.shield.radius` px of each shield boss that has gone off, is alive
 * and is not stunned are marked; everyone else is cleared. The marks go the step their boss
 * dies (`removeDead` runs first) or is stunned, so a Flashbang answers it.
 */
function shieldAura(s: HordeState): void {
  if (!s.bosses.some((b) => b.skills.includes('shield'))) return;
  for (const e of s.enemies) if (e.shielded) delete e.shielded;
  for (const boss of s.enemies) {
    if (!boss.horror?.shieldOn || boss.hp <= 0 || stunned(s, boss)) continue;
    for (const o of around(s, boss, BOSS_SKILL.shield.radius)) o.shielded = true;
  }
}

/**
 * The slot a boss's Poison glob is thrown at (ID-222): the nearest living survivor's, by row
 * (ties → the first in `defenders`). Null with none standing. The view marks it from the
 * wind-up's start.
 */
export function poisonTarget(
  s: Pick<HordeState, 'defenders'>,
  e: Pick<Enemy, 'y'>,
): { x: number; y: number } | null {
  let best: Defender | null = null;
  for (const d of s.defenders) {
    if (d.hp <= 0) continue;
    if (best === null || Math.abs(d.y - e.y) < Math.abs(best.y - e.y) - EPS) best = d;
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** Poison pool (ID-222): a glob at the nearest living survivor's slot; none from the camp or with no one to aim at. */
function throwPoison(s: HordeState, e: Enemy): void {
  if (e.inCamp) return;
  const target = poisonTarget(s, e);
  if (!target) return;
  (s.globs ??= []).push({
    fromX: e.x,
    fromY: e.y,
    x: target.x,
    y: target.y,
    at: s.time,
    lands: s.time + BOSS_SKILL.poison.flight,
  });
}

/**
 * Poison pools (ID-222): a glob that lands becomes a pool; each survivor within
 * `BOSS_SKILL.poison.radius` px of a pool loses `BOSS_SKILL.poison.rate` of max HP a second
 * (once, in overlapping pools), straight off HP, less with Gas Masks.
 */
function poison(s: HordeState): void {
  if (!s.globs && !s.pools) return;
  if (s.globs) {
    for (const g of s.globs) {
      if (due(s.time, g.lands)) {
        (s.pools ??= []).push({
          x: g.x,
          y: g.y,
          at: g.lands,
          until: g.lands + BOSS_SKILL.poison.seconds,
        });
      }
    }
    s.globs = s.globs.filter((g) => !due(s.time, g.lands));
  }
  if (s.pools) s.pools = s.pools.filter((p) => !due(s.time, p.until));
  if (!s.pools || s.pools.length === 0) return;
  const factor = took(s, 'gas-masks') ? 1 - CARD.gasMasks.cut : 1;
  for (const d of s.defenders) {
    if (d.hp <= 0) continue;
    const inside = s.pools.some(
      (p) => Math.hypot(d.x - p.x, d.y - p.y) <= BOSS_SKILL.poison.radius + EPS,
    );
    if (!inside) continue;
    d.hitBy = 'horror';
    const before = d.hp;
    d.hp = Math.max(0, d.hp - BOSS_SKILL.poison.rate * d.maxHp * STEP * factor);
    // Adrenaline (ID-245): a Poison tick is always the light boost.
    if (d.hp < before) startRush(s, d, false);
  }
}

/** Roar (ID-099): the other living enemies within `BOSS_SKILL.roar.radius` speed up. */
function roar(s: HordeState, e: Enemy): void {
  for (const o of around(s, e, BOSS_SKILL.roar.radius)) {
    o.roarUntil = s.time + BOSS_SKILL.roar.time;
  }
}

/**
 * Slab throw (ID-099): from at least `BOSS_SKILL.slab.range` px out, a slab at the working
 * Barbed Wire row nearest `e`'s row (with the card), else at the outermost wall's standing
 * segment nearest it (ties → the upper one). Nothing to aim at, or too close: no throw.
 */
function throwSlab(s: HordeState, e: Enemy): void {
  if (e.inCamp) return;
  const row = segmentAt(e.y);
  const nearest = (rows: number[]): number | undefined =>
    rows.sort((a, b) => Math.abs(a - row) - Math.abs(b - row) || a - b)[0];
  let target: { x: number; row: number; column: number | null } | null = null;
  const wire = barbedWire(s);
  if (wire) {
    const r = nearest(s.wire.flatMap((w, i) => (w.broken ? [] : [i])));
    if (r !== undefined) target = { x: (wire.from + wire.to) / 2, row: r, column: null };
  }
  if (!target) {
    const layer = [...s.layers]
      .sort((a, b) => b.x - a.x)
      .find((l) => l.segments.some((seg) => seg.hp > 0));
    const r = layer && nearest(layer.segments.flatMap((seg) => (seg.hp > 0 ? [seg.index] : [])));
    if (layer && r !== undefined)
      target = { x: layer.x + WALL.depth, row: r, column: layer.column };
  }
  if (!target || e.x - target.x < BOSS_SKILL.slab.range - EPS) return;
  s.slabs.push({
    fromX: e.x,
    fromY: e.y,
    x: target.x,
    y: (target.row + 0.5) * SEGMENT_HEIGHT,
    at: s.time,
    lands: s.time + BOSS_SKILL.slab.flight,
    row: target.row,
    column: target.column,
    landed: false,
  });
}

/**
 * Slabs that land this step (ID-099): a wire row breaks; a wall slab hits its row's
 * segment, or the nearest standing one of that layer if it fell meanwhile. Landed slabs
 * are drawn for `BOSS_SKILL.slab.flight` s more, then gone.
 */
function landSlabs(s: HordeState): void {
  for (const slab of s.slabs) {
    if (slab.landed || !due(s.time, slab.lands)) continue;
    slab.landed = true;
    if (slab.column === null) {
      // Broken until it heals back (ID-236) or the card's next pick (ID-133).
      Object.assign(s.wire[slab.row]!, { durability: 0, broken: true });
      continue;
    }
    const layer = s.layers.find((l) => l.column === slab.column);
    const seg = layer?.segments
      .filter((g) => g.hp > 0)
      .sort(
        (a, b) => Math.abs(a.index - slab.row) - Math.abs(b.index - slab.row) || a.index - b.index,
      )[0];
    if (layer && seg) hitSegment(s, layer, seg, BOSS_SKILL.slab.damage);
  }
  s.slabs = s.slabs.filter((slab) => !due(s.time, slab.lands + BOSS_SKILL.slab.flight));
}

/**
 * Brood: `HORROR.brood.count` Shamblers in a column through the boss, spread by the RNG;
 * in the harder hordes `BOSS_SKILL.broodGrow` more for each brood before (ID-099).
 */
function brood(s: HordeState, e: Enemy, rng: Rng): void {
  const r = ENEMIES.shambler.radius;
  const reach = radiusOf(e) + r;
  const count = HORROR.brood.count + (s.harder ? BOSS_SKILL.broodGrow * e.horror!.broods : 0);
  e.horror!.broods += 1;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const y = e.y + side * (reach + Math.floor(i / 2) * 2 * r) + int(rng, -4, 4);
    const child = place(s, 'shambler', e.x, Math.min(FIELD.height - r, Math.max(r, y)));
    child.inCamp = e.inCamp;
  }
}

/** Whether a Rammer's charge is on. */
const charging = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.horror !== undefined && e.horror.chargeUntil > 0 && !due(s.time, e.horror.chargeUntil);

/** Walkers step straight toward their post at `WALK_SPEED` (slower with a shield) and take it on arrival. */
function walk(s: HordeState): void {
  for (const d of s.defenders) {
    if (!d.walking) continue;
    const stride =
      WALK_SPEED *
      (d.loadout.item === 'shield' ? 1 - SHIELD.walk : 1) *
      (d.running ? MID_SWAP.run : 1) *
      STEP;
    const post = s.posts[d.postId]!;
    const dist = Math.hypot(post.x - d.x, post.y - d.y);
    if (dist <= stride + EPS) {
      d.x = post.x;
      d.y = post.y;
      d.walking = false;
      delete d.running;
    } else {
      d.x += ((post.x - d.x) / dist) * stride;
      d.y += ((post.y - d.y) / dist) * stride;
    }
  }
  // Pulled back in a swap (ID-148): limping straight back, gone once out of sight.
  if (!s.leaving) return;
  for (const d of s.leaving) d.x -= WALK_SPEED * MID_SWAP.limp * STEP;
  s.leaving = s.leaving.filter((d) => s.posts[d.postId]!.x - d.x < MID_SWAP.away);
}

/** The focused enemy if within `range` of `(x, y)`, else the nearest within it (ties → lowest id). */
function targetFrom(
  s: HordeState,
  x: number,
  y: number,
  range: number,
  ok: (e: Enemy) => boolean = () => true,
): Enemy | undefined {
  const dist = (e: Enemy): number => Math.hypot(e.x - x, e.y - y);
  const focus = s.enemies.find((e) => e.id === s.focusId && e.hp > 0);
  if (focus && dist(focus) <= range && ok(focus)) return focus;
  let target: Enemy | undefined;
  let best = Infinity;
  for (const e of s.enemies) {
    const d = dist(e);
    if (e.hp <= 0 || d > range || !ok(e)) continue;
    if (d < best || (d === best && target && e.id < target.id)) {
      target = e;
      best = d;
    }
  }
  return target;
}

/**
 * Refills every empty gun whose reload has ended; Extended Mags (design §8) holds more. A
 * gun loaded shell by shell (ID-135) takes one shell each `shellIn` s while it is not full,
 * each shell's time starting once the gun's fire cooldown is over.
 */
function reload(s: HordeState, d: Defender): void {
  for (const slot of ['primary', 'secondary'] as const) {
    const id = d.loadout[slot];
    if (id === null || !isGun(id) || !due(s.time, d.reloadedAt[slot])) continue;
    if (gunOf(id).shells) {
      if (d.ammo[slot] < magazineOf(s, id, d)) {
        d.ammo[slot] += 1;
        rearm(s, d, slot, id, 1);
        // From now at the latest, so a long-stale time (Extended Mags picked mid-fight on a
        // partly empty gun) can't load a shell every step.
        d.reloadedAt[slot] = Math.max(d.reloadedAt[slot], s.time - STEP) + shellIn(s, d, id);
      }
    } else if (d.ammo[slot] === 0) {
      d.ammo[slot] = magazineOf(s, id, d);
      rearm(s, d, slot, id, d.ammo[slot]);
    }
  }
}

/**
 * Hand-loads (ID-284): `added` rounds went into gun `id` in `slot` of `d`. A fired hand-load
 * comes back with the next refill of a clip gun, and once a full magazine's worth of shells has
 * gone into a shell-loaded gun since it was fired. Does nothing while it is ready or unresearched.
 */
function rearm(s: HordeState, d: Defender, slot: Slot, id: Held, added: number): void {
  const hand = d.hand;
  if (added <= 0 || hand?.[slot] === undefined) return;
  if (gunOf(id).shells) {
    hand[slot] += added;
    if (hand[slot] < magazineOf(s, id, d)) return;
  }
  delete hand[slot];
  if (Object.keys(hand).length === 0) delete d.hand;
}

/**
 * The wait (before fire-rate factors) after `d`'s shot with `w` (ID-135): its interval; for a
 * burst-fire gun, `burst.gap` inside a burst and the rest of the burst's time after its last
 * round, so its average stays `fireInterval`. Counts the burst on `d`.
 */
function burstWait(d: Defender, w: Weapon): number {
  if (!('burst' in w) || w.burst === undefined) return w.fireInterval;
  const { rounds, gap } = w.burst;
  d.burst = ((d.burst ?? 0) + 1) % rounds;
  return d.burst === 0 ? rounds * w.fireInterval - (rounds - 1) * gap : gap;
}

/** Seconds one shell of gun `id` takes to load (ID-135): its full reload over its magazine. */
const shellIn = (s: HordeState, d: Defender, id: Held): number =>
  reloadIn(s, d, id) / gunOf(id).magazine;

/** Scavenged Ammo's chance (ID-132) that a squad gun's shot uses no round, at its level. */
export const scavengeOf = (s: Parameters<typeof cardLevel>[0]): number =>
  Math.min(1, atLevel(s, 'scavenged-ammo', CARD.scavenge));

/** Marks a round Scavenged Ammo saved `by` a survivor (ID-132), unless one did within `SAVE_CUE.gap` s. */
function savedRound(s: HordeState, by: string): void {
  const last = s.saves.findLast((k) => k.by === by);
  if (last && s.time - last.at < SAVE_CUE.gap) return;
  s.saves.push({ by, at: s.time });
}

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
const loadersFactor = (s: Parameters<typeof cardLevel>[0]): number =>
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

/**
 * Adrenaline's fire-rate factor now (ID-245): `1 + heavyRate` while a heavy boost runs, else
 * `1 + rate` while any runs, else 1.
 */
export const rushFactor = (s: Pick<HordeState, 'time' | 'rush'>): number =>
  s.rush === undefined
    ? 1
    : s.rush.heavyUntil !== undefined && !due(s.time, s.rush.heavyUntil)
      ? 1 + CARD.rush.heavyRate
      : !due(s.time, s.rush.until)
        ? 1 + CARD.rush.rate
        : 1;

/**
 * The squad's fire-rate factor from the epic cards' costs (ID-137): Concussion Rounds while
 * held, and Field Repairs for a few seconds after its pick; Adrenaline's boost (ID-245)
 * while it runs. They multiply.
 */
export const cardFireRate = (
  s: Pick<HordeState, 'taken' | 'time' | 'repairsUntil' | 'rush'>,
): number =>
  (took(s, 'concussion-rounds') ? CARD.concussion.fireRate : 1) *
  (repairsLeft(s) > 0 ? CARD.fieldRepairs.fireRate : 1) *
  rushFactor(s);

/** Aim for the Head (ID-130): squad crit chance it adds in this fight, 0 when not held. */
export const cardCrit = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'aim-for-the-head') ? atLevel(s, 'aim-for-the-head', CARD.crit) : 0;

/** Hollow Points (ID-130): squad crit damage it adds to the ×2 in this fight, 0 when not held. */
export const cardCritDamage = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'hollow-point-rounds') ? atLevel(s, 'hollow-point-rounds', CARD.critDamage) : 0;

/** Kevlar Vests (ID-131): armour it adds to each survivor on the line, 0 when not held. */
export const cardArmour = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'kevlar-vests') ? atLevel(s, 'kevlar-vests', CARD.armour) : 0;

/** First Aid Kits (ID-131): share of max HP each survivor on the line recovers a second, 0 when not held. */
export const cardFirstAid = (s: Parameters<typeof cardLevel>[0]): number =>
  took(s, 'first-aid-kits') ? atLevel(s, 'first-aid-kits', CARD.firstAid) : 0;

/**
 * Whether any survivor on the field can crit (ID-130): Aim for the Head held, or a weapon
 * with crit chance from the level, the Gunner's handling or the gun itself.
 */
export function squadCanCrit(
  s: Pick<HordeState, 'defenders'> & Parameters<typeof cardLevel>[0],
): boolean {
  if (cardCrit(s) > 0) return true;
  return s.defenders.some((d) =>
    (['primary', 'secondary'] as const).some((slot) => {
      const id = d.loadout[slot];
      if (id === null) return false;
      const gun = isGun(id);
      return critChance(d, gun, id) + (gun ? gunCrit(id) : 0) > 0;
    }),
  );
}

/**
 * Piercing Rounds (design §8, ID-097): the extra pierce of one squad shot, a chance at
 * every level (ID-124: max is 75%, no longer always), rolled on the fight's RNG for the
 * whole shot.
 */
export function extraPierce(
  s: Parameters<typeof cardLevel>[0] & Pick<HordeState, 'tech'>,
  rng: Rng,
): number {
  if (!took(s, 'piercing-rounds')) return 0;
  // Mk II and Mk III (ID-296) raise the chance only; the one draw per shot stays.
  const p = mkTimes(
    s,
    'piercing-rounds',
    TECH_FX.mk.pierceChance,
    atLevel(s, 'piercing-rounds', CARD.pierce),
  );
  return chance(rng, Math.min(1, p)) ? 1 : 0;
}

/**
 * A gun in `slot` with a round in it. One loaded shell by shell (ID-135) fires mid-load only
 * at an enemy near the wall; otherwise it loads to full first.
 */
function loaded(s: HordeState, d: Defender, slot: Slot): boolean {
  const id = d.loadout[slot];
  if (id === null || !isGun(id) || d.ammo[slot] <= 0) return false;
  if (!midLoad(s, d, slot)) return true;
  const front = wallFront(s);
  return s.enemies.some((e) => e.hp > 0 && nearWall(front, e));
}

/** Whether `d`'s gun in `slot` is loaded shell by shell and not yet full (ID-135). */
function midLoad(s: HordeState, d: Defender, slot: Slot): boolean {
  const id = d.loadout[slot];
  return (
    id !== null && isGun(id) && gunOf(id).shells === true && d.ammo[slot] < magazineOf(s, id, d)
  );
}

/** Whether `e` is near the wall (within `TRAIT.close.range` of its front `front`), outside the camp. */
const nearWall = (front: number, e: Enemy): boolean =>
  !e.inCamp && e.x <= front + TRAIT.close.range + EPS;

/**
 * What `d` uses this step and at whom (design §6 Loadout), or null: a blade or tool
 * on an enemy in reach (standing, not on a tower); else the primary; else, for a
 * Gunner whose primary reloads, a sidearm secondary at an enemy within
 * `SIDEARM_CLOSE`. On the move only a sidearm fires, at ground-post range.
 */
function choose(
  s: HordeState,
  d: Defender,
  post: Post,
): { slot: Slot; target: Enemy; x: number; y: number } | null {
  const { primary, secondary } = d.loadout;
  if (d.walking) {
    const slot: Slot | null =
      isSidearm(primary) && loaded(s, d, 'primary')
        ? 'primary'
        : isSidearm(secondary) && loaded(s, d, 'secondary')
          ? 'secondary'
          : null;
    if (slot === null) return null;
    const target = targetFrom(s, d.x, d.y, gunRange(s, { kind: 'ground' }, d.loadout[slot]!));
    return target ? { slot, target, x: d.x, y: d.y } : null;
  }
  // No melee from a tower or over the wall from the firing line.
  if (secondary !== null && !isGun(secondary) && post.kind !== 'tower' && post.kind !== 'line') {
    const target = targetFrom(s, post.x, post.y, meleeOf(secondary).reach);
    if (target) return { slot: 'secondary', target, x: post.x, y: post.y };
  }
  if (loaded(s, d, 'primary')) {
    // Mid-load (ID-135), a shell-by-shell gun shoots only at an enemy near the wall.
    const front = wallFront(s);
    const ok = midLoad(s, d, 'primary') ? (e: Enemy) => nearWall(front, e) : undefined;
    const target = targetFrom(s, post.x, post.y, gunRange(s, post, primary), ok);
    return target ? { slot: 'primary', target, x: post.x, y: post.y } : null;
  }
  if (professionOf(d.loadout) === 'gunner' && isSidearm(secondary) && loaded(s, d, 'secondary')) {
    const range = Math.min(SIDEARM_CLOSE, gunRange(s, post, secondary!));
    const target = targetFrom(s, post.x, post.y, range);
    if (target) return { slot: 'secondary', target, x: post.x, y: post.y };
  }
  return null;
}

/**
 * Where to aim from `(x, y)` at `e` with a bullet at `speed` px/s: where `e` will be when
 * the bullet gets there, if it keeps its current velocity (design §6 Ballistics).
 */
export function leadPoint(x: number, y: number, e: Enemy, speed: number): { x: number; y: number } {
  const ox = e.x - x;
  const oy = e.y - y;
  // |o + v t| = speed × t. Bullets outrun enemies (a < 0), so one root is ≥ 0.
  const a = e.vx * e.vx + e.vy * e.vy - speed * speed;
  const b = 2 * (ox * e.vx + oy * e.vy);
  const c = ox * ox + oy * oy;
  const t = a < 0 ? (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a) : 0;
  return { x: e.x + e.vx * t, y: e.y + e.vy * t };
}

/**
 * Fires `pellets` bullets from `(x, y)` at where `target` will be, each turned off by up
 * to `spread`° on its own roll (seeded); one muzzle flash for the lot.
 */
function launch(
  s: HordeState,
  rng: Rng,
  shot: Pick<Bullet, 'owner' | 'speed' | 'damage' | 'pierce' | 'tracer'> & {
    x: number;
    y: number;
    target: Enemy;
    spread: number;
    range: number;
    pellets: number;
    /** Hand-loads (ID-284): what pellet 0 alone carries in place of the shot's own damage and marks. */
    first?: Partial<Pick<Bullet, 'damage' | 'crit' | 'top' | 'ap'>>;
  },
): void {
  const { x, y, target, spread, range, pellets, first, ...rest } = shot;
  const aim = leadPoint(x, y, target, rest.speed);
  const heading = Math.atan2(aim.y - y, aim.x - x);
  const distance = Math.hypot(aim.x - x, aim.y - y);
  const bullet = (angle: number, own?: typeof first): Bullet => ({
    ...rest,
    ...own,
    x,
    y,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    fromX: x,
    fromY: y,
    aim: distance,
    left: range,
    hit: [],
  });
  for (let i = 0; i < pellets; i++) {
    s.bullets.push(
      bullet(heading + ((rng() * 2 - 1) * spread * Math.PI) / 180, i === 0 ? first : undefined),
    );
  }
  s.shots.push({ owner: rest.owner, at: s.time + STEP });
}

/**
 * The first living enemy `b` has not hit whose body (its kind's radius) its next
 * `travel` px cross, and how far along; ties → lowest id. One already overlapping the
 * bullet is crossed at 0, even behind its heading: point-blank, a shot at an enemy
 * against the post always lands.
 */
function crossed(s: HordeState, b: Bullet, travel: number): { enemy: Enemy; at: number } | null {
  let best: { enemy: Enemy; at: number } | null = null;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    const wx = b.x - e.x;
    const wy = b.y - e.y;
    const along = b.dx * wx + b.dy * wy;
    const r = radiusOf(e);
    const gap = wx * wx + wy * wy - r * r;
    let at: number;
    if (gap <= 0) at = 0;
    else {
      // Outside it and heading away: `at` below would be < 0 (ID-142, skip the root).
      if (along >= 0) continue;
      const disc = along * along - gap;
      if (disc < 0) continue;
      at = -along - Math.sqrt(disc);
      if (at < 0 || at > travel + EPS) continue;
    }
    if (b.hit.includes(e.id)) continue;
    if (!best || at < best.at || (at === best.at && e.id < best.enemy.id)) best = { enemy: e, at };
  }
  return best;
}

/**
 * What a bullet of `damage` does to `e`: a boss's armour plates halve it, then a Brute's or
 * Horror's armour takes some off (design §9); an armour-piercing round, `ap` (a Sniper
 * rifle's, ID-099, ID-101), ignores both.
 */
export function hitDamage(
  e: Enemy,
  damage: number,
  ap = false,
  breach = false,
  /** Armour-piercing (ID-263): the share of armour a squad bullet ignores; 0 = none. */
  ignore = 0,
): number {
  if (ap) return damage;
  // A Hell boss's Shield (ID-222) cuts a bullet like plates do; Breaching Rounds (`breach`)
  // takes half of either cut back, and Armour-piercing (`ignore`) takes its share back too.
  const cut = (factor: number): number =>
    breach || ignore > 0
      ? 1 - (1 - factor) * (breach ? 1 - CARD.breach.share : 1) * (1 - ignore)
      : factor;
  let d = plated(e) ? damage * cut(BOSS_SKILL.plates.factor) : damage;
  if (e.shielded) d *= cut(BOSS_SKILL.shield.factor);
  return e.kind === 'brute'
    ? Math.max(BRUTE.min, d - BRUTE.armour * (1 - ignore))
    : e.kind === 'horror'
      ? Math.max(HORROR.min, d - HORROR.armour * (1 - ignore))
      : d;
}

/**
 * Design §6 Ballistics: each bullet flies one step along its swept path (so a fast one
 * never tunnels) and hits the first enemy it crosses, once; a piercing one goes on to
 * the next within `PIERCE.reach`. Spent, or past its range, it is gone. A squad
 * bullet's hit also sets off the behaviour cards taken (design §8, `cardHit`).
 */
function fly(s: HordeState, rng: Rng): void {
  const bounces: Bullet[] = [];
  // Worked out once a step: an SMG's trait asks for it on every hit (ID-101).
  const front = wallFront(s);
  // Armour-piercing (ID-263): while an ammo card is held, a squad bullet ignores some armour.
  const pierceIgnore =
    hasTech(s, 'armour-piercing') && TECH_FX.ammoCards.some((id) => took(s, id))
      ? TECH_FX.pierce
      : 0;
  s.bullets = s.bullets.filter((b) => {
    let travel = Math.min(b.speed * STEP, b.left);
    for (let hit = crossed(s, b, travel); hit; hit = crossed(s, b, travel)) {
      const first = b.hit.length === 0;
      const ignore =
        b.owner === WALL_GUN ? TECH_FX.pierce : !b.owner.startsWith('turret:') ? pierceIgnore : 0;
      const dealt = taken(
        s,
        hit.enemy,
        hitDamage(
          hit.enemy,
          b.damage *
            traitFactor(front, b, hit.enemy) *
            // Concussion Rounds (ID-137): a dazed enemy takes more from the squad's bullets.
            (!b.owner.startsWith('turret:') &&
            took(s, 'concussion-rounds') &&
            concussed(s, hit.enemy)
              ? 1 + CARD.concussion.daze
              : 1) *
            // Toxin Canister's cost (ID-286): a squad bullet deals less into a cloud.
            (s.clouds?.length && !b.owner.startsWith('turret:') && inCloud(s, hit.enemy)
              ? CARD.canister.haze
              : 1) *
            // The gun class against the enemy's trait (ID-237); 1 with no class (Normal, turrets).
            classFactor(s.mode, b.cls, hit.enemy.kind),
          b.ap === true,
          !b.owner.startsWith('turret:') && took(s, 'breaching-rounds'),
          // The Wall Machine Gun always ignores its share of armour (ID-264); a turret's bullet none.
          ignore,
        ),
      );
      popOn(
        s,
        hit.enemy,
        dealt,
        b.crit === true,
        fitOf(s.mode, b.cls, hit.enemy.kind),
        b.top === true,
      );
      const alive = hit.enemy.hp > 0;
      hit.enemy.hp -= dealt;
      if (alive && !b.owner.startsWith('turret:')) {
        if (b.crit) s.feats.push({ kind: 'crit', by: b.owner, at: s.time });
        if (hit.enemy.hp <= 0) s.feats.push({ kind: 'kill', by: b.owner, at: s.time });
      }
      b.hit.push(hit.enemy.id);
      b.x += b.dx * hit.at;
      b.y += b.dy * hit.at;
      b.left -= hit.at;
      travel -= hit.at;
      s.impacts.push({ x: b.x, y: b.y, hit: true, at: s.time + STEP });
      traitHit(s, front, b, hit.enemy);
      if (!b.owner.startsWith('turret:'))
        cardHit(s, b, hit.enemy, first, dealt, bounces, ignore, rng);
      if (b.pierce <= 0) return false;
      b.pierce -= 1;
      b.left = Math.min(b.left, PIERCE.reach);
      travel = Math.min(travel, b.left);
    }
    b.x += b.dx * travel;
    b.y += b.dy * travel;
    b.left -= travel;
    if (b.left > EPS) return true;
    s.impacts.push({ x: b.x, y: b.y, hit: false, at: s.time + STEP });
    return false;
  });
  // Bounces fly from the next step, so one never hits twice in the step it was born.
  s.bullets.push(...bounces);
}

/** The x of the wall's front (ID-101): the outermost built layer's face; with none built, the outermost layer's. */
export function wallFront(s: Pick<HordeState, 'layers'>): number {
  const built = s.layers.filter((l) => l.segments.some((seg) => seg.kind !== null));
  const ls = built.length > 0 ? built : s.layers;
  return ls.length > 0 ? Math.max(...ls.map((l) => l.x)) + WALL.depth : 0;
}

/** Whether `e` is a boss, a mini-boss or a heavy kind: a Sniper rifle's boss-damage affix counts (ID-101). */
const bossOrHeavy = (e: Enemy): boolean => e.horror !== undefined || HEAVY_KINDS.includes(e.kind);

/**
 * Gun traits' and role affixes' damage factor for bullet `b` hitting `e`, the wall's front at `front` (ID-101): an SMG's
 * `close` share more within `TRAIT.close.range` px of it, a Sniper rifle's
 * `heavy` share more on a boss, mini-boss or heavy kind.
 */
function traitFactor(front: number, b: Bullet, e: Enemy): number {
  const close = b.close !== undefined && e.x <= front + TRAIT.close.range + EPS;
  return (close ? 1 + b.close! : 1) * (b.heavy !== undefined && bossOrHeavy(e) ? 1 + b.heavy : 1);
}

/**
 * Gun traits on a hit (ID-135; the Shotgun's stagger and the LMG's slow, ID-101, are gone),
 * on `e` still standing, the wall's front at `front`: a knockback.
 */
function traitHit(s: HordeState, front: number, b: Bullet, e: Enemy): void {
  if (e.hp <= 0) return;
  // A gun's knockback (ID-135): never a Crawler on the wall or one inside the camp, never
  // past the spawn edge, once a shot (a shotgun's pellets push once, even landing in
  // different steps), a heavy kind `TRAIT.knock.heavy` of it, and at most `TRAIT.knock.cap`
  // px in all, so steady fire can't hold it in place. A shotgun's pushes only an enemy near
  // the wall. Its own, apart from Concussion Rounds' push.
  const by = `${b.owner}@${b.shot}`;
  if (b.knock === undefined || e.inCamp || e.climbUntil !== 0 || e.knockedBy === by) return;
  if (b.near && e.x > front + TRAIT.close.range + EPS) return;
  const heavy = HEAVY_KINDS.includes(e.kind) ? TRAIT.knock.heavy : 1;
  const push = Math.min(TRAIT.knock.cap - (e.knocked ?? 0), b.knock * heavy);
  if (push <= EPS) return;
  const x = Math.max(e.x, Math.min(s.spawnX ?? FIELD.right, e.x + push));
  e.knocked = (e.knocked ?? 0) + (x - e.x);
  e.knockedBy = by;
  e.x = x;
}

/**
 * The first of `around(s, e, radius)` whose id `hit` doesn't hold (ID-329): one pass, with no
 * list made or sorted, as a Ricochet looks for its next target on every first hit.
 */
function nearestBut(
  s: HordeState,
  e: Enemy,
  radius: number,
  hit: readonly number[],
): Enemy | undefined {
  let best: Enemy | undefined;
  let bestD = Infinity;
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (!(d <= radius + EPS) || hit.includes(o.id)) continue;
    if (!best || d < bestD || (d === bestD && o.id < best.id)) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

/**
 * Throw targets' crowds (ID-329): the living enemies filed in cells `radius` wide, so
 * `crowdAround` counts those near one enemy from its own and the next cells, not the field.
 * Built once per throw: nothing moves while a throw picks its target.
 */
export function crowdCells(s: HordeState, radius: number): Map<number, Enemy[]> {
  const size = radius + 2 * EPS;
  const cells = new Map<number, Enemy[]>();
  for (const o of s.enemies) {
    if (o.hp <= 0) continue;
    // A key two far cells share only adds candidates.
    const key = Math.floor(o.x / size) * 65536 + Math.floor(o.y / size);
    const cell = cells.get(key);
    if (cell) cell.push(o);
    else cells.set(key, [o]);
  }
  return cells;
}

/**
 * How many `around(s, e, radius)` holds that `skip` doesn't, from `crowdCells(s, radius)`.
 * Cells a hair wider than the reach, so a pair within it is never two cells apart.
 */
export function crowdAround(
  cells: Map<number, Enemy[]>,
  e: Enemy,
  radius: number,
  skip?: (e: Enemy) => boolean,
): number {
  const size = radius + 2 * EPS;
  const cx = Math.floor(e.x / size);
  const cy = Math.floor(e.y / size);
  let count = 0;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      for (const o of cells.get((cx + ox) * 65536 + cy + oy) ?? []) {
        if (o === e || !(Math.hypot(o.x - e.x, o.y - e.y) <= radius + EPS)) continue;
        if (!skip?.(o)) count++;
      }
    }
  }
  return count;
}

/** The living enemies other than `e` within `radius` of it, nearest first (ties → lowest id). */
function around(s: HordeState, e: Enemy, radius: number): Enemy[] {
  const near: { enemy: Enemy; d: number }[] = [];
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d <= radius + EPS) near.push({ enemy: o, d });
  }
  near.sort((a, b) => a.d - b.d || a.enemy.id - b.enemy.id);
  return near.map((n) => n.enemy);
}

/**
 * Design §8: what the behaviour cards held do when squad bullet `b` hits `e` for
 * `dealt` damage. Incendiary Rounds sets it alight at its level's rate; Shock Rounds
 * paralyses it; Concussion Rounds knocks it back if it still stands; on the bullet's
 * `first` hit, a Ricochet bounce heads for the nearest other enemy (into `bounces`).
 */
function cardHit(
  s: HordeState,
  b: Bullet,
  e: Enemy,
  first: boolean,
  dealt: number,
  bounces: Bullet[],
  ignore: number,
  rng: Rng,
): void {
  if (took(s, 'incendiary-rounds')) {
    ignite(s, e);
    // Incendiary Mk III (ID-295): the roll is drawn only here, so no other fight's RNG moves.
    if (mkOf(s, 'incendiary-rounds') === 2 && chance(rng, CARD.burn.burst.chance)) {
      igniteBurst(s, b, e);
    }
  }
  if (took(s, 'shock-rounds')) shock(s, e);
  if (mkOf(s, 'shock-rounds') === 2) chain(s, b, e, dealt, ignore);
  // Toxin Rounds (ID-285): a hit on an enemy still standing restarts its poison at the card's
  // numbers now; it never stacks. No slick or moat lights (the poison is not fire).
  if (took(s, 'toxin-rounds') && e.hp > 0) {
    e.toxUntil = s.time + CARD.toxin.seconds;
    e.toxDps = toxDpsOf(s);
    e.toxBurst = toxBurstOf(s);
  }
  // Piercing Rounds Mk III (ID-296): a hit on an enemy still standing adds a bleed stack, each
  // enemy a bullet goes through too; at the cap the oldest stack goes. No RNG.
  if (e.hp > 0 && mkOf(s, 'piercing-rounds') === 2) {
    const fx = CARD.pierceBleed;
    const stacks = (e.bleeds ??= []);
    if (stacks.length >= fx.stacks) stacks.shift();
    stacks.push(s.time + fx.seconds);
  }
  if (took(s, 'concussion-rounds')) knockBack(s, e, dealt);
  // Suppressing Fire (ID-235): a hit doesn't extend the fire, and once it ends the enemy
  // can't be put under fire again for `CARD.suppress.cooldown` s, so steady fire can't hold it.
  if (
    took(s, 'suppressing-fire') &&
    (e.fireUntil === undefined || due(s.time, e.fireUntil + CARD.suppress.cooldown))
  ) {
    e.fireUntil = s.time + CARD.suppress.seconds;
  }
  // Cauterise (ID-245): a hit scorches the enemy; a plain refresh, no stack, no cooldown.
  if (took(s, 'cauterise')) {
    e.scorchUntil =
      s.time +
      (e.horror?.skills.includes('regen') ? CARD.cauterise.bossSeconds : CARD.cauterise.seconds);
  }
  if (!first || b.ricochet || !took(s, 'ricochet')) return;
  const next = nearestBut(s, e, CARD.ricochet.range, b.hit);
  if (!next) return;
  const aim = leadPoint(b.x, b.y, next, b.speed);
  const d = Math.hypot(aim.x - b.x, aim.y - b.y) || 1;
  bounces.push({
    // The same gun's bullet: it keeps its trait marks (ID-101), applied at its own hit.
    ...b,
    dx: (aim.x - b.x) / d,
    dy: (aim.y - b.y) / d,
    damage: b.damage * atLevel(s, 'ricochet', CARD.ricochet.share),
    fromX: b.x,
    fromY: b.y,
    aim: d,
    left: CARD.ricochet.range,
    // Ricochet + Piercing Rounds: the bounce keeps the pierce the bullet had before this hit.
    pierce: took(s, 'piercing-rounds') ? b.pierce : 0,
    hit: [e.id],
    ricochet: true,
  });
}

/**
 * Sets `e` alight at the card's level now (a restart, never a stack) and what fire lights under it
 * (ID-295 shares this with the burst): an unlit Oil Bomb slick (ID-132), a Toxin Canister cloud
 * (ID-286, set off at the next gas step) and a full Tar Moat (ID-264).
 */
function ignite(s: HordeState, e: Enemy): void {
  e.burnUntil = s.time + CARD.burn.seconds;
  e.burnDps = burnDpsOf(s);
  for (const slick of slicksUnder(s, e)) lightSlick(s, slick);
  for (const c of s.clouds ?? []) if (inOne(c, e)) c.litAt ??= s.time;
  const strip = s.moat ? moatStrip(s) : null;
  if (strip && inStrip(strip, e)) lightMoat(s);
}

/** An Incendiary Mk III burst's damage as a share of a Shambler's HP now (ID-295). */
export const igniteBurstOf = (s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale'>): number =>
  CARD.burn.burst.share * shamblerHp(s);

/**
 * Incendiary Mk III's burst (ID-295), centred on `at`, the enemy a squad bullet just hit: `share` of
 * this wave's Shambler HP (armour ignored as a Frag's blast is; Cauterise applies) on every living
 * enemy within `radius` px, in the camp or out, and each starts burning as if hit. `at` itself is
 * reached only if it still stands (a killing hit already counted its kill). A burst kill is the
 * shooter's. It rolls nothing and sets off no card effect, so it never bursts again. The look is
 * capped at `IGNITE_CAP` at once; the damage never is.
 */
function igniteBurst(s: HordeState, b: Bullet, at: Enemy): void {
  const fx = CARD.burn.burst;
  if (s.blasts.filter((x) => x.skill === 'ignite').length < IGNITE_CAP) {
    s.blasts.push({ skill: 'ignite', x: at.x, y: at.y, at: s.time, radius: fx.radius });
  }
  const dmg = igniteBurstOf(s);
  for (const e of s.enemies) {
    if (e.hp <= 0 || Math.hypot(e.x - at.x, e.y - at.y) > fx.radius + EPS) continue;
    const hit = taken(s, e, dmg);
    popOn(s, e, hit);
    e.hp = Math.max(0, e.hp - hit);
    if (e.hp <= 0) s.feats.push({ kind: 'kill', by: b.owner, at: s.time });
    ignite(s, e);
  }
}

/**
 * Shock Rounds Mk III (ID-294): a hit on `e` that dealt `dealt` arcs on. From the last enemy struck, it
 * jumps to the nearest other living enemy within `TECH_FX.mk.chain.range` px (ties to the lowest id),
 * never one already in this chain and never one inside the camp, up to `jumps` times. A jump deals
 * `share` of the hit's damage (capped at the HP `e` had, so overkill doesn't travel) through the
 * target's own armour and Cauterise, shocks it, and credits the kill to the bullet's owner. It draws no
 * RNG, rolls no crit and starts no burn, poison, push or chain of its own.
 */
function chain(s: HordeState, b: Bullet, e: Enemy, dealt: number, ignore: number): void {
  const fx = TECH_FX.mk.chain;
  const base = Math.max(0, Math.min(dealt, e.hp + dealt));
  const seen = new Set<number>([e.id]);
  let from = e;
  for (let j = 0; j < fx.jumps; j++) {
    let next: Enemy | undefined;
    let best = Infinity;
    for (const o of s.enemies) {
      if (o.hp <= 0 || o.inCamp || seen.has(o.id)) continue;
      const d = Math.hypot(o.x - from.x, o.y - from.y);
      if (d > fx.range + EPS) continue;
      if (!next || d < best - EPS || (Math.abs(d - best) <= EPS && o.id < next.id)) {
        next = o;
        best = d;
      }
    }
    if (!next) return;
    const dmg = taken(
      s,
      next,
      hitDamage(next, base * fx.share, b.ap === true, took(s, 'breaching-rounds'), ignore),
    );
    popOn(s, next, dmg);
    next.hp -= dmg;
    if (next.hp <= 0) s.feats.push({ kind: 'kill', by: b.owner, at: s.time });
    shock(s, next);
    const arcs = (s.arcs ??= []);
    arcs.push({ fromX: from.x, fromY: from.y, x: next.x, y: next.y, at: s.time + STEP });
    if (arcs.length > ARC_CAP) arcs.splice(0, arcs.length - ARC_CAP);
    seen.add(next.id);
    from = next;
  }
}

/** Momentum (ID-245): every gun on the line is reloaded at once. */
function reloadAll(s: HordeState): void {
  for (const d of s.defenders) {
    for (const slot of ['primary', 'secondary'] as const) {
      const id = d.loadout[slot];
      if (id === null || !isGun(id)) continue;
      const before = d.ammo[slot];
      d.ammo[slot] = Math.max(before, magazineOf(s, id, d));
      rearm(s, d, slot, id, d.ammo[slot] - before);
      d.reloadedAt[slot] = Math.min(d.reloadedAt[slot], s.time);
    }
  }
}

/** Momentum (ID-245): a boss or mini-boss death gives each survivor one throw back. */
function throwBack(s: HordeState): void {
  for (const d of s.defenders) {
    if (carried(d) < CARD.throws.carry) {
      d.throws = carried(d) + 1;
      if (d.throws >= CARD.throws.carry) {
        delete d.throws;
        delete d.throwBackAt;
      }
    }
  }
}

/**
 * Concussion Rounds (design §8, was Stopping Power): `e`, still standing after a hit that
 * dealt `dealt`, is knocked back `CARD.concussion.perDamage` px a point (a heavy kind
 * `CARD.concussion.heavy` of that); never a Crawler on the wall, one inside the camp, or
 * past the spawn edge, and never within `CARD.concussion.gap` s of its last push (ID-097).
 * Each enemy is pushed at most `CARD.concussion.cap` px in all (ID-124), so steady fire
 * can't hold it in place. Each such hit also dazes it (ID-137): for `CARD.concussion.dazeFor` s
 * the squad's bullets deal it `CARD.concussion.daze` more, even once its push is used up.
 */
function knockBack(s: HordeState, e: Enemy, dealt: number): void {
  if (e.hp <= 0 || e.inCamp || e.climbUntil !== 0) return;
  if (e.pushedAt !== undefined && s.time - e.pushedAt < CARD.concussion.gap - EPS) return;
  e.pushedAt = s.time;
  const left = CARD.concussion.cap - (e.pushed ?? 0);
  if (left <= EPS) return;
  const heavy = CARD.concussion.heavyKinds.includes(e.kind);
  const push = Math.min(
    left,
    CARD.concussion.perDamage * dealt * (heavy ? CARD.concussion.heavy : 1),
  );
  const x = Math.max(e.x, Math.min(s.spawnX ?? FIELD.right, e.x + push));
  e.pushed = (e.pushed ?? 0) + (x - e.x);
  e.x = x;
}

/**
 * Whether a Concussion Rounds hit still dazes `e` now (ID-137), until
 * `CARD.concussion.dazeFor` s after it. The bullet that dazes deals its plain damage; any
 * landing after it, the rest of a shotgun's pellets in the same step too, gains.
 */
export const concussed = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.pushedAt !== undefined && s.time - e.pushedAt < CARD.concussion.dazeFor - EPS;

/**
 * Shock Rounds (design §8, ID-097): `e`, still standing, is paralysed for its level's
 * time (a heavy kind `CARD.shock.heavy` of it): no moving, no attacking. Not while it is
 * already held (a hit never extends one), nor within `CARD.shock.immune` s after its last
 * paralysis ended.
 */
function shock(s: HordeState, e: Enemy): void {
  if (e.hp <= 0 || stunned(s, e)) return;
  if (e.shockUntil !== undefined && s.time < e.shockUntil + CARD.shock.immune - EPS) return;
  const heavy = CARD.shock.heavyKinds.includes(e.kind);
  const secs =
    mkTimes(s, 'shock-rounds', TECH_FX.mk.shock, atLevel(s, 'shock-rounds', CARD.shock.seconds)) *
    (heavy ? CARD.shock.heavy : 1);
  e.shockUntil = s.time + secs;
  e.stunnedUntil = Math.max(e.stunnedUntil, e.shockUntil);
}

/** Whether Shock Rounds holds `e` paralysed now (ID-097). */
export const shocked = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.shockUntil !== undefined && !due(s.time, e.shockUntil);

/** The throwable card the squad holds (ID-139: one slot), or null. */
export function heldThrowable(s: Pick<HordeState, 'taken'>): Throwable | null {
  if (took(s, 'frag-grenades')) return 'frag';
  if (took(s, 'flashbang')) return 'flashbang';
  if (took(s, 'molotov')) return 'molotov';
  return took(s, 'toxin-canister') ? 'canister' : null;
}

/** Whether a Flashbang can stun `e` now (ID-139): not while stunned, nor `immune` s after its last flash. */
const flashable = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  !stunned(s, e) && s.time >= (e.dazedUntil ?? -Infinity) + CARD.flashbang.immune - EPS;

/**
 * The throwable slot (design §8, ID-139): when due, the survivor on the line nearest the
 * target who still carries a throw throws the card held, at the enemy outside the camp,
 * within the card's `range` of such a survivor, with the most others within its `radius`
 * (ties → nearest the wall, then lowest id), aimed where it will be in `flight` s (a
 * Flashbang only at enemies it can stun). Each survivor carries up to `CARD.throws.carry`
 * throws and gets one back every the card's `every` s (ID-178), so the squad can burst, then
 * must wait; the squad throws at most one every `CARD.throws.gap` s. One timer serves the
 * slot, so a swap waits it out. With nobody in reach it waits for the next step.
 *
 * A Frag Grenade's cost (ID-137): the throw takes the thrower's hands for `pause` s. A
 * Flashbang, a Molotov or a Toxin Canister takes no one's hands (its cost is its card's own), and
 * carries its level's `seconds` (the canister also its Mk's tick and explosion), so one in the air
 * when the card is swapped lands as it was.
 */
function throwHeld(s: HordeState): void {
  const item = heldThrowable(s);
  if (item === null || s.nextThrowAt === undefined || !due(s.time, s.nextThrowAt)) return;
  const c = CARD[item];
  for (const d of s.defenders) restock(s, d, c.every);
  const throwers = onTheLine(s).filter((d) => carried(d) > 0);
  const skip = item === 'flashbang' ? (e: Enemy) => !flashable(s, e) : undefined;
  const reach =
    item === 'frag' ? fragRadius(s) : item === 'flashbang' ? flashRadius(s) : CARD[item].radius;
  const aim = throwAt(s, throwers, c.range, reach, c.flight, skip);
  if (!aim) return;
  const thrower = throwers.find((d) => d.id === aim.by)!;
  if (item === 'frag') {
    const mk = mkOf(s, 'frag-grenades');
    s.grenades.push({
      ...aim,
      ...(mk === 2 ? { reach: fragRadius(s) } : {}),
      ...(mk > 0 ? { dmg: TECH_FX.mk.frag[mk - 1]! } : {}),
    });
    // The shot that was due waits out the pause too.
    thrower.nextShotAt = Math.max(thrower.nextShotAt, s.time) + CARD.frag.pause;
  } else if (item === 'canister') {
    // ID-286: the cloud's seconds, tick and explosion are the ones it is thrown with.
    const mk = mkOf(s, 'toxin-canister');
    s.grenades.push({
      ...aim,
      item,
      seconds: gasSeconds(s, atLevel(s, 'toxin-canister', CARD.canister.seconds)),
      burstDmg: gasBurstOf(s),
      ...(mk > 0 ? { dmg: TECH_FX.mk.gas[mk - 1]! } : {}),
    });
  } else {
    const level = atLevel(s, item, CARD[item].seconds);
    const seconds = item === 'flashbang' ? stunSeconds(s, level) : fireSeconds(s, level);
    const mk = mkOf(s, item);
    s.grenades.push({
      ...aim,
      item,
      seconds,
      ...(item === 'flashbang' && mk === 2 ? { reach: flashRadius(s) } : {}),
      ...(item === 'molotov' && mk > 0 ? { dmg: TECH_FX.mk.fire[mk - 1]! } : {}),
    });
  }
  s.feats.push({ kind: 'throw', by: aim.by, at: s.time });
  if (carried(thrower) === CARD.throws.carry) thrower.throwBackAt = s.time + c.every;
  thrower.throws = carried(thrower) - 1;
  s.nextThrowAt = s.time + CARD.throws.gap * loadersFactor(s);
}

/** The throws survivor `d` carries now (ID-178). */
export const carried = (d: Pick<Defender, 'throws'>): number => d.throws ?? CARD.throws.carry;

/** Survivor `d`'s throws that came back by now, one every `every` s up to a full load (ID-178). */
function restock(s: Pick<HordeState, 'time'>, d: Defender, every: number): void {
  while (d.throwBackAt !== undefined && due(s.time, d.throwBackAt)) {
    d.throws = carried(d) + 1;
    d.throwBackAt = d.throws < CARD.throws.carry ? d.throwBackAt + every : undefined;
  }
}

/** The survivors standing at a post (on the line), in post order. */
function onTheLine(s: HordeState): Defender[] {
  return s.posts.flatMap((p) => {
    const d = s.defenders.find((x) => x.id === p.defenderId);
    return d ? [d] : [];
  });
}

/** Who throws (ID-132): a survivor on the line, or an Oil Bomb mortar. */
type Thrower = Pick<Defender, 'id' | 'x' | 'y'>;

/**
 * A throw from one of `throwers` (the throwable slot, Oil Bomb): at the enemy outside the
 * camp, within `range` of a thrower, with the most others within `radius` (ties → nearest
 * the wall, then lowest id), by the thrower nearest it, aimed where it will be in `flight`
 * s. Enemies `skip` holds are neither aimed at nor counted. Undefined with nobody in reach.
 */
function throwAt(
  s: HordeState,
  throwers: readonly Thrower[],
  range: number,
  radius: number,
  flight: number,
  skip?: (e: Enemy) => boolean,
): Grenade | undefined {
  let best: { e: Enemy; by: Thrower; near: number } | undefined;
  // Filed on the first enemy in reach, so a throw with nobody in reach files no one.
  let cells: Map<number, Enemy[]> | undefined;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.inCamp || skip?.(e)) continue;
    let by: Thrower | undefined;
    let byD = Infinity;
    for (const d of throwers) {
      const dist = Math.hypot(e.x - d.x, e.y - d.y);
      if (dist <= range + EPS && dist < byD) [by, byD] = [d, dist];
    }
    if (!by) continue;
    const near = crowdAround((cells ??= crowdCells(s, radius)), e, radius, skip);
    const better =
      !best ||
      near > best.near ||
      (near === best.near && (e.x < best.e.x || (e.x === best.e.x && e.id < best.e.id)));
    if (better) best = { e, by, near };
  }
  if (!best) return undefined;
  const { e, by } = best;
  return {
    by: by.id,
    fromX: by.x,
    fromY: by.y,
    x: e.x + e.vx * flight,
    y: Math.min(FIELD.height, Math.max(0, e.y + e.vy * flight)),
    at: s.time,
    lands: s.time + flight,
    burst: false,
  };
}

/**
 * Oil Bomb (ID-132, PM): two mortars stand just behind the outermost built layer, one at
 * each end of the wall (`CARD.oil.mortar`); none without a built layer. Survivors don't
 * throw it, so it takes no one's hands.
 */
export function mortars(
  s: Pick<HordeState, 'layers'>,
): { id: 'mortar:top' | 'mortar:bottom'; x: number; y: number }[] {
  if (!s.layers.some((l) => l.segments.some((seg) => seg.kind !== null))) return [];
  const { back, end } = CARD.oil.mortar;
  const x = wallFront(s) - WALL.depth - back;
  return [
    { id: 'mortar:top', x, y: end },
    { id: 'mortar:bottom', x, y: FIELD.height - end },
  ];
}

/**
 * Oil Bomb (ID-132): when due, the mortar nearer the thickest group lobs a tar bomb at it,
 * aimed as a Frag Grenade is (`throwAt`) but slower to land; the next comes
 * `CARD.oil.every` s later, from either. With nobody in reach it waits for the next step.
 */
function throwTar(s: HordeState): void {
  if (s.nextTarAt === undefined || !took(s, 'oil-bomb') || !due(s.time, s.nextTarAt)) return;
  const { range, flight } = CARD.oil;
  const radius = hasTech(s, 'wide-slick') ? CARD.oil.radius * TECH_FX.slick : CARD.oil.radius;
  const aim = throwAt(s, mortars(s), range, radius, flight);
  if (!aim) return;
  s.tarBombs.push(aim);
  // Quick Mortars (ID-263) shortens the wait after a throw; the first throw is unchanged.
  s.nextTarAt = s.time + (hasTech(s, 'quick-mortars') ? TECH_FX.oilEvery : CARD.oil.every);
}

/** Each tar bomb landing leaves a slick where it lands (ID-132). */
function landTar(s: HordeState): void {
  for (const b of s.tarBombs) {
    if (b.burst || !due(s.time, b.lands)) continue;
    b.burst = true;
    const slick: Slick = { x: b.x, y: b.y, at: s.time, until: s.time + CARD.oil.seconds };
    // Wide Slick (ID-263) widens it; Napalm Mortar lands it alight with its full life.
    if (hasTech(s, 'wide-slick')) slick.radius = CARD.oil.radius * TECH_FX.slick;
    if (hasTech(s, 'napalm-mortar')) slick.litAt = s.time;
    s.slicks.push(slick);
  }
  s.tarBombs = s.tarBombs.filter((b) => !b.burst);
}

/** Whether some layer has a segment built, standing or not (the wall's outer face exists). */
const hasWall = (s: Pick<HordeState, 'layers'>): boolean =>
  s.layers.some((l) => l.segments.some((seg) => seg.kind !== null));

/**
 * Wall Machine Gun (ID-264): when due, a burst of `CARD.wallGun.burst` rounds from mid-wall on
 * the outermost built layer, at the nearest enemy outside the camp (the focused one if in
 * reach), each round `gap` px behind the last so they arrive in a train. No spread, so no RNG
 * draw; the rounds' damage makes `gunDps` a second. With nobody in reach it waits.
 */
function fireWallGun(s: HordeState): void {
  if (
    s.nextGunAt === undefined ||
    s.gunDps === undefined ||
    !took(s, 'wall-machine-gun') ||
    !due(s.time, s.nextGunAt) ||
    !hasWall(s)
  )
    return;
  const { every, burst, range, gap } = CARD.wallGun;
  const x = wallFront(s) - WALL.depth / 2;
  const y = FIELD.height / 2;
  // The nearest enemy outside the camp (ties to the lowest id); the player's focus doesn't steer it.
  let target: Enemy | undefined;
  let best: number = range;
  for (const e of s.enemies) {
    const d = Math.hypot(e.x - x, e.y - y);
    if (e.hp <= 0 || e.inCamp || d > best || (d === best && target && e.id > target.id)) continue;
    [target, best] = [e, d];
  }
  if (!target) return;
  const aim = leadPoint(x, y, target, TURRET.speed);
  const heading = Math.atan2(aim.y - y, aim.x - x);
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  const distance = Math.hypot(aim.x - x, aim.y - y);
  for (let i = 0; i < burst; i++) {
    s.bullets.push({
      x: x - dx * gap * i,
      y: y - dy * gap * i,
      dx,
      dy,
      speed: TURRET.speed,
      damage: (s.gunDps * every) / burst,
      owner: WALL_GUN,
      fromX: x,
      fromY: y,
      aim: distance,
      left: range + gap * i,
      pierce: 0,
      hit: [],
      tracer: TURRET.tracer,
    });
  }
  s.shots.push({ owner: WALL_GUN, at: s.time + STEP });
  s.nextGunAt = nextShot(s.time, s.nextGunAt, every);
}

/** Shock Net's band (ID-264): the wire band's reach in front of the wall's face; null with no wall. */
export function netBand(s: Pick<HordeState, 'layers'>): { from: number; to: number } | null {
  if (!hasWall(s)) return null;
  const front = wallFront(s);
  return { from: front + CARD.wire.from, to: front + CARD.wire.to };
}

/**
 * Shock Net (ID-264): when due, every enemy in the band that a Flashbang could stun and that
 * is past its last net stuns for `CARD.net.seconds`. It reads the Flashbang's test and writes
 * only `stunnedUntil` and `nettedUntil`, never the daze clock (so no Flashbang immunity). A pulse
 * that nets no one waits for the next step; one that does sets the next `every` s on.
 */
function shockNet(s: HordeState): void {
  if (s.nextNetAt === undefined || !took(s, 'shock-net') || !due(s.time, s.nextNetAt)) return;
  const band = netBand(s);
  if (!band) return;
  const until = s.time + CARD.net.seconds;
  let netted = false;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.inCamp || e.x < band.from - EPS || e.x > band.to + EPS) continue;
    if (!flashable(s, e) || (e.nettedUntil !== undefined && !due(s.time, e.nettedUntil))) continue;
    e.stunnedUntil = Math.max(e.stunnedUntil, until);
    e.nettedUntil = until;
    netted = true;
  }
  if (netted) s.nextNetAt = nextShot(s.time, s.nextNetAt, CARD.net.every);
}

/** Tar Moat's strip (ID-264): the wall's face out `CARD.moat.depth` px; null without the card or a wall. */
export function moatStrip(
  s: Pick<HordeState, 'layers' | 'moat'>,
): { from: number; to: number } | null {
  if (!s.moat || !hasWall(s)) return null;
  const front = wallFront(s);
  return { from: front, to: front + CARD.moat.depth };
}

/** The moat's look and effect now (ID-264): `full`, `lit` (burning) or `gone` (until it refills). */
export const moatPhase = (m: Moat): 'full' | 'lit' | 'gone' =>
  m.refillAt !== undefined ? 'gone' : m.litAt !== undefined ? 'lit' : 'full';

const inStrip = (strip: { from: number; to: number }, e: Enemy): boolean =>
  !e.inCamp && e.x >= strip.from - EPS && e.x <= strip.to + EPS;

/** Sets a full moat alight now (ID-264); a lit or gone one is left as it is. */
function lightMoat(s: Pick<HordeState, 'time' | 'moat'>): void {
  if (s.moat && moatPhase(s.moat) === 'full') s.moat.litAt = s.time;
}

/**
 * Tar Moat (ID-264), once a step: a full moat lights `fuse` s after the first enemy stepped in,
 * or at once from a lit slick or a Molotov fire overlapping it (an Incendiary hit is in
 * `cardHit`); lit, it burns every enemy inside as a lit slick does, for `CARD.oil.burnFor`
 * s, then is gone and refills `refill` s later.
 */
function moatTick(s: HordeState): void {
  const m = s.moat;
  const strip = moatStrip(s);
  if (!m || !strip || !took(s, 'tar-moat')) return;
  const phase = moatPhase(m);
  if (phase === 'gone') {
    if (due(s.time, m.refillAt!)) s.moat = {};
    return;
  }
  if (phase === 'full') {
    if (m.touchedAt === undefined && s.enemies.some((e) => e.hp > 0 && inStrip(strip, e))) {
      m.touchedAt = s.time;
    }
    const slick = s.slicks.some(
      (k) =>
        slickLit(k) &&
        !due(s.time, k.until) &&
        k.x + slickRadius(k) >= strip.from &&
        k.x - slickRadius(k) <= strip.to,
    );
    const reach = CARD.molotov.radius;
    const fire = s.fires.some((f) => f.x + reach >= strip.from && f.x - reach <= strip.to);
    if (slick || fire || (m.touchedAt !== undefined && due(s.time, m.touchedAt + CARD.moat.fuse))) {
      lightMoat(s);
    }
    if (moatPhase(m) === 'full') return;
  }
  if (due(s.time, m.litAt! + CARD.oil.burnFor)) {
    m.refillAt = s.time + CARD.moat.refill;
    return;
  }
  const hit = CARD.moat.burn * shamblerHp(s) * STEP;
  for (const e of s.enemies) {
    if (e.hp <= 0 || !inStrip(strip, e)) continue;
    const dmg = taken(s, e, hit);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/** Whether Tar Moat slows `e` now (ID-264): the moat is full or lit and `e` stands in it. */
const moatSlows = (s: Pick<HordeState, 'layers' | 'moat'>, e: Enemy): boolean => {
  const strip = moatStrip(s);
  return strip !== null && moatPhase(s.moat!) !== 'gone' && inStrip(strip, e);
};

/** The slicks `e` stands in (ID-132): outside the camp only; slicks can overlap. */
export function slicksUnder(s: Pick<HordeState, 'slicks' | 'time'>, e: Enemy): Slick[] {
  if (e.inCamp) return [];
  return s.slicks.filter(
    (k) => !due(s.time, k.until) && Math.hypot(e.x - k.x, e.y - k.y) <= slickRadius(k) + EPS,
  );
}

/** Whether `k` is alight now (ID-132). */
export const slickLit = (k: Slick): boolean => k.litAt !== undefined;

/**
 * Sets an unlit slick alight now (ID-132: an Incendiary Rounds hit inside it; ID-181: a
 * Molotov's fire overlapping it): it burns until it burns out `burnFor` s later, or sooner
 * if its tar was due to dry up first. A lit slick is left as it is.
 */
function lightSlick(s: Pick<HordeState, 'time'>, k: Slick): void {
  if (slickLit(k)) return;
  k.litAt = s.time;
  k.until = Math.min(k.until, s.time + CARD.oil.burnFor);
}

/** An Oil Bomb burn's damage a second (ID-132): its share of this wave's Shambler HP. */
export const slickDps = (s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale'>): number =>
  CARD.oil.burn * shamblerHp(s);

/**
 * A thrown Flashbang or Molotov landing (ID-139): a Flashbang stuns (no moving, no
 * attacking) every enemy within its radius it can stun (`flashable`) for its `seconds`, with
 * a white pop; a Molotov lights a fire burning for its `seconds`.
 */
function landItem(s: HordeState, g: Grenade, item: Exclude<Throwable, 'frag'>): void {
  const seconds = g.seconds ?? CARD[item].seconds[0]!;
  if (item === 'canister') {
    // ID-286: a cloud, never a stun or a fire.
    (s.clouds ??= []).push({
      x: g.x,
      y: g.y,
      at: s.time,
      until: s.time + seconds,
      share: CARD.canister.share * (g.dmg ?? 1),
      burst: g.burstDmg ?? CARD.canister.burst[0]!,
    });
    return;
  }
  if (item === 'molotov') {
    s.fires.push({
      x: g.x,
      y: g.y,
      at: s.time,
      until: s.time + seconds,
      ...(g.dmg !== undefined ? { factor: g.dmg } : {}),
    });
    return;
  }
  const reach = g.reach ?? CARD.flashbang.radius;
  s.blasts.push({
    skill: 'flashbang',
    x: g.x,
    y: g.y,
    at: s.time,
    ...(g.reach !== undefined ? { radius: g.reach } : {}),
  });
  for (const e of s.enemies) {
    if (e.hp <= 0 || !flashable(s, e)) continue;
    if (Math.hypot(e.x - g.x, e.y - g.y) > reach + EPS) continue;
    e.dazedUntil = s.time + seconds;
    e.stunnedUntil = Math.max(e.stunnedUntil, e.dazedUntil);
  }
}

/**
 * Each Frag Grenade landing bursts for `fragDamage` (a share of this wave's Shambler HP,
 * ID-124; armour doesn't reduce it) on every enemy within its reach; a Flashbang or Molotov
 * lands as `landItem` says.
 */
function blowFrags(s: HordeState): void {
  // A landed Flashbang or Molotov is gone: its blast or fire takes over (ID-139).
  s.grenades = s.grenades.filter(
    (g) => (g.item === undefined || !g.burst) && s.time - g.lands < CARD.frag.flash,
  );
  const hp = shamblerHp(s);
  for (const g of s.grenades) {
    if (g.burst || !due(s.time, g.lands)) continue;
    g.burst = true;
    if (g.item !== undefined) {
      landItem(s, g, g.item);
      continue;
    }
    // The burst and reach are the ones it was thrown with (ID-284).
    const damage = CARD.frag.share * (g.dmg ?? 1) * hp;
    const reach = g.reach ?? CARD.frag.radius;
    for (const e of s.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - g.x, e.y - g.y) <= reach + EPS) {
        const dmg = taken(s, e, damage);
        popOn(s, e, dmg);
        e.hp = Math.max(0, e.hp - dmg);
      }
    }
  }
}

/**
 * The trait and role-affix marks a bullet from gun `h` carries (ID-101, ID-135; `TRAIT`,
 * `GUN_ROLES`); `crit`: whether the shot crits (a Sniper rifle's crit ignores armour).
 */
function traitsOf(
  h: Held,
  crit: boolean,
): Pick<Bullet, 'ap' | 'close' | 'heavy' | 'knock' | 'near'> {
  const heavy = affixShare(h, 'bossDamage');
  const withHeavy = heavy > 0 ? { heavy } : {};
  switch (baseOf(h)) {
    case 'smg':
      return { close: TRAIT.close.bonus + affixShare(h, 'closeDamage') };
    case 'shotgun':
    case 'cartridge':
      return { knock: TRAIT.knock.shotgun, near: true };
    case 'sniper':
      return crit ? { ap: true, ...withHeavy } : withHeavy;
    case 'handcannon':
      return { knock: TRAIT.knock.hand, ...withHeavy };
    default:
      return {};
  }
}

/** The Sniper rifle's pierce chance (ID-135): 1 more enemy on `TRAIT.sniper.pierce` of its shots. */
const sniperPierce = (h: Held, rng: Rng): number =>
  baseOf(h) === 'sniper' && chance(rng, TRAIT.sniper.pierce) ? 1 : 0;

function fire(s: HordeState, rng: Rng): void {
  s.strikes = s.strikes.filter((k) => s.time - k.at < STRIKE_FLASH);
  s.shots = s.shots.filter((k) => s.time - k.at < MUZZLE_FLASH);
  s.impacts = s.impacts.filter((k) => s.time - k.at < IMPACT_FLASH);
  if (s.arcs) s.arcs = s.arcs.filter((k) => s.time - k.at < ARC_FLASH);
  s.spits = s.spits.filter((k) => s.time - k.at < SPEWER.splash);
  s.bursts = s.bursts.filter((k) => s.time - k.at < SWOLLEN.burst);
  s.pops = s.pops.filter((k) => s.time - k.at < DAMAGE_POP.keep);
  s.feats = s.feats.filter((k) => s.time - k.at < FEAT_KEEP);
  // Kept for the throttle's window; the view shows each for `keep` s only.
  s.saves = s.saves.filter((k) => s.time - k.at < SAVE_CUE.gap);
  for (const post of s.posts) {
    const defender = s.defenders.find((d) => d.id === post.defenderId);
    if (!defender) continue;
    reload(s, defender);
    if (!due(s.time, defender.nextShotAt)) continue;
    const use = choose(s, defender, post);
    if (!use) continue;
    const { slot, target } = use;
    const id = defender.loadout[slot]!;
    const weapon = weaponOf(id);
    const gun = isGun(id);
    // Any weapon can crit with the level's crit (ID-146). Crits roll only when the chance is
    // above 0, so a level-1 defender without it (or a Gunner's handling) leaves the RNG alone.
    // A gun adds its own crit (ID-101, ID-135): its trait (the Assault Rifle's, the LMG's, the
    // Sniper rifle's), a crit or crit damage affix.
    // Aim for the Head and Hollow Points (ID-130) add theirs on any weapon.
    const crit = critChance(defender, gun, id) + (gun ? gunCrit(id) : 0) + cardCrit(s);
    const critHit = crit > 0 && chance(rng, crit);
    const ownCrit =
      CRIT_DAMAGE + gunCritDamage(id) + cardCritDamage(s) + critDamageOf(defender, id);
    const critTimes = critHit ? ownCrit : 1;
    // A near-ceiling crit's number is orange (ID-262).
    // A hair under, so a sum that is exactly the line in decimals never misses it by rounding.
    const top = critHit && critTimes >= TOP_CRIT - 1e-9;
    const plain = weapon.damage * s.mods.damage * boost(s, 'damage') * damageFactor(defender, id);
    const hit = plain * critTimes;
    // Hand-loads (ID-284): the first round of a magazine always crits, at `TOP_CRIT` or the
    // survivor's own crit multiplier when higher. The roll above is drawn as ever; a pellet-0
    // override carries the result, so no draw is added or skipped.
    const handLoad = gun && hasTech(s, 'hand-loads') && defender.hand?.[slot] === undefined;
    if (handLoad) (defender.hand ??= {})[slot] = 0;
    if (gun) {
      const traits = { ...traitsOf(id, critHit), shot: s.time };
      const close = traits.close ?? 0;
      launch(s, rng, {
        owner: defender.id,
        x: use.x,
        y: use.y,
        target,
        speed: gunOf(id).speed,
        spread: spreadOf(defender, id) * (s.mods.spread ?? 1),
        range: gunRange(s, defender.walking ? { kind: 'ground' } : post, id),
        damage: hit,
        pierce: pierceOf(id) + extraPierce(s, rng) + sniperPierce(id, rng),
        pellets: gunOf(id).pellets,
        tracer: gunOf(id).tracer,
        ...(critHit ? { crit: true as const } : {}),
        ...(top ? { top: true as const } : {}),
        ...(handLoad
          ? {
              first: {
                damage: plain * Math.max(TOP_CRIT, ownCrit),
                crit: true as const,
                top: true as const,
                ...(traitsOf(id, true).ap ? { ap: true as const } : {}),
              },
            }
          : {}),
        ...(s.mode !== undefined && !s.noTraits && classOf(id) !== null
          ? { cls: classOf(id)! }
          : {}),
        ...traits,
        ...(close > 0 ? { close } : {}),
      });
    } else {
      const dmg = taken(s, target, hit);
      popOn(s, target, dmg, critHit, null, top);
      target.hp -= dmg;
      s.strikes.push({ x: target.x, y: target.y, at: s.time, owner: defender.id });
    }
    // Butcher's Hunger counts the blade or tool kill of this strike.
    const kills = !gun && target.hp <= 0 ? 1 : 0;
    for (let k = 0; k < kills; k++) s.feats.push({ kind: 'kill', by: defender.id, at: s.time });
    if (kills > 0 && perkOn(s, 'butchers-hunger')) hunger(s, defender, kills);
    const rate =
      s.mods.fireRate *
      cardFireRate(s) *
      boost(s, 'fireRate') *
      engineerBuff(s, defender) *
      fireRateFactor(defender, id) *
      (gun ? perkFactor(s, 'steady-fire', PERK.steadyFire) : 1);
    defender.nextShotAt = nextShot(s.time, defender.nextShotAt, burstWait(defender, weapon) / rate);
    // Scavenged Ammo (ID-132): a shot may use no round, rolled only while the card is held.
    const saved = gun && took(s, 'scavenged-ammo') && chance(rng, scavengeOf(s));
    if (saved) savedRound(s, defender.id);
    if (gun && !saved) defender.ammo[slot] -= 1;
    if (gun && gunOf(id).shells) {
      // Shell by shell (ID-135): the next shell starts once this shot's cooldown is over.
      defender.reloadedAt[slot] = defender.nextShotAt + shellIn(s, defender, id);
    } else if (gun && !saved && defender.ammo[slot] === 0) {
      defender.reloadedAt[slot] = s.time + reloadIn(s, defender, id);
      defender.burst = 0;
    }
  }
}

/**
 * Design §7: each turret that can fire and has a target draws `TURRET.draw` charge per
 * second, and shoots a bullet when due; each shot wears it. Below `slowBelow` condition it fires
 * slower, down to half speed. The bank never goes below 0.
 */
function fireTurrets(s: HordeState, rng: Rng): void {
  // In id order, so when the bank runs dry the lower ids get the last charge.
  for (const t of s.turrets) {
    if (turretState(s, t) !== 'lit') continue;
    const range = TURRET.range * TURRET_RANGE[t.mount];
    const target = targetFrom(s, t.x, t.y, range);
    if (!target) continue;
    if (!freePower(s)) s.energy = Math.max(0, s.energy - TURRET.draw * drawFactor(s) * STEP);
    if (!due(s.time, t.nextShotAt)) continue;
    const buff = turretBuff(s, t);
    launch(s, rng, {
      owner: `turret:${t.id}`,
      x: t.x,
      y: t.y,
      target,
      speed: TURRET.speed,
      spread: TURRET.spread,
      range,
      damage:
        TURRET.damage *
        buff *
        boost(s, 'damage') *
        perkFactor(s, 'overclock', PERK.overclock.damage),
      pierce: 0,
      pellets: 1,
      tracer: TURRET.tracer,
    });
    const slow = Math.min(1, 0.5 + (0.5 * t.condition) / TURRET.slowBelow);
    t.nextShotAt = nextShot(
      s.time,
      t.nextShotAt,
      TURRET.fireInterval / (buff * slow * boost(s, 'fireRate')),
    );
    wear(t, TURRET.shotWear);
  }
}

/**
 * Turret charge-draw factor from Overclock and Power Saver (design §5); they multiply.
 * Overclock's extra draw is its cost and stays at its level-1 size.
 */
export function drawFactor(s: PerkView): number {
  return (
    (perkOn(s, 'overclock') ? PERK.overclock.draw : 1) *
    perkFactor(s, 'power-saver', PERK.powerSaver)
  );
}

/**
 * Butcher's Hunger (design §5): `kills` × `PERK.butcherHeal` HP to the damaged standing
 * segment nearest `d` (ties → the earlier layer, then the lower row), up to its max.
 */
function hunger(s: HordeState, d: Defender, kills: number): void {
  let best: Segment | undefined;
  let bestDist = Infinity;
  for (const l of s.layers) {
    for (const seg of l.segments) {
      if (seg.hp <= 0 || seg.hp >= seg.maxHp) continue;
      const dist = Math.hypot(l.x - d.x, (seg.index + 0.5) * SEGMENT_HEIGHT - d.y);
      if (dist < bestDist - EPS) {
        best = seg;
        bestDist = dist;
      }
    }
  }
  const heal = PERK.butcherHeal * perkScale(s, 'butchers-hunger') * kills;
  if (best) best.hp = Math.min(best.maxHp, best.hp + heal);
}

/**
 * Design §7: each standing Engineer restores `TURRET.engineerRepair` condition/s (Tech
 * and title scale it) to the most worn turret within their tool's reach (ties → lower
 * id). A jammed turret waits for build mode.
 */
function repairTurrets(s: HordeState): void {
  for (const d of s.defenders) {
    if (d.walking || professionOf(d.loadout) !== 'engineer') continue;
    let worst: Turret | undefined;
    for (const t of s.turrets) {
      if (t.condition <= 0 || t.condition >= MAX_CONDITION) continue;
      if (!engineersNear(s, t).includes(d)) continue;
      if (!worst || t.condition < worst.condition) worst = t;
    }
    if (worst) {
      const gain = TURRET.engineerRepair * STEP;
      worst.condition = Math.min(MAX_CONDITION, worst.condition + gain);
    }
  }
}

/**
 * Design §6: each standing Engineer restores HP to the most damaged standing segment
 * (lowest HP share; ties → lower row) of its post's layer, within one row of the post.
 * Broken segments wait for build mode.
 */
function repair(s: HordeState): void {
  for (const d of s.defenders) {
    if (d.walking || professionOf(d.loadout) !== 'engineer') continue;
    const w = toolOf(d.loadout.secondary!);
    const post = s.posts[d.postId]!;
    const layer = s.layers.find((l) => l.column === post.column);
    let worst: Segment | undefined;
    for (const seg of layer?.segments ?? []) {
      if (Math.abs(seg.index - post.row) > 1 || seg.hp <= 0 || seg.hp >= seg.maxHp) continue;
      if (!worst || seg.hp / seg.maxHp < worst.hp / worst.maxHp) worst = seg;
    }
    if (worst) worst.hp = Math.min(worst.maxHp, worst.hp + w.repair * STEP);
  }
}

/**
 * A Mechanic on the field (ID-149): every standing segment of the wall regains its share of
 * max HP a second (the highest-level Mechanic's; two never stack). Broken segments wait.
 */
function mend(s: HordeState): void {
  const rate = fieldBonus(s.defenders, 'wallRepair');
  if (rate === 0) return;
  for (const layer of s.layers) {
    for (const seg of layer.segments) {
      if (seg.hp <= 0 || seg.hp >= seg.maxHp) continue;
      seg.hp = Math.min(seg.maxHp, seg.hp + rate * seg.maxHp * STEP);
    }
  }
}

/**
 * A Chef on the field (ID-149): every survivor on the field has the highest-level Chef's
 * extra max HP (whole HP; two never stack), only while that Chef is there. Gaining it adds
 * the HP too; losing it takes the max back down, HP no higher than it.
 */
export function feed(s: Pick<HordeState, 'defenders'>): void {
  const extra = fieldMaxHp(s.defenders);
  for (const d of s.defenders) {
    const delta = extra - (d.fed ?? 0);
    if (delta === 0) continue;
    d.maxHp += delta;
    d.hp = delta > 0 ? d.hp + delta : Math.min(d.hp, d.maxHp);
    if (extra === 0) delete d.fed;
    else d.fed = extra;
  }
}

/**
 * A Construction worker on the field (ID-149): every wall segment has the highest-level
 * one's share more max HP (whole HP; two never stack), only while they are there. Gaining it
 * adds the HP to a standing segment (a broken one stays broken); losing it takes the max
 * back down, HP no higher than it.
 */
export function fortify(s: Pick<HordeState, 'defenders' | 'layers'>): void {
  const share = fieldBonus(s.defenders, 'wallHp');
  for (const layer of s.layers) {
    for (const seg of layer.segments) {
      if (seg.kind === null) continue;
      const base = seg.maxHp - (seg.built ?? 0);
      const extra = Math.round(base * share);
      const delta = extra - (seg.built ?? 0);
      if (delta === 0) continue;
      seg.maxHp += delta;
      seg.hp = seg.hp <= 0 ? 0 : delta > 0 ? seg.hp + delta : Math.min(seg.hp, seg.maxHp);
      if (extra === 0) delete seg.built;
      else seg.built = extra;
    }
  }
}

/**
 * A Paramedic on the field (ID-149): each survivor on the field recovers the highest-level
 * one's share of max HP a second, up to max (two never stack; always under First Aid Kits'
 * first level).
 */
function heal(s: HordeState): void {
  const rate = fieldBonus(s.defenders, 'squadHeal');
  if (rate === 0) return;
  for (const d of s.defenders) d.hp = Math.min(d.maxHp, d.hp + rate * d.maxHp * STEP);
}

/** Whether Incendiary Rounds still has `e` alight. */
export const burning = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.burnUntil !== undefined && e.burnUntil > 0 && !due(s.time, e.burnUntil);

/**
 * Momentum (ID-245): a counted kill (every enemy `removeDead` pays for). A boss or mini-boss
 * gives each survivor a throw back; every `CARD.momentum.kills` kills reload every gun.
 */
function streakKill(s: HordeState, e: Enemy): void {
  if (e.horror) throwBack(s);
  s.streak = (s.streak ?? 0) + 1;
  if (s.streak < CARD.momentum.kills) return;
  s.streak -= CARD.momentum.kills;
  reloadAll(s);
  s.reloadedAllAt = s.time;
}

/**
 * The XP enemy `e`'s kill pays (ID-238): its kind's. In a themed horde a wave enemy pays the
 * theme's `ThemeScale.xp` times that, so the horde's total matches the plain horde's; the
 * fraction owed carries to the next kill (`xpCarry`), so the fight's XP stays whole. A boss,
 * a mini-boss and a test's own enemy (no wave) pay as ever.
 */
function killXp(s: HordeState, e: Enemy): number {
  const base = ENEMIES[e.kind].xp;
  if (!s.theme || e.horror || e.elite || e.wave === undefined) return base;
  const owed =
    base *
      themeScale(s.theme, s.hordeNumber, s.harder === true && swarmWave(s.hordeNumber, e.wave)).xp +
    (s.xpCarry ?? 0);
  const whole = Math.floor(owed + 1e-9);
  s.xpCarry = owed - whole;
  return whole;
}

/**
 * Pays XP and cash for every enemy at 0 HP, counts the mutants among them (ID-025), and
 * takes it off the field.
 */
export function removeDead(s: HordeState): void {
  for (const e of s.enemies) {
    if (e.hp > 0) continue;
    s.xp += killXp(s, e);
    s.cash += ENEMIES[e.kind].cash * perkFactor(s, 'scavengers-eye', PERK.cash) * s.cashRate;
    if (MUTANTS.includes(e.kind)) s.mutantKills += 1;
    if (e.id === s.focusId) s.focusId = null;
    if (took(s, 'momentum')) streakKill(s, e);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
}

/** How many times as hard each skill use works this fight (ID-100): 1 unless picked alone. */
export const skillPower = (s: Pick<HordeState, 'freeSkills'>): number => s.freeSkills?.power ?? 1;

/**
 * This wave's Shambler HP, on the fight's HP curve: what the skills and cards that keep up
 * with the hordes deal a share of (ID-114, ID-124).
 */
export const shamblerHp = (s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale'>): number =>
  enemyHp('shambler', s.hordeNumber, s.wave, s.hpScale);

/**
 * A Molotov fire's damage a second (ID-114, ID-139): `CARD.molotov.burn` of this wave's
 * Shambler HP, so it keeps up with enemy HP as hordes go up.
 */
export const fireDps = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'tech' | 'taken'>,
): number => mkTimes(s, 'molotov', TECH_FX.mk.fire, CARD.molotov.burn) * shamblerHp(s);

/** Whether `e` stands in a Molotov's fire (ID-139): outside the camp only. */
export const inFire = (s: Pick<HordeState, 'fires'>, e: Enemy): boolean =>
  !e.inCamp && s.fires.some((f) => Math.hypot(e.x - f.x, e.y - f.y) <= CARD.molotov.radius + EPS);

/** An Incendiary Rounds burn's damage a second at the card's level (ID-124): its share of this wave's Shambler HP. */
export const burnDpsOf = (
  s: Parameters<typeof cardLevel>[0] &
    Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'tech'>,
): number =>
  mkTimes(
    s,
    'incendiary-rounds',
    TECH_FX.mk.burn,
    atLevel(s, 'incendiary-rounds', CARD.burn.share),
  ) * shamblerHp(s);

/** A Toxin Rounds poison's damage a second at the card's level (ID-285): its share of this wave's Shambler HP. */
export const toxDpsOf = (
  s: Parameters<typeof cardLevel>[0] &
    Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'tech'>,
): number =>
  mkTimes(s, 'toxin-rounds', TECH_FX.mk.toxin, atLevel(s, 'toxin-rounds', CARD.toxin.share)) *
  shamblerHp(s);

/** What an enemy poisoned by Toxin Rounds bursts for when it dies (ID-285): `CARD.toxin.burst` of this wave's Shambler HP. */
export const toxBurstOf = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'tech' | 'taken'>,
): number => mkTimes(s, 'toxin-rounds', TECH_FX.mk.toxinBurst, CARD.toxin.burst) * shamblerHp(s);

/** Whether Toxin Rounds' poison still runs in `e` (ID-285): the same check ticks it and lets it burst. */
export const poisoned = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.toxUntil !== undefined && !due(s.time, e.toxUntil);

/**
 * Toxin Rounds (ID-285): every poisoned enemy loses its `toxDps` a second, armour ignored, a
 * steady loss like a burn's (no white hit flash).
 */
function toxin(s: HordeState): void {
  for (const e of s.enemies) {
    if (e.hp <= 0 || !poisoned(s, e)) continue;
    const dmg = taken(s, e, (e.toxDps ?? 0) * STEP);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/**
 * Toxin Rounds (ID-285): each enemy at 0 HP that was still poisoned and carries a burst (a
 * snapshot taken before any burst lands, so one a burst kills does not burst in turn) bursts
 * for its `toxBurst` on every living enemy within `CARD.toxin.radius`, armour ignored, and
 * poisons them with its own `toxDps` but no burst: it never chains. Runs before `removeDead`,
 * so a death from any cause counts; a Swollen's blast takes it off the field elsewhere, with no burst.
 */
function toxicBursts(s: HordeState): void {
  const dying = s.enemies.filter((e) => e.hp <= 0 && e.toxBurst !== undefined && poisoned(s, e));
  for (const d of dying) {
    s.blasts.push({ skill: 'toxin', x: d.x, y: d.y, at: s.time, radius: CARD.toxin.radius });
    for (const e of s.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - d.x, e.y - d.y) > CARD.toxin.radius + EPS) continue;
      const dmg = taken(s, e, d.toxBurst!);
      popOn(s, e, dmg);
      e.hp = Math.max(0, e.hp - dmg);
      // The spread poison carries no burst; one already poisoned keeps its own burst and the
      // stronger of the two rates (a level-up between the hits never lowers it).
      if (!poisoned(s, e)) e.toxBurst = undefined;
      e.toxDps = poisoned(s, e) ? Math.max(e.toxDps ?? 0, d.toxDps ?? 0) : d.toxDps;
      e.toxUntil = s.time + CARD.toxin.seconds;
    }
  }
}

/** A Toxin Canister's explosion as a share of a Shambler's HP at the card's level and Mk (ID-286). */
export const gasBurstOf = (
  s: Parameters<typeof cardLevel>[0] & Pick<HordeState, 'tech' | 'taken'>,
): number =>
  mkTimes(
    s,
    'toxin-canister',
    TECH_FX.mk.gasBurst,
    atLevel(s, 'toxin-canister', CARD.canister.burst),
  );

/** Whether `e` stands in cloud `c` (ID-286): the drawn circle is the hit circle, edge included. */
const inOne = (c: Cloud, e: Enemy): boolean =>
  Math.hypot(e.x - c.x, e.y - c.y) <= CARD.canister.radius + EPS;

/** Whether `e` stands in any Toxin Canister cloud (ID-286). */
export const inCloud = (s: Pick<HordeState, 'clouds'>, e: Enemy): boolean =>
  s.clouds !== undefined && s.clouds.some((c) => inOne(c, e));

/**
 * Toxin Canister (ID-286), once a step, after the moat so a slick or moat lit this step counts:
 * 1. Clouds past their `until` go, so one lit by a hit in its last step never explodes.
 * 2. Fire sets a cloud off: a Molotov fire, a lit slick or a lit moat overlapping it (an
 *    Incendiary hit marked it in `cardHit`). Nothing else does: no explosion lights another.
 * 3. A lit cloud bursts once for its `burst` on every living enemy within its radius, in or out
 *    of the camp, armour ignored as a Frag's blast is, and is used up (a white flash, not a burn).
 * 4. The clouds left tick: an enemy inside loses the strongest `share` of a Shambler's HP a
 *    second once (clouds never stack), armour ignored, counted in `burnt` as a fire's is.
 * No RNG is drawn.
 */
function gas(s: HordeState): void {
  if (!s.clouds) return;
  s.clouds = s.clouds.filter((c) => !due(s.time, c.until));
  if (s.clouds.length === 0) return;
  const reach = CARD.canister.radius;
  const strip = s.moat && took(s, 'tar-moat') ? moatStrip(s) : null;
  const moatLit = s.moat !== undefined && strip !== null && moatPhase(s.moat) === 'lit';
  for (const c of s.clouds) {
    if (c.litAt !== undefined) continue;
    const fire = s.fires.some(
      (f) => Math.hypot(c.x - f.x, c.y - f.y) <= reach + CARD.molotov.radius + EPS,
    );
    const slick = s.slicks.some(
      (k) => slickLit(k) && Math.hypot(c.x - k.x, c.y - k.y) <= reach + slickRadius(k) + EPS,
    );
    const moat = moatLit && c.x + reach >= strip.from - EPS && c.x - reach <= strip.to + EPS;
    if (fire || slick || moat) c.litAt = s.time;
  }
  const hp = shamblerHp(s);
  const lit = s.clouds.filter((c) => c.litAt !== undefined);
  s.clouds = s.clouds.filter((c) => c.litAt === undefined);
  for (const c of lit) {
    s.blasts.push({ skill: 'canister', x: c.x, y: c.y, at: s.time, radius: reach });
    for (const e of s.enemies) {
      if (e.hp <= 0 || !inOne(c, e)) continue;
      const dmg = taken(s, e, c.burst * hp);
      popOn(s, e, dmg);
      e.hp = Math.max(0, e.hp - dmg);
    }
  }
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    let share = 0;
    for (const c of s.clouds) if (c.share > share && inOne(c, e)) share = c.share;
    if (share === 0) continue;
    const dmg = taken(s, e, share * hp * STEP);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/** A Frag Grenade's burst (ID-124): `CARD.frag.share` of this wave's Shambler HP. */
export const fragDamage = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'tech' | 'taken'>,
): number => mkTimes(s, 'frag-grenades', TECH_FX.mk.frag, CARD.frag.share) * shamblerHp(s);

/** Whether a flashbang still holds `e` (fight time, so it waits out picks too). */
export const stunned = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  !due(s.time, e.stunnedUntil);

/** Whether a flashbang's daze still holds `e` (ID-107): the view's ring of stars. */
export const dazed = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.dazedUntil !== undefined && !due(s.time, e.dazedUntil);

/**
 * An airstrike bomb's hit (ID-139): `SKILLS.airstrike.share` of this wave's Shambler HP, so it
 * keeps up with the hordes as Molotov's fires (ID-114) and Frag Grenades (ID-124) do, at the
 * skill's power (ID-100).
 */
export const bombDamage = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'freeSkills'>,
): number => SKILLS.airstrike.share * shamblerHp(s) * skillPower(s);

/**
 * Design §4, ID-041: each airstrike bomb that lands hits every enemy within its radius at
 * once for `bombDamage`, and flashes.
 */
function land(s: HordeState): void {
  const landed = s.incoming.filter((i) => due(s.time, i.at));
  if (landed.length === 0) return;
  s.incoming = s.incoming.filter((i) => !due(s.time, i.at));
  const damage = bombDamage(s);
  for (const i of landed) {
    s.blasts.push({ skill: 'airstrike', x: i.x, y: i.y, at: s.time });
    for (const e of s.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - i.x, e.y - i.y) > SKILLS.airstrike.radius + EPS) continue;
      const dmg = taken(s, e, damage);
      popOn(s, e, dmg);
      e.hp = Math.max(0, e.hp - dmg);
    }
  }
}

/**
 * Design §4, as built ID-019: each molotov fire burns every enemy inside it at `fireDps`
 * (ID-114) until it goes out; the flash of a skill fades after `SKILL_FLASH`. Design §8: an enemy set
 * alight by Incendiary Rounds burns at the rate the hit that lit it gave (`burnDps`).
 */
function burn(s: HordeState): void {
  for (const e of s.enemies) {
    if (!burning(s, e)) continue;
    const dps = e.burnDps ?? CARD.burn.share[CARD_MAX_LEVEL - 1]! * shamblerHp(s);
    const dmg = taken(s, e, dps * STEP);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
  s.fires = s.fires.filter((f) => !due(s.time, f.until));
  s.blasts = s.blasts.filter(
    (b) => s.time - b.at < (b.skill === 'ignite' ? IGNITE_FLASH : SKILL_FLASH),
  );
  // Oil Bomb (ID-132): a lit slick burns everyone inside until it burns out.
  s.slicks = s.slicks.filter((k) => !due(s.time, k.until));
  // A Molotov's fire overlapping an unlit slick sets it alight (ID-181), whichever landed
  // first; it then burns as one lit by Incendiary Rounds does.
  if (s.fires.length > 0) {
    for (const k of s.slicks) {
      const reach = slickRadius(k) + CARD.molotov.radius + EPS;
      if (s.fires.some((f) => Math.hypot(k.x - f.x, k.y - f.y) <= reach)) lightSlick(s, k);
    }
  }
  const slickHit = slickDps(s) * STEP;
  // With no lit slick (the card not held, most steps), no enemy is looked at.
  for (const e of s.slicks.some(slickLit) ? s.enemies : []) {
    // Overlapping lit slicks burn as one fire.
    if (e.hp <= 0 || !slicksUnder(s, e).some(slickLit)) continue;
    const dmg = taken(s, e, slickHit);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
  const fireBase = shamblerHp(s);
  for (const f of s.fires) {
    // Each fire burns at the Mk it was thrown with (ID-284).
    const fireHit = CARD.molotov.burn * (f.factor ?? 1) * fireBase * STEP;
    for (const e of s.enemies) {
      if (Math.hypot(e.x - f.x, e.y - f.y) <= CARD.molotov.radius + EPS) {
        const dmg = taken(s, e, fireHit);
        popOn(s, e, dmg);
        e.hp = Math.max(0, e.hp - dmg);
        e.burnt = (e.burnt ?? 0) + dmg;
      }
    }
  }
}

const segmentAt = (y: number): number =>
  Math.min(SEGMENTS - 1, Math.max(0, Math.floor(y / SEGMENT_HEIGHT)));

/**
 * Where an enemy stops: the standing segment in front of it on the nearest layer
 * not yet crossed, else (through gaps) the camp. Walls ignore the enemy's radius.
 */
function stopLine(
  s: HordeState,
  e: Enemy,
): { x: number; segment: Segment | null; layer: Layer | null } {
  // Only layers not yet crossed: a segment patched up behind an enemy never pulls it back.
  // The outermost such layer standing in its row wins (equal x → the earlier layer); one
  // pass, no sorted copy per enemy per step (ID-142).
  const row = segmentAt(e.y);
  let best: { segment: Segment; layer: Layer } | null = null;
  for (const layer of s.layers) {
    if (!(layer.x + WALL.depth <= e.x) || (best && layer.x <= best.layer.x)) continue;
    const segment = layer.segments[row];
    if (segment && segment.hp > 0) best = { segment, layer };
  }
  if (best) return { x: best.layer.x + WALL.depth, segment: best.segment, layer: best.layer };
  return { x: CAMP.x, segment: null, layer: null };
}

/** The broken segment of `layer` whose centre is nearest `y` (ties → lower index). */
function nearestGap(layer: Layer, y: number): Segment | null {
  let best: Segment | null = null;
  let bestD = Infinity;
  for (const seg of layer.segments) {
    const d = Math.abs((seg.index + 0.5) * SEGMENT_HEIGHT - y);
    if (seg.hp <= 0 && d < bestD) {
      best = seg;
      bestD = d;
    }
  }
  return best;
}

/** An enemy sliding toward a gap: where it started this step and the gap centre it heads for. */
type Slide = { fromY: number; toY: number };
/** This step's moves, by enemy id: slides toward a gap, and enemies in the camp within reach of a defender. */
type Moves = { sliding: Map<number, Slide>; reached: Map<number, Defender> };

/** The defender in the fight nearest `e` (ties → lower index), standing or walking. */
function nearestDefender(s: HordeState, e: Enemy): Defender | undefined {
  let best: Defender | undefined;
  let bestD = Infinity;
  for (const d of s.defenders) {
    const dist = Math.hypot(d.x - e.x, d.y - e.y);
    if (dist < bestD) {
      best = d;
      bestD = dist;
    }
  }
  return best;
}

/**
 * Design §4: an enemy inside the camp walks straight to the nearest defender (walls
 * don't stop it from the camp side) and stops within reach; with no defender left it
 * walks to the camp line and waits.
 */
function hunt(s: HordeState, e: Enemy, speed: number, reached: Map<number, Defender>): void {
  const target = nearestDefender(s, e);
  if (!target) {
    if (e.x > CAMP.x) e.x = Math.max(CAMP.x, e.x - speed);
    return;
  }
  const dist = Math.hypot(target.x - e.x, target.y - e.y);
  const reach = radiusOf(e) + ENEMY_RADIUS;
  const stride = Math.min(speed, dist - reach);
  if (stride > 0) {
    e.x += ((target.x - e.x) / dist) * stride;
    e.y += ((target.y - e.y) / dist) * stride;
  }
  if (dist - Math.max(0, stride) <= reach + EPS) reached.set(e.id, target);
}

/** How far short of its stop line `e` halts: a Spewer at `SPEWER.stop`, the rest at it. */
const standOff = (e: Enemy): number => (e.kind === 'spewer' ? SPEWER.stop : 0);

/**
 * The living Screamers filed by where they stand (ID-329), in cells a Screamer's reach wide,
 * so an enemy looks only at those in its own and the next cells, not at every one. A Screamer
 * moves on its own turn in `move`; `refile` puts it in its new cell before the next enemy looks.
 */
interface Screamers {
  cells: Map<number, Enemy[]>;
  keyOf: Map<Enemy, number>;
}

/** A hair wider than a Screamer's reach, so one in reach is never two cells away. */
const SCREAM_CELL = SCREAMER.radius + 2 * EPS;
/** The cells `screamed` looks in: its own, then the eight around it. */
const SCREAM_ORDER: readonly (readonly [number, number])[] = [
  [0, 0],
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];
/** A cell's key; one two far cells share only adds candidates. */
const screamKey = (cx: number, cy: number): number => cx * 65536 + cy;
const screamCell = (e: Enemy): number =>
  screamKey(Math.floor(e.x / SCREAM_CELL), Math.floor(e.y / SCREAM_CELL));

function fileScreamers(s: HordeState): Screamers {
  const filed: Screamers = { cells: new Map(), keyOf: new Map() };
  for (const e of s.enemies) {
    if (e.kind !== 'screamer' || e.hp <= 0) continue;
    const key = screamCell(e);
    filed.keyOf.set(e, key);
    const cell = filed.cells.get(key);
    if (cell) cell.push(e);
    else filed.cells.set(key, [e]);
  }
  return filed;
}

/** Moves Screamer `e` to the cell it stands in now; anyone else is left alone. */
function refile(filed: Screamers, e: Enemy): void {
  const was = filed.keyOf.get(e);
  if (was === undefined) return;
  const key = screamCell(e);
  if (key === was) return;
  const old = filed.cells.get(was)!;
  old.splice(old.indexOf(e), 1);
  filed.keyOf.set(e, key);
  const cell = filed.cells.get(key);
  if (cell) cell.push(e);
  else filed.cells.set(key, [e]);
}

/** Design §9: a Screamer speeds up the other enemies near it; several don't stack. */
function screamed(filed: Screamers, e: Enemy): number {
  if (filed.keyOf.size === 0) return 1;
  // A Screamer within reach stands in this cell or the next one in each direction.
  const cx = Math.floor(e.x / SCREAM_CELL);
  const cy = Math.floor(e.y / SCREAM_CELL);
  // Its own cell first: in a crowd the nearest Screamer is most often there.
  for (const [ox, oy] of SCREAM_ORDER) {
    const cell = filed.cells.get(screamKey(cx + ox, cy + oy));
    if (!cell) continue;
    for (const o of cell) {
      if (o !== e && Math.hypot(o.x - e.x, o.y - e.y) <= SCREAMER.radius + EPS) {
        return 1 + SCREAMER.speed;
      }
    }
  }
  return 1;
}

/**
 * Design §9: a Crawler that reaches a standing segment for the first time climbs it
 * for `CRAWLER.climb` s, then drops behind that layer. If the segment breaks under it,
 * it stops climbing and walks on. Returns whether it is (still) on the wall.
 */
function climb(s: HordeState, e: Enemy, stop: ReturnType<typeof stopLine>, speed: number): boolean {
  if (e.kind !== 'crawler' || e.climbed) return false;
  const onWall = stop.segment !== null && e.x <= stop.x + speed + EPS;
  if (e.climbUntil === 0) {
    if (!onWall) return false;
    e.x = stop.x;
    e.climbUntil = s.time + CRAWLER.climb;
    return true;
  }
  if (!onWall) {
    e.climbUntil = 0;
    return false;
  }
  if (!due(s.time, e.climbUntil)) return true;
  const fromX = e.x;
  e.x = stop.layer!.x;
  e.climbUntil = 0;
  e.climbed = true;
  breach(s, e, fromX, true);
  return true;
}

/** Moves every enemy; returns this step's slides and the enemies in the camp within reach. */
function move(s: HordeState): Moves {
  const sliding = new Map<number, Slide>();
  const reached = new Map<number, Defender>();
  const screamers = fileScreamers(s);
  const wire = barbedWire(s);
  const wireSlow = wire === null ? 0 : atLevel(s, 'barbed-wire', CARD.wire.slow);
  let last: Enemy | null = null;
  for (const e of s.enemies) {
    // The one before has had its turn: a Screamer among them stands somewhere new.
    if (last) refile(screamers, last);
    last = e;
    if (stunned(s, e)) continue;
    const slowed =
      wire !== null &&
      !e.inCamp &&
      e.x >= wire.from - EPS &&
      e.x <= wire.to + EPS &&
      wearWire(s, e);
    const speed =
      ENEMIES[e.kind].speed *
      STEP *
      (slowed ? 1 - wireSlow : 1) *
      (s.slicks.length > 0 && slicksUnder(s, e).length > 0 ? 1 - CARD.oil.slow : 1) *
      // Tar Moat (ID-264): the strip along the wall's face.
      (s.moat !== undefined && moatSlows(s, e) ? 1 - CARD.moat.slow : 1) *
      // Molotov's cost (ID-139): the flames drive enemies on.
      (s.fires.length > 0 && inFire(s, e) ? 1 + CARD.molotov.panic : 1) *
      trapSlow(s, e) *
      screamed(screamers, e) *
      (roared(s, e) ? 1 + BOSS_SKILL.roar.speed : 1) *
      (charging(s, e) ? HORROR.charge.speed : 1) *
      (enraged(e) ? 1 + BOSS_SKILL.enrage.speed : 1) *
      (underFire(s, e) ? 1 - (e.horror ? CARD.suppress.bossSlow : CARD.suppress.slow) : 1);
    if (e.inCamp) {
      hunt(s, e, speed, reached);
      continue;
    }
    let stop = stopLine(s, e);
    const sense = stop.layer && stop.x + standOff(e) >= e.x - GAP_SENSE;
    const gap = sense && e.climbUntil === 0 ? nearestGap(stop.layer!, e.y) : null;
    if (gap) {
      const toY = (gap.index + 0.5) * SEGMENT_HEIGHT;
      const dy = toY - e.y;
      sliding.set(e.id, { fromY: e.y, toY });
      e.y += Math.sign(dy) * Math.min(Math.abs(dy), speed);
      stop = stopLine(s, e);
    }
    if (climb(s, e, stop, speed)) {
      e.inCamp = s.layers.every((l) => e.x < l.x + WALL.depth);
      continue;
    }
    const fromX = e.x;
    // Never backwards: a Spewer pushed into a walled row inside its range stays put.
    e.x = Math.min(e.x, Math.max(stop.x + (stop.layer ? standOff(e) : 0), e.x - speed));
    breach(s, e, fromX);
    // Only through a gap in every layer; from now on it hunts defenders.
    e.inCamp = s.layers.every((l) => e.x < l.x + WALL.depth);
  }
  return { sliding, reached };
}

/**
 * Barbed Wire (design §8): the band `CARD.wire.from`–`CARD.wire.to` px in front of the
 * outermost layer with a segment built, standing or not (the coils are out in the field,
 * so they stay put as it falls); null without the card or a built layer.
 */
export function barbedWire(
  s: Pick<HordeState, 'taken' | 'layers'>,
): { from: number; to: number } | null {
  if (!took(s, 'barbed-wire')) return null;
  const built = s.layers.filter((l) => l.segments.some((seg) => seg.kind !== null));
  if (built.length === 0) return null;
  const front = Math.max(...built.map((l) => l.x)) + WALL.depth;
  return { from: front + CARD.wire.from, to: front + CARD.wire.to };
}

/**
 * Barbed Wire's row under `e`, which stands in the band (ID-090): the first time `e` is in
 * a working row, the row loses its kind's wear (ID-104), never below 0, and breaks at 0
 * (ID-236). Whether that row still slows: a row the crossing broke slows no one, `e` included.
 */
function wearWire(s: HordeState, e: Enemy): boolean {
  const row = s.wire[segmentAt(e.y)]!;
  if (!row.broken && !row.hit.includes(e.id)) {
    row.hit.push(e.id);
    row.durability = Math.max(0, row.durability - CARD.wire.wear[e.kind]);
    if (row.durability <= 0) row.broken = true;
    // Electric Wire (ID-263): a first entry into a row still working stuns, as a Flashbang
    // does (the same daze clock, so its 3 s immunity applies and it holds back a Flashbang's).
    if (!row.broken && hasTech(s, 'electric-wire') && flashable(s, e)) {
      e.dazedUntil = s.time + TECH_FX.shockSeconds;
      e.stunnedUntil = Math.max(e.stunnedUntil, e.dazedUntil);
    }
  }
  return !row.broken;
}

/** Whether `e` stands in a working Barbed Wire row (`band` from `barbedWire`), outside the camp. */
const inWire = (s: HordeState, band: { from: number; to: number }, e: Enemy): boolean =>
  !e.inCamp && e.x >= band.from - EPS && e.x <= band.to + EPS && !s.wire[segmentAt(e.y)]!.broken;

/**
 * Barbed Wire's bleed (ID-236): every enemy in a working row loses its level's
 * `CARD.wire.bleed` of this wave's Shambler HP a second, so it keeps up with the hordes.
 */
function bleed(s: HordeState): void {
  const band = barbedWire(s);
  if (!band) return;
  // Razor Wire (ID-263).
  const hit =
    atLevel(s, 'barbed-wire', CARD.wire.bleed) *
    (hasTech(s, 'razor-wire') ? TECH_FX.bleed : 1) *
    shamblerHp(s) *
    STEP;
  for (const e of s.enemies) {
    if (e.hp <= 0 || !inWire(s, band, e)) continue;
    const dmg = taken(s, e, hit);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    // A steady loss as a burn's: no white hit flash every step.
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/** The bleed stacks (Piercing Rounds Mk III, ID-296) still running in `e` now. */
export const bleedStacks = (s: Pick<HordeState, 'time'>, e: Enemy): number => {
  const ends = e.bleeds;
  if (ends === undefined) return 0;
  let n = 0;
  for (const at of ends) if (!due(s.time, at)) n++;
  return n;
};

/**
 * Piercing Rounds Mk III's bleed (ID-296): each running stack takes `CARD.pierceBleed.share` of this
 * wave's Shambler HP a second off its enemy, as Barbed Wire's bleed does: armour, plates and a Shield
 * don't cut it, a boss takes the same flat amount and Cauterise raises it. No white hit flash and no
 * kill feat. Stacks that ended go first, in place; the last one clears `bleeds`. Runs before
 * `toxicBursts`, so a poisoned enemy it kills still bursts.
 */
function roundBleed(s: HordeState): void {
  const per = CARD.pierceBleed.share * shamblerHp(s) * STEP;
  for (const e of s.enemies) {
    const ends = e.bleeds;
    if (ends === undefined || e.hp <= 0) continue;
    let gone = 0;
    while (gone < ends.length && due(s.time, ends[gone]!)) gone++;
    if (gone === ends.length) {
      e.bleeds = undefined;
      continue;
    }
    if (gone > 0) ends.splice(0, gone);
    const dmg = taken(s, e, per * ends.length);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/**
 * Spiked Wall (ID-263): a Crawler climbing a standing wall segment loses `TECH_FX.spikes` of
 * this wave's Shambler HP a second, a steady loss like a bleed's.
 */
function spikes(s: HordeState): void {
  if (!hasTech(s, 'spiked-wall')) return;
  const hit = TECH_FX.spikes * shamblerHp(s) * STEP;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.climbUntil === 0) continue;
    const dmg = taken(s, e, hit);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/**
 * Barbed Wire's rows heal (ID-236): each gains its level's `CARD.wire.heal` of its max HP a
 * second up to its max, a broken one included; a broken row works again once back at
 * `CARD.wire.back` of its max.
 */
function mendWire(s: HordeState): void {
  if (!took(s, 'barbed-wire')) return;
  const rate = atLevel(s, 'barbed-wire', CARD.wire.heal) * STEP;
  for (const row of s.wire) {
    row.durability = Math.min(row.max, row.durability + rate * row.max);
    if (row.broken && row.durability >= CARD.wire.back * row.max - EPS) row.broken = false;
  }
}

/** The trap whose cell `e` stands in, if any. */
function trapUnder(s: HordeState, e: Enemy): Trap | undefined {
  if (e.inCamp || e.x < TRAP_STRIP.x || e.x > TRAP_STRIP.x + TRAP_STRIP.width) return undefined;
  const row = segmentAt(e.y);
  return s.traps.find((t) => t.row === row);
}

/**
 * Design §7: an enemy in a working trap's cell that has not triggered it yet does
 * so: the trap loses 1 durability and deals its damage. A broken trap (0) does nothing.
 */
function springTraps(s: HordeState): void {
  for (const e of s.enemies) {
    const t = trapUnder(s, e);
    if (!t || t.durability <= 0 || t.hit.includes(e.id)) continue;
    t.hit.push(e.id);
    t.durability -= 1;
    const dmg = taken(s, e, trapStats(s, t.kind).damage);
    popOn(s, e, dmg);
    e.hp = Math.max(0, e.hp - dmg);
  }
}

/**
 * Speed factor for `e`: the slow of the trap it stands in, if it triggered that trap.
 * An enemy that triggered barbed wire stays caught until it leaves the cell, even if
 * that trigger (or a later one) broke the wire; a broken trap catches no one new.
 */
function trapSlow(s: HordeState, e: Enemy): number {
  const t = trapUnder(s, e);
  return t?.hit.includes(e.id) ? trapStats(s, t.kind).slow : 1;
}

/** A basic trap's damage and slow in this fight, with its research upgrade (ID-035). */
export function trapStats(
  s: Pick<HordeState, 'research'>,
  kind: TrapKind,
): { damage: number; slow: number } {
  const { damage, slow } = TRAPS[kind];
  const spikes = TRAP_RESEARCH['sharpened-spikes'];
  const wire = TRAP_RESEARCH['razor-wire'];
  return {
    damage:
      kind === spikes.kind && s.research.includes('sharpened-spikes')
        ? damage * spikes.damage
        : damage,
    slow: kind === wire.kind && s.research.includes('razor-wire') ? wire.slow : slow,
  };
}

/**
 * Records each layer `e` (from outside) crossed this step, the first time any enemy
 * does; a Crawler dropping over a standing segment went over it, not through.
 */
function breach(s: HordeState, e: Enemy, fromX: number, over = false): void {
  for (const l of s.layers) {
    const line = l.x + WALL.depth;
    if (fromX < line || e.x >= line || s.breaches.some((b) => b.column === l.column)) continue;
    const row = segmentAt(e.y);
    s.breaches.push({
      column: l.column,
      row,
      // The wave it came with: horde-only waves overlap (ID-128).
      wave: e.wave ?? s.wave,
      through: over ? 'climbed' : (l.segments[row]?.kind ?? 'gap'),
    });
  }
}

/**
 * Pushes overlapping enemies (bodies of their kind's radius) apart along `y` only
 * (never `x`, so never through a wall): the upper one up, the lower one down (equal
 * `y` → lower id up), each by half the overlap capped per step. Computed from
 * pre-push positions, then clamped to the field by each body's radius. An enemy in
 * the camp and one still outside never push each other: a wall stands between them,
 * so one pressed against it can't hold a hunter off for good.
 */
export function separate(s: Pick<HordeState, 'enemies'>): void {
  const cap = SEPARATION_SPEED * STEP;
  const es = s.enemies;
  const n = es.length;
  const radius = new Float64Array(n);
  for (let i = 0; i < n; i++) radius[i] = radiusOf(es[i]!);
  // A grid of Shambler-sized cells (ID-329): each body is filed in every cell its box
  // touches, so only bodies sharing a cell can overlap, and a crowd packed at the wall costs
  // about n (the x sweep of ID-105 still met a whole column there). Cells past the grid's
  // edge fold into its edge cells (more candidates, never a missed pair); a body that is not
  // on the field's numbers (never in play) joins none. Each body's pairs are applied in index
  // order (i, then j), as the all-pairs loop did, so each body's pushes add up in the same
  // order and every fight plays the same.
  // Read once: enemies come in many shapes, so each property read off one is slow.
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const camp = new Uint8Array(n);
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < n; i++) {
    const e = es[i]!;
    xs[i] = e.x;
    ys[i] = e.y;
    camp[i] = e.inCamp ? 1 : 0;
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
    minX = Math.min(minX, e.x);
    maxX = Math.max(maxX, e.x);
  }
  if (minX > maxX) return;
  const left = minX - SEPARATION_CELL;
  const cols = Math.min(SEPARATION_GRID.cols, Math.ceil((maxX - left) / SEPARATION_CELL) + 2);
  const rows = SEPARATION_GRID.rows;
  const col = (x: number): number =>
    Math.min(cols - 1, Math.max(0, Math.floor((x - left) / SEPARATION_CELL)));
  const row = (y: number): number =>
    Math.min(rows - 1, Math.max(0, Math.floor(y / SEPARATION_CELL) + 1));
  // Each body's cell box (inclusive), then the cells' lists of bodies in index order.
  const box = new Int32Array(4 * n).fill(-1);
  const start = new Int32Array(cols * rows + 1);
  for (let i = 0; i < n; i++) {
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const r = radius[i]!;
    const x0 = (box[4 * i] = col(x - r));
    const x1 = (box[4 * i + 1] = col(x + r));
    const y0 = (box[4 * i + 2] = row(y - r));
    const y1 = (box[4 * i + 3] = row(y + r));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) start[x * rows + y + 1]!++;
  }
  for (let c = 1; c < start.length; c++) start[c]! += start[c - 1]!;
  const fill = start.slice(0, -1);
  const members = new Int32Array(start[start.length - 1]!);
  for (let i = 0; i < n; i++) {
    if (box[4 * i]! < 0) continue;
    for (let x = box[4 * i]!; x <= box[4 * i + 1]!; x++) {
      for (let y = box[4 * i + 2]!; y <= box[4 * i + 3]!; y++) members[fill[x * rows + y]!++] = i;
    }
  }
  const push = new Float64Array(n);
  const pushed = new Uint8Array(n);
  const seen = new Int32Array(n);
  // Each body's candidates: those after it that share a cell, in index order.
  const near = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (box[4 * i]! < 0) continue;
    let count = 0;
    for (let x = box[4 * i]!; x <= box[4 * i + 1]!; x++) {
      for (let y = box[4 * i + 2]!; y <= box[4 * i + 3]!; y++) {
        const c = x * rows + y;
        for (let k = start[c]!; k < start[c + 1]!; k++) {
          const j = members[k]!;
          if (j <= i || seen[j] === i + 1) continue;
          seen[j] = i + 1;
          // Kept in index order as it fills (a short list: a plain insertion).
          let at = count++;
          while (at > 0 && near[at - 1]! > j) {
            near[at] = near[at - 1]!;
            at--;
          }
          near[at] = j;
        }
      }
    }
    for (let k = 0; k < count; k++) {
      const j = near[k]!;
      if (camp[i] !== camp[j]) continue;
      const reach = radius[i]! + radius[j]!;
      const dx = xs[i]! - xs[j]!;
      const dy = ys[i]! - ys[j]!;
      // Most pairs are far apart: skip them before the square root.
      if (dx >= reach || -dx >= reach || dy >= reach || -dy >= reach) continue;
      const overlap = reach - Math.hypot(dx, dy);
      if (overlap <= 0) continue;
      const aUp = dy < 0 || (dy === 0 && es[i]!.id < es[j]!.id);
      const d = Math.min(overlap / 2, cap);
      const signed = aUp ? -d : d;
      push[i] = push[i]! + signed;
      push[j] = push[j]! - signed;
      pushed[i] = pushed[j] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    if (!pushed[i]) continue;
    const r = radius[i]!;
    es[i]!.y = Math.min(FIELD.height - r, Math.max(r, ys[i]! + push[i]!));
  }
}

/** The side of a cell in `separate`'s grid: a Shambler's width, so most bodies touch 1 to 4 cells. */
const SEPARATION_CELL = 2 * ENEMY_RADIUS;
/**
 * `separate`'s grid size in cells: the field's height plus a cell above and below, and up to
 * 512 columns (12,288 px); anything past them folds into the edge cells.
 */
const SEPARATION_GRID = { cols: 512, rows: Math.ceil(FIELD.height / SEPARATION_CELL) + 2 };

/**
 * Enemies at their stop line hit the segment in front. One still getting closer to a
 * gap this step (after separation) holds off; one the crowd pushed back attacks, so a
 * packed crowd can't keep it from ever hitting the wall. An enemy in the camp hits the
 * defender it reached this step (before separation, so a crowd can't hold it off).
 * Design §9: a climbing Crawler doesn't attack; a Spewer spits from its stand-off; a
 * Swollen's hit is its blast, which takes it off the field with no kill paid.
 */
function attack(s: HordeState, moves: Moves, rng: Rng): void {
  const blown = new Set<number>();
  for (const e of s.enemies) {
    if (stunned(s, e) || e.climbUntil > 0 || !due(s.time, e.nextAttackAt)) continue;
    const enemy = ENEMIES[e.kind];
    if (e.inCamp) {
      const defender = moves.reached.get(e.id);
      if (!defender) continue;
      defender.hitBy = e.kind;
      hurt(
        s,
        defender,
        enraged(e) ? enemy.damage * (1 + BOSS_SKILL.enrage.damage) : enemy.damage,
        rng,
      );
      if (e.kind === 'swollen') blown.add(e.id);
      e.nextAttackAt = s.time + enemy.attackInterval;
      continue;
    }
    const slide = moves.sliding.get(e.id);
    if (slide && Math.abs(slide.toY - e.y) < Math.abs(slide.toY - slide.fromY)) continue;
    if (e.kind === 'spewer' && spit(s, e, rng)) {
      e.nextAttackAt = s.time + enemy.attackInterval;
      continue;
    }
    const stop = stopLine(s, e);
    if (!stop.segment || !stop.layer || e.x > stop.x + standOff(e) + EPS) continue;
    if (e.kind === 'swollen') {
      blast(s, stop.layer, stop.segment.index, e.elite ? ELITE.blast : 1);
      blown.add(e.id);
      continue;
    }
    let damage = enemy.damage;
    if (e.horror && charging(s, e) && !e.horror.charged) {
      e.horror.charged = true;
      damage *= HORROR.charge.hit;
    }
    if (enraged(e)) damage *= 1 + BOSS_SKILL.enrage.damage;
    hitSegment(s, stop.layer, stop.segment, damage);
    if (e.kind === 'spewer') {
      s.spits.push({ fromX: e.x, fromY: e.y, x: stop.x, y: e.y, at: s.time + STEP });
    }
    e.nextAttackAt = s.time + enemy.attackInterval;
  }
  if (blown.size === 0) return;
  for (const e of s.enemies) {
    if (blown.has(e.id)) s.bursts.push({ id: e.id, x: e.x, y: e.y, at: s.time + STEP });
  }
  for (const id of blown) if (s.focusId === id) s.focusId = null;
  s.enemies = s.enemies.filter((e) => !blown.has(e.id));
}

/** A damage number (ID-082) for `amount` taken by `e`, while it is alive. */
function popOn(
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
function addPop(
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

/** The least time between two hit marks on one segment (ID-072); its flash lasts 0.25 s. */
export const HIT_MARK_GAP = 0.4;

/** Takes `damage` off a standing segment; only the damage it actually takes wears its turret. */
function hitSegment(s: HordeState, layer: Layer, segment: Segment, hit: number): void {
  if (segment.hp <= 0) return;
  // Sandbags (ID-132): the outermost built layer takes less of every hit.
  const damage = sandbagged(s, layer) ? hit * (1 - atLevel(s, 'sandbags', CARD.sandbags)) : hit;
  // What it lost (ID-082), on its camp-side face, away from the enemies striking it.
  const y = (segment.index + 0.5) * SEGMENT_HEIGHT;
  const lost = Math.min(damage, segment.hp);
  addPop(s, layer.x, y, lost, false, 'wall', `w${layer.column}:${segment.index}`);
  wearMounted(s, layer.column, segment.index, Math.min(damage, segment.hp));
  segment.hp = Math.max(0, segment.hp - damage);
  // A crowd hitting one segment starts a new flash at most every HIT_MARK_GAP s, so it
  // never stays washed out over the damage it shows (ID-072).
  if (damage > 0 && !(s.time - (segment.hitAt ?? -Infinity) < HIT_MARK_GAP)) segment.hitAt = s.time;
}

/** Whether Sandbags (ID-132) shields `layer`: held, and `layer` is the outermost built one. */
export const sandbagged = (s: Pick<HordeState, 'taken' | 'layers'>, layer: Layer): boolean =>
  took(s, 'sandbags') && layer.x + WALL.depth >= wallFront(s) - EPS;

/** Design §9: a Swollen's blast on segment `row` of `layer`, and on its standing neighbours. */
function blast(s: HordeState, layer: Layer, row: number, scale = 1): void {
  const centre = layer.segments[row]!;
  hitSegment(s, layer, centre, SWOLLEN.wall * scale);
  for (const n of [row - 1, row + 1]) {
    const seg = layer.segments[n];
    if (seg) hitSegment(s, layer, seg, SWOLLEN.splash * scale);
  }
}

/**
 * Design §9: a Spewer spits at the nearest defender or working turret (not jammed,
 * its wall standing) within `SPEWER.range` (ties → defenders first, then lower
 * index): HP off a defender (as any hit, `hurt`), condition off a turret.
 * Returns false when there is none.
 */
function spit(s: HordeState, e: Enemy, rng: Rng): boolean {
  let best: { x: number; y: number; hit: () => void } | null = null;
  let bestD = Infinity;
  const damage = ENEMIES.spewer.damage;
  for (const d of s.defenders) {
    const dist = Math.hypot(d.x - e.x, d.y - e.y);
    if (dist > SPEWER.range + EPS || dist >= bestD) continue;
    bestD = dist;
    best = {
      x: d.x,
      y: d.y,
      hit: () => {
        d.hitBy = 'spewer';
        hurt(s, d, damage, rng);
      },
    };
  }
  for (const t of s.turrets) {
    const state = turretState(s, t);
    if (state === 'jammed' || state === 'offline') continue;
    const dist = Math.hypot(t.x - e.x, t.y - e.y);
    if (dist > SPEWER.range + EPS || dist >= bestD) continue;
    bestD = dist;
    best = { x: t.x, y: t.y, hit: () => wear(t, damage) };
  }
  if (!best) return false;
  best.hit();
  s.spits.push({ fromX: e.x, fromY: e.y, x: best.x, y: best.y, at: s.time + STEP });
  return true;
}

/**
 * A hit of `damage` on defender `d` (design §6): a shield's share and the level's,
 * the profession's and Kevlar Vests' armour (ID-131) off. A hit that would drop a Paramedic
 * above 1 HP to 0 may leave them at 1 HP instead (`dodgeChance`, ID-149); rolled only then.
 */
function hurt(s: HordeState, d: Defender, damage: number, rng: Rng): void {
  const before = d.hp;
  const hit = damageTaken(d, damage, cardArmour(s));
  const hp = before - hit;
  if (hp > 0) {
    d.hp = hp;
  } else {
    const dodge = dodgeChance(d);
    d.hp = dodge > 0 && before > 1 && chance(rng, dodge) ? 1 : 0;
  }
  // Adrenaline (ID-245): heavy is judged on the hit (after armour, before the clamp and a
  // Paramedic's dodge), and the survivor must really have lost HP.
  if (d.hp < before) startRush(s, d, hit >= CARD.rush.heavy * d.maxHp);
}

/**
 * Adrenaline (ID-245): a survivor lost HP, so the squad fires faster for `CARD.rush.seconds`.
 * A running boost is only refreshed (its start, speaker and size stay; a heavy hit renews the
 * heavy window, a light one never extends it); otherwise a new one starts at `at`.
 */
function startRush(s: HordeState, d: Defender, heavy: boolean): void {
  if (!took(s, 'adrenaline-rush')) return;
  const until = s.time + CARD.rush.seconds;
  const r = s.rush;
  if (r !== undefined && !due(s.time, r.until)) {
    r.until = until;
    if (heavy) r.heavyUntil = until;
    return;
  }
  s.rush = {
    at: s.time,
    by: d.id,
    ...(heavy ? { heavy: true as const, heavyUntil: until } : {}),
    until,
  };
}

/** First Aid Kits (ID-131): each survivor on the line recovers its share of max HP a second, up to max. */
function treat(s: HordeState): void {
  const rate = cardFirstAid(s);
  if (rate === 0) return;
  for (const d of s.defenders) d.hp = Math.min(d.maxHp, d.hp + rate * d.maxHp * STEP);
}

/** Takes `amount` off `t`'s condition; float noise near 0 (1 − 5 × 0.2) jams it rather than leaving a sliver. */
function wear(t: Turret, amount: number): void {
  const c = t.condition - amount;
  t.condition = c <= EPS ? 0 : c;
}

/** Design §7: a hit on a segment wears the turret on its wall mount by `hitWear` per point. */
function wearMounted(s: HordeState, column: number, row: number, damage: number): void {
  for (const t of s.turrets) {
    if (t.mount !== 'wall-walk' || t.column !== column || t.row !== row) continue;
    wear(t, TURRET.hitWear * damage);
  }
}

/**
 * Mid-fight swaps (ID-148): in `defenders` order, a survivor still standing under
 * `MID_SWAP.below` of their max HP pulls back (`leaving`), and the next survivor from `subs`
 * runs in to their slot at full HP. The one who pulled back keeps their HP for the rest after
 * the fight and is not back this fight. None with no one left in `subs` or no swaps left:
 * they fight on (`injure`).
 */
function swapOut(s: HordeState): void {
  if (!s.subs || !s.swaps || s.swapsLeft === undefined) return;
  for (let i = 0; i < s.defenders.length; i++) {
    if (s.swapsLeft <= 0) return;
    const d = s.defenders[i]!;
    if (d.hp <= 0 || d.hp >= d.maxHp * MID_SWAP.below) continue;
    const sub = s.subs.shift();
    if (!sub) return;
    s.swapsLeft -= 1;
    const post = s.posts[d.postId]!;
    const fresh = standing(sub, post, s.time);
    // They run in from `MID_SWAP.from` px behind the slot, firing only a sidearm on the way.
    Object.assign(fresh, { x: post.x - MID_SWAP.from, y: post.y, walking: true, running: true });
    post.defenderId = fresh.id;
    s.defenders[i] = fresh;
    // The hurt one limps back off the line (drawn only), facing the fight.
    (s.leaving ??= []).push({ ...d, walking: true });
    s.tookPart.push(fresh.id);
    s.swaps.push({
      inId: fresh.id,
      inName: fresh.name,
      outId: d.id,
      outName: d.name,
      hp: d.hp,
      maxHp: d.maxHp,
      at: s.time,
    });
  }
}

/** Design §4: a defender at 0 HP is injured and leaves the fight; their post is free at once. */
function injure(s: HordeState): void {
  const kept: Defender[] = [];
  for (const d of s.defenders) {
    if (d.hp > 0) {
      kept.push(d);
      continue;
    }
    s.posts[d.postId]!.defenderId = null;
    s.injured.push({
      defender: specOf(d),
      postId: d.postId,
      at: s.time,
      offered: false,
      by: d.hitBy,
    });
  }
  s.defenders = kept;
}

/** Design §2: an enemy in the camp and no defender left for `FALL_WARNING` s loses the horde. */
function fall(s: HordeState): void {
  if (s.outcome !== 'fighting') return;
  if (s.defenders.length > 0 || !s.enemies.some((e) => e.inCamp)) {
    s.fallingFor = 0;
    return;
  }
  s.fallingFor += STEP;
  if (due(s.fallingFor, FALL_WARNING)) s.outcome = 'lost';
}

/**
 * Design §3: a defender holding (standing on or walking to) a wall-walk post whose
 * segment has broken falls back, in `defenders` order, to the nearest free ground post
 * behind that layer (ties → lowest id), or to the bench when none is free.
 */
function drop(s: HordeState): void {
  const kept: Defender[] = [];
  for (const d of s.defenders) {
    const post = s.posts[d.postId]!;
    if (postUsable(s.layers, post)) {
      kept.push(d);
      continue;
    }
    post.defenderId = null;
    let best: Post | undefined;
    let bestD = Infinity;
    for (const p of s.posts) {
      if (p.kind !== 'ground' || p.defenderId !== null || p.x >= COLUMNS[post.column]!) continue;
      const dist = Math.hypot(p.x - d.x, p.y - d.y);
      if (dist < bestD) {
        best = p;
        bestD = dist;
      }
    }
    if (best) {
      best.defenderId = d.id;
      d.postId = best.id;
      d.walking = true;
      kept.push(d);
    } else {
      s.bench.push(specOf(d));
    }
  }
  s.defenders = kept;
}

/**
 * Waves cleared (ID-128): every wave up to it has all come, and none of their enemies
 * stand. Horde-only waves overlap, so this can be behind the wave reached; the full
 * game's, which wait for a clear, it is the wave before the current one until it is won.
 */
export function wavesCleared(
  s: Pick<HordeState, 'outcome' | 'wave' | 'waveCount' | 'toSpawn' | 'enemies' | 'bosses'>,
): number {
  if (s.outcome === 'won') return s.waveCount;
  const pending = s.toSpawn > 0 || s.bosses.some((b) => b.id === null && b.wave <= s.wave);
  let cleared = pending ? s.wave - 1 : s.wave;
  for (const e of s.enemies) if (e.hp > 0) cleared = Math.min(cleared, (e.wave ?? s.wave) - 1);
  return Math.max(0, cleared);
}

function advanceWave(s: HordeState): void {
  if (s.toSpawn > 0) return;
  // Horde-only waves overlap (ID-128): the next may come before a clear, as far as the
  // horde's pacing lets it (ID-171, `Pace.overlap`).
  const pace = wavePace(s.hordeNumber, s.harder === true);
  const due = s.wave < s.waveCount ? nextWaveDue(pace, s.enemies.length, waveEnemies(s)) : false;
  if (s.enemies.length > 0 && !due) return;
  if (s.wave >= s.waveCount) {
    // A boss horde is won once its bosses have come and gone (design §2).
    if (s.bosses.some((b) => b.id === null)) return;
    s.outcome = 'won';
    return;
  }
  // A mini-boss's wave waits for it (ID-099).
  if (s.bosses.some((b) => b.id === null && b.wave <= s.wave)) return;
  s.wave += 1;
  s.swarm = s.harder === true && swarmWave(s.hordeNumber, s.wave);
  s.toSpawn = waveEnemies(s);
  s.breakUntil = s.time + pace.break;
  // The break resizes every wire row for the new wave, wear kept (ID-133).
  resizeWire(s);
  for (const row of s.wire) row.hit = [];
  openReplace(s);
}

/** Enemies the current wave sends: twice as many in a swarm wave (ID-102). */
function waveEnemies(
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'swarm' | 'theme'> & { harder?: boolean },
): number {
  const plain = waveSize(s.hordeNumber, s.wave, s.harder === true) * (s.swarm ? SWARM.size : 1);
  // A themed wave (ID-238) keeps the plain wave's HP over more or fewer enemies.
  return s.theme ? Math.round(plain * themeScale(s.theme, s.hordeNumber, s.swarm).count) : plain;
}

/**
 * A Barbed Wire row's full durability (ID-123): its `level`'s `CARD.wire.durability` (level 1
 * when the card isn't held), × the wave's `enemies` over `CARD.wire.perWave` but never less
 * than ×1, × `factor` (Thick Coils, ID-263), rounded. So a row lasts about the same share of a big wave as of a small one.
 */
export function wireMax(level: number, enemies: number, factor = 1): number {
  const { durability, perWave } = CARD.wire;
  const base = durability[Math.min(durability.length, Math.max(1, level)) - 1]!;
  return Math.round(base * Math.max(1, enemies / perWave) * factor);
}

/**
 * A Barbed Wire row's full durability now: for the current wave and the card's level (ID-123),
 * or for every enemy still to face when more: horde-only waves may overlap (ID-128, ID-171),
 * so a new wave's wire also meets the last one's still standing.
 */
function wireFull(s: HordeState): number {
  const overlap = wavePace(s.hordeNumber, s.harder === true).overlap > 0;
  const facing = overlap ? s.toSpawn + s.enemies.filter((e) => e.hp > 0).length : 0;
  return wireMax(
    cardLevel(s, 'barbed-wire'),
    Math.max(waveEnemies(s), facing),
    // Thick Coils (ID-263).
    hasTech(s, 'thick-coils') ? TECH_FX.wireHp : 1,
  );
}

/**
 * Puts every Barbed Wire row, broken or worn, at its full HP, working (`wireFull`): at each
 * pick of the card only (ID-133; each wave break too before it, ID-123).
 */
export function rebuildWire(s: HordeState): void {
  const max = wireFull(s);
  for (const row of s.wire) {
    row.durability = max;
    row.max = max;
    row.broken = false;
  }
}

/**
 * At a wave break (ID-133): every row's full follows the new wave's size (`wireFull`) and the
 * row keeps its HP as a share of its full (ID-236: no rounding, as it heals in fractions); a
 * broken row stays broken until it heals back.
 */
function resizeWire(s: HordeState): void {
  const max = wireFull(s);
  for (const row of s.wire) {
    row.durability = (row.durability / row.max) * max;
    row.max = max;
  }
}
