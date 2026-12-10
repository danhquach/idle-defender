// Statuses, damage over time and ground effects (ID-331): stun, shock, scorch, burn,
// toxin, gas, slicks, moat, wire, bleed, spikes, traps.
import type { TrapKind } from './base.ts';
import {
  CARD,
  CARD_MAX_LEVEL,
  IGNITE_CAP,
  IGNITE_FLASH,
  SKILL_FLASH,
  STEP,
  TRAP_RESEARCH,
  TRAP_STRIP,
  TRAPS,
} from './data.ts';
import { TECH_FX } from './techdata.ts';
import { hasWall, segmentAt, wallFront } from './hordefield.ts';
import { atLevel, cardLevel, due, EPS, hasTech, mkTimes, shamblerHp, took } from './hordelookup.ts';
import { popOn } from './hordepops.ts';
import type {
  Bullet,
  Cloud,
  Defender,
  Enemy,
  HordeState,
  Moat,
  Slick,
  Trap,
} from './hordetypes.ts';
import { noteHit } from './tally.ts';

/** An Oil Bomb slick's radius (ID-263): wider with Wide Slick, which writes it at landing. */
export const slickRadius = (k: Pick<Slick, 'radius'>): number => k.radius ?? CARD.oil.radius;

/** Whether Suppressing Fire (ID-235) holds `e` under fire now: slower, a boss's skills too. */
export const underFire = (s: Pick<HordeState, 'time'>, e: Pick<Enemy, 'fireUntil'>): boolean =>
  e.fireUntil !== undefined && !due(s.time, e.fireUntil);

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
export const taken = (s: Pick<HordeState, 'time'>, e: Enemy, dmg: number): number =>
  scorched(s, e) ? dmg * (1 + CARD.cauterise.taken) : dmg;

/**
 * Sets `e` alight at the card's level now (a restart, never a stack) and what fire lights under it
 * (ID-295 shares this with the burst): an unlit Oil Bomb slick (ID-132), a Toxin Canister cloud
 * (ID-286, set off at the next gas step) and a full Tar Moat (ID-264).
 */
export function ignite(s: HordeState, e: Enemy): void {
  e.burnUntil = s.time + CARD.burn.seconds;
  // An Incendiary add-on (ID-350) burns at its own rate: no level, no Mk.
  e.burnDps = took(s, 'incendiary-rounds') ? burnDpsOf(s) : CARD.addOn.burn * shamblerHp(s);
  for (const slick of slicksUnder(s, e)) lightSlick(s, slick);
  for (const c of s.clouds ?? []) if (inOne(c, e)) c.litAt ??= s.time;
  const strip = s.moat ? moatStrip(s) : null;
  if (strip && inStrip(strip, e)) lightMoat(s);
}

/** An Incendiary Mk III burst's damage as a share of a Shambler's HP now (ID-295). */
export const igniteBurstOf = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed'>,
): number => CARD.burn.burst.share * shamblerHp(s);

/**
 * Incendiary Mk III's burst (ID-295), centred on `at`, the enemy a squad bullet just hit: `share` of
 * this wave's Shambler HP (armour ignored as a Frag's blast is; Cauterise applies) on every living
 * enemy within `radius` px, in the camp or out, and each starts burning as if hit. `at` itself is
 * reached only if it still stands (a killing hit already counted its kill). A burst kill is the
 * shooter's. It rolls nothing and sets off no card effect, so it never bursts again. The look is
 * capped at `IGNITE_CAP` at once; the damage never is.
 */
export function igniteBurst(s: HordeState, b: Bullet, at: Enemy): void {
  const fx = CARD.burn.burst;
  if (s.blasts.filter((x) => x.skill === 'ignite').length < IGNITE_CAP) {
    s.blasts.push({ skill: 'ignite', x: at.x, y: at.y, at: s.time, radius: fx.radius });
  }
  const dmg = igniteBurstOf(s);
  for (const e of s.enemies) {
    if (e.hp <= 0 || Math.hypot(e.x - at.x, e.y - at.y) > fx.radius + EPS) continue;
    const hit = taken(s, e, dmg);
    popOn(s, e, hit);
    noteHit(s, e, hit, b.owner);
    e.hp = Math.max(0, e.hp - hit);
    if (e.hp <= 0) s.feats.push({ kind: 'kill', by: b.owner, at: s.time });
    ignite(s, e);
  }
}

/**
 * Whether a Concussion Rounds hit still dazes `e` now (ID-137), until
 * `CARD.concussion.dazeFor` s after it. The bullet that dazes deals its plain damage; any
 * landing after it, the rest of a shotgun's pellets in the same step too, gains.
 */
