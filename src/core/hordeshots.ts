// Shots and damage (ID-331): targeting, reloads, bullets, turrets, the wall weapons.
import { affixShare, baseOf, gunCrit, gunCritDamage, type Held, pierceOf } from './armoury.ts';
import {
  ARC_CAP,
  ARC_FLASH,
  BOSS_SKILL,
  BRUTE,
  CARD,
  CRIT_DAMAGE,
  DAMAGE_POP,
  ENGINEER_BUFF,
  FIELD,
  HEAVY_KINDS,
  HORROR,
  IMPACT_FLASH,
  MUZZLE_FLASH,
  PERK,
  PIERCE,
  POST_RANGE,
  SEGMENT_HEIGHT,
  SIDEARM_CLOSE,
  SPEWER,
  SQUAD_LINE,
  STEP,
  STRIKE_FLASH,
  SWOLLEN,
  TOP_CRIT,
  TRAIT,
  TURRET,
  TURRET_RANGE,
  WALL,
  type Weapon,
} from './data.ts';
import { TECH_FX } from './techdata.ts';
import { gunOf, isGun, isSidearm, meleeOf, professionOf, toolOf, weaponOf } from './loadout.ts';
import { chance, type Rng } from './rng.ts';
import {
  critChance,
  critDamageOf,
  damageFactor,
  fieldBonus,
  fireRateFactor,
  spreadOf,
} from './stats.ts';
import { classFactor, classOf, fitOf } from './traits.ts';
import { plated } from './hordeboss.ts';
import {
  concussed,
  flashable,
  howled,
  ignite,
  igniteBurst,
  inCloud,
  stunned,
  taken,
  toxBurstOf,
  toxDpsOf,
  wireBand,
} from './hordeeffects.ts';
import { hasWall, radiusOf, wallFront } from './hordefield.ts';
import {
  atLevel,
  boost,
  cardCrit,
  cardCritDamage,
  cardFireRate,
  cardLevel,
  due,
  EPS,
  farCrit,
  hasTech,
  holds,
  loadersFirst,
  magazineOf,
  mkOf,
  mkTimes,
  perkFactor,
  perkOn,
  perkScale,
  type PerkView,
  reloadIn,
  scavengeOf,
  shamblerHp,
  took,
} from './hordelookup.ts';
import { popOn } from './hordepops.ts';
import { armourOf } from './timedhorde.ts';
import type {
  Bullet,
  Defender,
  Enemy,
  HordeState,
  Post,
  Segment,
  Slot,
  Turret,
  TurretState,
} from './hordetypes.ts';
import { noteHit } from './tally.ts';

/** The owner of the Wall Machine Gun's rounds and flash (ID-264): a `turret:` owner, so no card effect applies. */
export const WALL_GUN = 'turret:wall-gun';
/** How long a feat stays listed, fight s: longer than the most one frame runs at 3×. */
export const FEAT_KEEP = 1;
/**
 * Scavenged Ammo's cue (ID-132): a saved round shows over its survivor for `keep` s, at most
 * one every `gap` s each, so steady fire doesn't turn it into noise.
 */
export const SAVE_CUE = { keep: 0.8, gap: 1.5 } as const;
/**
 * When the shot after one that fell due `at` and went off at `now` is due: `interval` after
 * `at` if it went off in the tick it fell due, so a fire rate is not rounded up to whole
 * ticks (ID-125); else (it waited on a target or a reload) `interval` after `now`. At most
 * one shot a tick, so a rate faster than the tick can't build up a backlog.
 */
const nextShot = (now: number, at: number, interval: number): number =>
  (now - at < STEP ? at : now) + interval;

/**
 * How far `weapon` (a gun) reaches from `post`: its range × the post's × the cards', and ×
 * Flashbang's glare while that card is held (its cost, ID-139).
 */
