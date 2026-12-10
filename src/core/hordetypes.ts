// The fight state types (ID-331): the shapes the horde modules pass around. Types only.
import type { Base, PostKind, SegmentKind, Tier, TrapKind, TurretMount } from './base.ts';
import type {
  BossSkill,
  BuffId,
  EnemyKind,
  GunClass,
  HigherMode,
  JobId,
  ModeCard,
  PerkId,
  ResearchId,
  SkillId,
  ThemeId,
  Tracer,
} from './data.ts';
import type { TechId } from './techdata.ts';
import type { Loadout } from './loadout.ts';
import type { Refusal } from './refusal.ts';
import type { RngState } from './rng.ts';
import type { BossSpec } from './waves.ts';

export type UpgradeId =
  | 'sharpshooter'
  | 'rapid-fire'
  | 'long-sight'
  | 'repair-crew'
  | 'bulwark'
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
  | 'vests-medkits'
  | 'scavenged-ammo'
  | 'oil-bomb'
  | 'recharge'
  | 'power-surge'
  | 'hollow-points'
  | 'wall-machine-gun'
  | 'shock-net'
  | 'tar-moat'
  | ModeCard;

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
   * The horde-only build's timed hordes (ID-099, ID-336, design "Timed hordes"): a clock and one
   * spawn curve, several bosses with two skills each, mini-bosses and a growing brood. The full
   * game's waves when absent.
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
  /** Came in a surge (ID-339, timed hordes only): the top bar reads "Swarm" until all of them are down. */
  surge?: true;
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
  /**
   * The squad skills' working state (ID-338, timed hordes only), each absent until it happens.
   * `drum`: HP lost since Toxic Bomb's wind-up began (`BOSS_SKILL.toxic.break` of max HP breaks
   * the throw). `grab`: the enemy id Fling has lifted for its wind-up. `hold`: Fling is ready
   * but has nothing in reach, so it waits for the first step a plain enemy is.
   */
  drum?: number;
  grab?: number;
  hold?: true;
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
 * A Toxic Bomb's cloud on the ground (ID-338): a pool of `BOSS_SKILL.toxic.radius` px. A drum
 * the boss was made to drop leaves a `harmless` one, drawn so the counter is seen.
 */
export interface Fume extends Pool {
  harmless?: true;
}
/**
 * An enemy a boss's Fling has thrown (ID-338): out of the field (untargetable) from `at`,
 * landing at `lands` on the outermost standing wall segment nearest row `row`; `enemy` is
 * whole, HP and statuses kept, and goes back among the enemies when it lands.
 */