export const concussed = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.pushedAt !== undefined && s.time - e.pushedAt < CARD.concussion.dazeFor - EPS;

/** Whether Shock Rounds holds `e` paralysed now (ID-097). */
export const shocked = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.shockUntil !== undefined && !due(s.time, e.shockUntil);

/** Whether a Flashbang can stun `e` now (ID-139): not while stunned, nor `immune` s after its last flash. */
export const flashable = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  !stunned(s, e) && s.time >= (e.dazedUntil ?? -Infinity) + CARD.flashbang.immune - EPS;

/** Tar Moat's strip (ID-264, ID-353): the wire band, held or not; null without the card or a wall. */
export function moatStrip(
  s: Pick<HordeState, 'layers' | 'moat'>,
): { from: number; to: number } | null {
  return s.moat ? wireBand(s) : null;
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
export function moatTick(s: HordeState): void {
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
    noteHit(s, e, dmg, 'moat');
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/** Whether Tar Moat slows `e` now (ID-264): the moat is full or lit and `e` stands in it. */
export const moatSlows = (s: Pick<HordeState, 'layers' | 'moat'>, e: Enemy): boolean => {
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
export const slickDps = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed'>,
): number => CARD.oil.burn * shamblerHp(s);

/** Whether Incendiary Rounds still has `e` alight. */
export const burning = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.burnUntil !== undefined && e.burnUntil > 0 && !due(s.time, e.burnUntil);

/**
 * A Molotov fire's damage a second (ID-114, ID-139): `CARD.molotov.burn` of this wave's
 * Shambler HP, so it keeps up with enemy HP as hordes go up.
 */
export const fireDps = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'tech' | 'taken'>,
): number => mkTimes(s, 'molotov', TECH_FX.mk.fire, CARD.molotov.burn) * shamblerHp(s);

/** Whether `e` stands in a Molotov's fire (ID-139): outside the camp only. */
export const inFire = (s: Pick<HordeState, 'fires'>, e: Enemy): boolean =>
  !e.inCamp && s.fires.some((f) => Math.hypot(e.x - f.x, e.y - f.y) <= CARD.molotov.radius + EPS);

/** An Incendiary Rounds burn's damage a second at the card's level (ID-124): its share of this wave's Shambler HP. */
export const burnDpsOf = (
  s: Parameters<typeof cardLevel>[0] &
    Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'tech'>,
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
    Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'tech'>,
): number =>
  mkTimes(s, 'toxin-rounds', TECH_FX.mk.toxin, atLevel(s, 'toxin-rounds', CARD.toxin.share)) *
  shamblerHp(s);

/** What an enemy poisoned by Toxin Rounds bursts for when it dies (ID-285): `CARD.toxin.burst` of this wave's Shambler HP. */
export const toxBurstOf = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'tech' | 'taken'>,
): number => mkTimes(s, 'toxin-rounds', TECH_FX.mk.toxinBurst, CARD.toxin.burst) * shamblerHp(s);

/** Whether Toxin Rounds' poison still runs in `e` (ID-285): the same check ticks it and lets it burst. */
export const poisoned = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.toxUntil !== undefined && !due(s.time, e.toxUntil);

/**
 * Toxin Rounds (ID-285): every poisoned enemy loses its `toxDps` a second, armour ignored, a
 * steady loss like a burn's (no white hit flash).
 */