export function gunRange(state: HordeState, post: Pick<Post, 'kind'>, weapon: Held): number {
  const factor = post.kind === 'line' ? SQUAD_LINE.range : POST_RANGE[post.kind];
  const glare = took(state, 'flashbang') ? CARD.flashbang.glare : 1;
  return gunOf(weapon).range * factor * state.mods.range * glare;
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

/**
 * Damage and fire-rate factor a turret gets from the best standing Engineer within
 * their tool's reach (never stacked): `ENGINEER_BUFF`.
 */
export function turretBuff(state: HordeState, t: Turret): number {
  return engineersNear(state, t).length > 0 ? 1 + ENGINEER_BUFF : 1;
}

/** Standing Engineers whose tool reaches `t`. */
export function engineersNear(state: HordeState, t: Turret): Defender[] {
  return state.defenders.filter(
    (e) =>
      !e.walking &&
      professionOf(e.loadout) === 'engineer' &&
      Math.hypot(e.x - t.x, e.y - t.y) <= toolOf(e.loadout.secondary!).buffRadius + EPS,
  );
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
        countShell(s, d, slot, id);
        // From now at the latest, so a long-stale time (Extended Mags picked mid-fight on a
        // partly empty gun) can't load a shell every step.
        d.reloadedAt[slot] = Math.max(d.reloadedAt[slot], s.time - STEP) + shellIn(s, d, id);
      }
    } else if (d.ammo[slot] === 0) {
      d.ammo[slot] = magazineOf(s, id, d);
      rearm(s, d, slot, id, d.ammo[slot]);
      armOpener(s, d, slot);
    }
  }
}

/** Speed Loaders (ID-355): a reload of `slot` just ended, so its next shot is the boosted one (only while held). */
function armOpener(s: HordeState, d: Defender, slot: Slot): void {
  if (took(s, 'speed-loaders')) (d.fresh ??= {})[slot] = true;
}

/**
 * Speed Loaders (ID-355): a shell went into shell-loaded gun `id` in `slot`. Once a full magazine's
 * worth has gone in since its last shot the reload counts as ended (as Hand-loads' `rearm` does), so
 * a one-shell top-up never arms the boost. Does nothing while the card is not held.
 */
function countShell(s: HordeState, d: Defender, slot: Slot, id: Held): void {
  if (!took(s, 'speed-loaders')) return;
  const n = (d.loading?.[slot] ?? 0) + 1;
  if (n < magazineOf(s, id, d)) {
    (d.loading ??= {})[slot] = n;
    return;
  }
  forget(d, 'loading', slot);
  armOpener(s, d, slot);
}