export interface Flung {
  enemy: Enemy;
  fromX: number;
  fromY: number;
  at: number;
  lands: number;
  row: number;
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
  /**
   * Speed Loaders (ID-355), per gun slot: set when a reload ends, cleared by the next shot, which
   * deals the card's extra damage. Written only while the card is held; absent = no boost ready.
   */
  fresh?: Partial<Record<Slot, true>>;
  /**
   * Speed Loaders (ID-355), per shell-loaded gun slot: shells loaded since its last shot. A full
   * magazine's worth arms `fresh` (the rule Hand-loads' `rearm` uses); any shot clears it. Written
   * only while the card is held.
   */
  loading?: Partial<Record<Slot, number>>;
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
  /**
   * A boss's Howl (ID-338, timed hordes only): fight time the stun ends (no shots, no throws;
   * reloads go on), and the time they can be stunned again (a stun's end + `BOSS_SKILL.howl.immune`
   * s); absent = never howled at.
   */
  stunnedUntil?: number;
  stunImmuneUntil?: number;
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
/**
 * A timed horde's clock and spawn ledger (ID-336, design "Timed hordes"). The clock itself is
 * `HordeState.time` plus `skip`.
 */
export interface TimedClock {
  /** The clock's length in seconds: a boss horde's longer. */
  seconds: number;
  /** The plain enemies the horde sends in all (`N`, themed `count` included). */
  total: number;
  /**
   * Debug only (ID-372): the count the spawn curve's rate is built on, set by a mid-fight spawn
   * change so the rest of the curve sends the rest; absent (as in normal play) = `total`.
   */
  rate?: number;
  /** Plain enemies spawned so far. */
  sent: number;
  /** The spawn curve's fraction owed so far; whole enemies come out of it. */
  owed: number;
  /** Surges in the horde (their spans come from `seconds`). */
  surges: number;
  /** The one kill-XP multiplier (`xpScale`, times a theme's). */
  xp: number;
  /** The most picks the fight offers. */
  picks: number;
  /** Seconds a debug jump added to the clock. */
  skip?: number;
  /** Enemies still unsent when the clock ended (held back by the live cap). */
  dropped?: number;
}
/** The first crossing of a layer by an enemy from outside, for the defeat screen (design §2). */
export interface Breach {
  column: number;
  row: number;
  /** The wave under way at the crossing (a timed fight: the stage). */
  wave: number;
  /** Seconds on a timed horde's clock at the crossing (ID-336); absent on the wave path. */
  time?: number;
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
/**
 * A Gunship Run in the air (ID-291): called at `from - arrive`, it fires from `from` to `until` and
 * flies off after (`SKILLS.gunship.leave`). `lookAt` is the fight time it picks a target again;
 * `targetId` the enemy it follows and `(x, y)` its fire point, absent while it holds fire.
 */
export interface Gunship {
  from: number;
  until: number;
  lookAt: number;
  targetId?: number;
  x?: number;
  y?: number;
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
  /** The throwable slot's add-on (ID-350), fixed at the throw: it also lands where this does. */
  plus?: Throwable;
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
  /** A Flashbang's reach in px when its Mk widened it (ID-284), a Toxin or ignite burst's (ID-285, ID-295), an Airstrike bomb's when Firepower widened it (ID-291); absent = the skill's or card's own. */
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
/**
 * One card of an offer: an upgrade, or a recruit from the bench. `addOn` (ID-350) marks an upgrade
 * offered as the add-on of its slot's held card; `id` is still the card's own.
 */
export type Card =
  { kind: 'upgrade'; id: UpgradeId; addOn?: true } | { kind: 'recruit'; defender: DefenderSpec };

/** The two slots that take an add-on (ID-350): the squad's ammo card and its throwable. */
export type AddOnSlot = 'ammo' | 'throw';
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
  /**
   * The add-on each slot took this horde (ID-350): the id is the add-on card's own. Absent until one
   * is taken; the held card keeps its levels, and a slot with an add-on offers none other.
   */
  addOn?: Partial<Record<AddOnSlot, UpgradeId>>;
  /**
   * Survivors whose auto medkit (Vests & Medkits, ID-354) has fired this fight, by defender id:
   * once each, and a survivor swapped in has not used theirs. Absent = none.
   */
  medkitUsed?: string[];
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
  cooldowns: { airstrike: number; gunship?: number };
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
  /**
   * Gunship Run's helicopter (ID-291): absent until it is called and gone again once it has flown off
   * (and at the horde's end), so a fight without it is byte for byte what it was.
   */
  gunship?: Gunship;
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
   * Set when the skill is used (ID-231), so it also marks the use: set and no charge = spent.
   */
  repairsUntil?: number;
  /**
   * An unused Field Repairs charge (ID-352): a Repair Crew pick after Horde 20's boss is beaten
   * sets it, `useRepairs` clears it. One charge at a time; absent before the first.
   */
  repairsReady?: boolean;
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
   * heavy hit). `until` ends the survivor-hit boost; `wallUntil` (ID-356) ends the wall-hit one,
   * kept apart so neither lengthens the other (`rushEnd` is the later of the two). Absent until the card is taken and a survivor is hurt.
   */
  rush?: {
    at: number;
    by: string;
    heavy?: true;
    until: number;
    heavyUntil?: number;
    wallUntil?: number;
    /** Started by a wall hit alone (ID-356): no survivor was hurt, so the view says no line. */
    wall?: true;
  };
  /**
   * This horde's bosses and mini-boss (design §9, ID-099), fixed by its number; `id` is the
   * enemy's once it has come (with the first spawn of its wave), null before.
   */
  bosses: (BossSpec & { id: number | null })[];
  /** The harder hordes' rules (ID-099, `HordeSetup.harder`). */
  harder?: true;
  /** A timed horde's clock (ID-336, `core/timedhorde.ts`); absent on the wave path. */
  timed?: TimedClock;
  /** Debug mode's damage and kill tally (ID-372, `core/tally.ts`); absent outside a debug fight. */
  tally?: { dealt: Record<string, number>; kills: Partial<Record<EnemyKind, number>> };
  /** Skills on cooldown only, at `power`× (ID-100, `HordeSetup.freeSkills`). */
  freeSkills?: { power: number };
  /** The wave under way is a swarm wave (ID-099). */
  swarm: boolean;
  /** Boss slabs in flight or just landed (ID-099); cleared when the horde ends. */
  slabs: Slab[];
  /** Poison globs in flight and pools on the ground (ID-222); absent until a boss throws one. */
  globs?: Glob[];
  pools?: Pool[];
  /** Toxic Bomb drums in flight and clouds on the ground; Fling's enemies in the air (ID-338, timed only). */
  drums?: Glob[];
  fumes?: Fume[];
  flung?: Flung[];
  outcome: Outcome;
}