export function toxin(s: HordeState): void {
  for (const e of s.enemies) {
    if (e.hp <= 0 || !poisoned(s, e)) continue;
    const dmg = taken(s, e, (e.toxDps ?? 0) * STEP);
    popOn(s, e, dmg);
    noteHit(s, e, dmg, 'toxin');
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
export function toxicBursts(s: HordeState): void {
  const dying = s.enemies.filter((e) => e.hp <= 0 && e.toxBurst !== undefined && poisoned(s, e));
  for (const d of dying) {
    s.blasts.push({ skill: 'toxin', x: d.x, y: d.y, at: s.time, radius: CARD.toxin.radius });
    for (const e of s.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - d.x, e.y - d.y) > CARD.toxin.radius + EPS) continue;
      const dmg = taken(s, e, d.toxBurst!);
      popOn(s, e, dmg);
      noteHit(s, e, dmg, 'toxin');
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
export function gas(s: HordeState): void {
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
      noteHit(s, e, dmg, 'canister');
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
    noteHit(s, e, dmg, 'canister');
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/** Whether a flashbang still holds `e` (fight time, so it waits out picks too). */
export const stunned = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  !due(s.time, e.stunnedUntil);

/** Whether a boss's Howl (ID-338, timed hordes) still holds survivor `d`: no shots, no throws. */
export const howled = (s: Pick<HordeState, 'time'>, d: Pick<Defender, 'stunnedUntil'>): boolean =>
  d.stunnedUntil !== undefined && !due(s.time, d.stunnedUntil);

/** Whether a flashbang's daze still holds `e` (ID-107): the view's ring of stars. */
export const dazed = (s: Pick<HordeState, 'time'>, e: Enemy): boolean =>
  e.dazedUntil !== undefined && !due(s.time, e.dazedUntil);

/**
 * Design §4, as built ID-019: each molotov fire burns every enemy inside it at `fireDps`
 * (ID-114) until it goes out; the flash of a skill fades after `SKILL_FLASH`. Design §8: an enemy set
 * alight by Incendiary Rounds burns at the rate the hit that lit it gave (`burnDps`).
 */
export function burn(s: HordeState): void {
  for (const e of s.enemies) {
    if (!burning(s, e)) continue;
    const dps = e.burnDps ?? CARD.burn.share[CARD_MAX_LEVEL - 1]! * shamblerHp(s);
    const dmg = taken(s, e, dps * STEP);
    popOn(s, e, dmg);
    noteHit(s, e, dmg, 'burn');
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
    noteHit(s, e, dmg, 'oil');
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
        noteHit(s, e, dmg, 'molotov');
        e.hp = Math.max(0, e.hp - dmg);
        e.burnt = (e.burnt ?? 0) + dmg;
      }
    }
  }
}

/**
 * Barbed Wire (design §8): the band `CARD.wire.from`–`CARD.wire.to` px in front of the
 * outermost layer with a segment built, standing or not (the coils are out in the field,
 * so they stay put as it falls); null without the card or a built layer.
 */
export function barbedWire(
  s: Pick<HordeState, 'taken' | 'layers'>,
): { from: number; to: number } | null {
  return took(s, 'barbed-wire') ? wireBand(s) : null;
}

/**
 * The wire band's x-range whether or not Barbed Wire is held (ID-353): where the coils lie, and
 * where Tar Moat's tar does; null with no built layer.
 */
export function wireBand(s: Pick<HordeState, 'layers'>): { from: number; to: number } | null {
  if (!hasWall(s)) return null;
  const front = wallFront(s);
  return { from: front + CARD.wire.from, to: front + CARD.wire.to };
}

/**
 * Barbed Wire's row under `e`, which stands in the band (ID-090): the first time `e` is in
 * a working row, the row loses its kind's wear (ID-104), never below 0, and breaks at 0
 * (ID-236). Whether that row still slows: a row the crossing broke slows no one, `e` included.
 */
export function wearWire(s: HordeState, e: Enemy): boolean {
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
export function bleed(s: HordeState): void {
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
    noteHit(s, e, dmg, 'wire');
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
export function roundBleed(s: HordeState): void {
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
    noteHit(s, e, dmg, 'bleed');
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/**
 * Spiked Wall (ID-263): a Crawler climbing a standing wall segment loses `TECH_FX.spikes` of
 * this wave's Shambler HP a second, a steady loss like a bleed's.
 */
export function spikes(s: HordeState): void {
  if (!hasTech(s, 'spiked-wall')) return;
  const hit = TECH_FX.spikes * shamblerHp(s) * STEP;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.climbUntil === 0) continue;
    const dmg = taken(s, e, hit);
    popOn(s, e, dmg);
    noteHit(s, e, dmg, 'spikes');
    e.hp = Math.max(0, e.hp - dmg);
    e.burnt = (e.burnt ?? 0) + dmg;
  }
}

/**
 * Barbed Wire's rows heal (ID-236): each gains its level's `CARD.wire.heal` of its max HP a
 * second up to its max, a broken one included; a broken row works again once back at
 * `CARD.wire.back` of its max.
 */
export function mendWire(s: HordeState): void {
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
export function springTraps(s: HordeState): void {
  for (const e of s.enemies) {
    const t = trapUnder(s, e);
    if (!t || t.durability <= 0 || t.hit.includes(e.id)) continue;
    t.hit.push(e.id);
    t.durability -= 1;
    const dmg = taken(s, e, trapStats(s, t.kind).damage);
    popOn(s, e, dmg);
    noteHit(s, e, dmg, 'trap');
    e.hp = Math.max(0, e.hp - dmg);
  }
}

/**
 * Speed factor for `e`: the slow of the trap it stands in, if it triggered that trap.
 * An enemy that triggered barbed wire stays caught until it leaves the cell, even if
 * that trigger (or a later one) broke the wire; a broken trap catches no one new.
 */
export function trapSlow(s: HordeState, e: Enemy): number {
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