/** Drops `slot`'s Speed Loaders mark `key` from `d`, and the record with it once empty. */
function forget(d: Defender, key: 'fresh' | 'loading', slot: Slot): void {
  const rec = d[key];
  if (!rec) return;
  delete rec[slot];
  if (Object.keys(rec).length === 0) delete d[key];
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

/** Marks a round Scavenged Ammo saved `by` a survivor (ID-132), unless one did within `SAVE_CUE.gap` s. */
function savedRound(s: HordeState, by: string): void {
  const last = s.saves.findLast((k) => k.by === by);
  if (last && s.time - last.at < SAVE_CUE.gap) return;
  s.saves.push({ by, at: s.time });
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
 * rifle's, ID-099, ID-101), ignores both. `armour` scales that armour and its minimum (a timed
 * horde's `armourOf`, ID-337).
 */
export function hitDamage(
  e: Enemy,
  damage: number,
  ap = false,
  breach = false,
  /** Armour-piercing (ID-263): the share of armour a squad bullet ignores; 0 = none. */
  ignore = 0,
  armour = 1,
): number {
  // Breaching Rounds (`breach`, ID-356): a boss or mini-boss (the enemies with a boss clock) takes more.
  if (breach && e.horror !== undefined) damage *= 1 + CARD.breach.boss;
  if (ap) return damage;
  // A Hell boss's Shield (ID-222) cuts a bullet like plates do; Breaching Rounds (`breach`)
  // takes its `share` of either cut back, and Armour-piercing (`ignore`) takes its share back too.
  const cut = (factor: number): number =>
    breach || ignore > 0
      ? 1 - (1 - factor) * (breach ? 1 - CARD.breach.share : 1) * (1 - ignore)
      : factor;
  let d = plated(e) ? damage * cut(BOSS_SKILL.plates.factor) : damage;
  if (e.shielded) d *= cut(BOSS_SKILL.shield.factor);
  return e.kind === 'brute'
    ? Math.max(BRUTE.min * armour, d - BRUTE.armour * armour * (1 - ignore))
    : e.kind === 'horror'
      ? Math.max(HORROR.min * armour, d - HORROR.armour * armour * (1 - ignore))
      : d;
}

/**
 * Design §6 Ballistics: each bullet flies one step along its swept path (so a fast one
 * never tunnels) and hits the first enemy it crosses, once; a piercing one goes on to
 * the next within `PIERCE.reach`. Spent, or past its range, it is gone. A squad
 * bullet's hit also sets off the behaviour cards taken (design §8, `cardHit`).
 */
export function fly(s: HordeState, rng: Rng): void {
  const bounces: Bullet[] = [];
  // Worked out once a step: an SMG's trait asks for it on every hit (ID-101).
  const front = wallFront(s);
  // Armour-piercing (ID-263): while an ammo card is held, a squad bullet ignores some armour.
  const pierceIgnore =
    hasTech(s, 'armour-piercing') && TECH_FX.ammoCards.some((id) => took(s, id))
      ? TECH_FX.pierce
      : 0;
  const armour = armourOf(s);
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
          armour,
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
      noteHit(s, hit.enemy, dealt, b.owner);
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
  // An add-on (ID-350) acts beside the held card, but Mk III's burst and chain are the held card's.
  if (holds(s, 'incendiary-rounds')) {
    ignite(s, e);
    // Incendiary Mk III (ID-295): the roll is drawn only here, so no other fight's RNG moves.
    if (mkOf(s, 'incendiary-rounds') === 2 && chance(rng, CARD.burn.burst.chance)) {
      igniteBurst(s, b, e);
    }
  }
  if (holds(s, 'shock-rounds')) shock(s, e);
  if (mkOf(s, 'shock-rounds') === 2) chain(s, b, e, dealt, ignore);
  // Toxin Rounds (ID-285): a hit on an enemy still standing restarts its poison at the card's
  // numbers now; it never stacks. No slick or moat lights (the poison is not fire).
  // A Toxin add-on (ID-350) poisons at its own rate and carries no burst.
  if (holds(s, 'toxin-rounds') && e.hp > 0) {
    const card = took(s, 'toxin-rounds');
    e.toxUntil = s.time + CARD.toxin.seconds;
    e.toxDps = card ? toxDpsOf(s) : CARD.addOn.toxin * shamblerHp(s);
    e.toxBurst = card ? toxBurstOf(s) : undefined;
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
      hitDamage(
        next,
        base * fx.share,
        b.ap === true,
        took(s, 'breaching-rounds'),
        ignore,
        armourOf(s),
      ),
    );
    popOn(s, next, dmg);
    noteHit(s, next, dmg, b.owner);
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
export function reloadAll(s: HordeState): void {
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
 * Shock Rounds (design §8, ID-097): `e`, still standing, is paralysed for its level's
 * time (a heavy kind `CARD.shock.heavy` of it): no moving, no attacking. Not while it is
 * already held (a hit never extends one), nor within `CARD.shock.immune` s after its last
 * paralysis ended.
 */
function shock(s: HordeState, e: Enemy): void {
  if (e.hp <= 0 || stunned(s, e)) return;
  if (e.shockUntil !== undefined && s.time < e.shockUntil + CARD.shock.immune - EPS) return;
  const heavy = CARD.shock.heavyKinds.includes(e.kind);
  // A Shock add-on (ID-350) paralyses for its own time: no level, no Mk.
  const base = took(s, 'shock-rounds')
    ? mkTimes(s, 'shock-rounds', TECH_FX.mk.shock, atLevel(s, 'shock-rounds', CARD.shock.seconds))
    : CARD.addOn.shock;
  const secs = base * (heavy ? CARD.shock.heavy : 1);
  e.shockUntil = s.time + secs;
  e.stunnedUntil = Math.max(e.stunnedUntil, e.shockUntil);
}

/**
 * Wall Machine Gun (ID-264): when due, a burst of `CARD.wallGun.burst` rounds from mid-wall on
 * the outermost built layer, at the nearest enemy outside the camp (the focused one if in
 * reach), each round `gap` px behind the last so they arrive in a train. No spread, so no RNG
 * draw; the rounds' damage makes `gunDps` a second. With nobody in reach it waits.
 */
export function fireWallGun(s: HordeState): void {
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

/** Shock Net's band (ID-264): the wire band (`wireBand`, ID-353); null with no wall. */
export const netBand = wireBand;

/**
 * Shock Net (ID-264): when due, every enemy in the band that a Flashbang could stun and that
 * is past its last net stuns for `CARD.net.seconds`. It reads the Flashbang's test and writes
 * only `stunnedUntil` and `nettedUntil`, never the daze clock (so no Flashbang immunity). A pulse
 * that nets no one waits for the next step; one that does sets the next `every` s on.
 */
export function shockNet(s: HordeState): void {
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

export function fire(s: HordeState, rng: Rng): void {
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
    // A boss's Howl (ID-338): no shots while stunned; the reload above goes on.
    if (howled(s, defender)) continue;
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
    // Long Sight (ID-355) adds its far crit on a gun's shot at an enemy past 60% of the gun's reach.
    const reach = gun ? gunRange(s, defender.walking ? { kind: 'ground' } : post, id) : 0;
    const far = gun ? farCrit(s, Math.hypot(target.x - use.x, target.y - use.y), reach) : 0;
    const crit = critChance(defender, gun, id) + (gun ? gunCrit(id) : 0) + cardCrit(s) + far;
    const critHit = crit > 0 && chance(rng, crit);
    const ownCrit =
      CRIT_DAMAGE + gunCritDamage(id) + cardCritDamage(s) + critDamageOf(defender, id);
    const critTimes = critHit ? ownCrit : 1;
    // A near-ceiling crit's number is orange (ID-262).
    // A hair under, so a sum that is exactly the line in decimals never misses it by rounding.
    const top = critHit && critTimes >= TOP_CRIT - 1e-9;
    // Speed Loaders (ID-355): the first shot after a reload (every pellet of it) hits harder.
    const ready = gun && defender.fresh?.[slot] === true;
    const opener = ready ? 1 + loadersFirst(s) : 1;
    if (ready) forget(defender, 'fresh', slot);
    if (gun) forget(defender, 'loading', slot);
    const plain =
      weapon.damage * s.mods.damage * boost(s, 'damage') * damageFactor(defender, id) * opener;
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
        range: reach,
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
      noteHit(s, target, dmg, defender.id);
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
export function fireTurrets(s: HordeState, rng: Rng): void {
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
 * A Paramedic on the field (ID-149): each survivor on the field recovers the highest-level
 * one's share of max HP a second, up to max (two never stack; always under 0.5% a second).
 */
export function heal(s: HordeState): void {
  const rate = fieldBonus(s.defenders, 'squadHeal');
  if (rate === 0) return;
  for (const d of s.defenders) d.hp = Math.min(d.maxHp, d.hp + rate * d.maxHp * STEP);
}

/** Takes `amount` off `t`'s condition; float noise near 0 (1 − 5 × 0.2) jams it rather than leaving a sliver. */
export function wear(t: Turret, amount: number): void {
  const c = t.condition - amount;
  t.condition = c <= EPS ? 0 : c;
}
