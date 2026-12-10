// Throwables and mortars (ID-331): held items, throws, landings, frag and bomb damage.
import { CARD, FIELD, SKILLS, WALL } from './data.ts';
import { TECH_FX } from './techdata.ts';
import { flashable, gasBurstOf, howled, taken } from './hordeeffects.ts';
import { wallFront } from './hordefield.ts';
import {
  atLevel,
  bombRadius,
  due,
  EPS,
  fireSeconds,
  flashRadius,
  fragRadius,
  gasSeconds,
  hasTech,
  loadersFactor,
  mkOf,
  mkTimes,
  shamblerHp,
  skillBoost,
  skillPower,
  stunSeconds,
  took,
} from './hordelookup.ts';
import { popOn } from './hordepops.ts';
import type {
  Defender,
  Enemy,
  Grenade,
  HordeState,
  Slick,
  Throwable,
  UpgradeId,
} from './hordetypes.ts';
import { noteHit } from './tally.ts';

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

/** Momentum (ID-356): a boss or mini-boss death refills every survivor's throws to full (absent = full). */
export function throwBack(s: HordeState): void {
  for (const d of s.defenders) {
    delete d.throws;
    delete d.throwBackAt;
  }
}

/** The throwable card the squad holds (ID-139: one slot), or null. */
export function heldThrowable(s: Pick<HordeState, 'taken'>): Throwable | null {
  if (took(s, 'frag-grenades')) return 'frag';
  if (took(s, 'flashbang')) return 'flashbang';
  if (took(s, 'molotov')) return 'molotov';
  return took(s, 'toxin-canister') ? 'canister' : null;
}

const THROW_OF: Readonly<Partial<Record<UpgradeId, Throwable>>> = {
  'frag-grenades': 'frag',
  flashbang: 'flashbang',
  molotov: 'molotov',
  'toxin-canister': 'canister',
};

/** The throwable slot's add-on (ID-350) as the item it throws, or null with none. */
export function addOnThrowable(s: Pick<HordeState, 'addOn'>): Throwable | null {
  const id = s.addOn?.throw;
  return id === undefined ? null : (THROW_OF[id] ?? null);
}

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
export function throwHeld(s: HordeState): void {
  const item = heldThrowable(s);
  if (item === null || s.nextThrowAt === undefined || !due(s.time, s.nextThrowAt)) return;
  const c = CARD[item];
  for (const d of s.defenders) restock(s, d, c.every);
  // A survivor a boss's Howl holds (ID-338) throws nothing.
  const throwers = onTheLine(s).filter((d) => carried(d) > 0 && !howled(s, d));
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
  // The slot's add-on (ID-350) rides on the throw and lands where it lands.
  const plus = addOnThrowable(s);
  if (plus !== null) s.grenades[s.grenades.length - 1]!.plus = plus;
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
export function throwTar(s: HordeState): void {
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
export function landTar(s: HordeState): void {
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
  flashAt(s, g.x, g.y, g.reach ?? CARD.flashbang.radius, seconds, g.reach);
}

/**
 * A Flashbang's landing at `(x, y)` (ID-139): a white pop `radius` px wide (the card's own when
 * absent) and every enemy within `reach` it can stun is stunned for `seconds`. The Flashbang add-on
 * (ID-350) lands the same way at its own seconds.
 */
function flashAt(
  s: HordeState,
  x: number,
  y: number,
  reach: number,
  seconds: number,
  radius?: number,
): void {
  s.blasts.push({
    skill: 'flashbang',
    x,
    y,
    at: s.time,
    ...(radius !== undefined ? { radius } : {}),
  });
  for (const e of s.enemies) {
    if (e.hp <= 0 || !flashable(s, e)) continue;
    if (Math.hypot(e.x - x, e.y - y) > reach + EPS) continue;
    e.dazedUntil = s.time + seconds;
    e.stunnedUntil = Math.max(e.stunnedUntil, e.dazedUntil);
  }
}

/**
 * The throwable slot's add-on landing beside the held throw's own (ID-350), with the numbers of
 * `CARD.addOn`: Frag bursts within the Frag radius (armour ignored), Flashbang stuns within its
 * radius, Molotov leaves a small fire and Canister a small cloud, both at the full radius. A fire
 * is a fire on `s.fires`, so it lights a slick, a cloud and the moat as any Molotov fire does.
 */
function landPlus(s: HordeState, g: Grenade): void {
  const fx = CARD.addOn;
  switch (g.plus) {
    case 'frag': {
      const damage = fx.frag * shamblerHp(s);
      for (const e of s.enemies) {
        if (e.hp <= 0 || Math.hypot(e.x - g.x, e.y - g.y) > CARD.frag.radius + EPS) continue;
        const dmg = taken(s, e, damage);
        popOn(s, e, dmg);
        noteHit(s, e, dmg, 'frag');
        e.hp = Math.max(0, e.hp - dmg);
      }
      // The held throw is gone on landing, so the burst is drawn as a bomb's fireball of the Frag
      // radius (not an 'ignite' one, which counts toward IGNITE_CAP).
      s.blasts.push({ skill: 'airstrike', x: g.x, y: g.y, at: s.time, radius: CARD.frag.radius });
      break;
    }
    case 'flashbang':
      flashAt(s, g.x, g.y, CARD.flashbang.radius, fx.flash);
      break;
    case 'molotov':
      s.fires.push({
        x: g.x,
        y: g.y,
        at: s.time,
        until: s.time + fx.fire.seconds,
        factor: fx.fire.burn / CARD.molotov.burn,
      });
      break;
    case 'canister':
      (s.clouds ??= []).push({
        x: g.x,
        y: g.y,
        at: s.time,
        until: s.time + fx.cloud.seconds,
        share: fx.cloud.share,
        burst: fx.cloud.burst,
      });
      break;
  }
}

/**
 * Each Frag Grenade landing bursts for `fragDamage` (a share of this wave's Shambler HP,
 * ID-124; armour doesn't reduce it) on every enemy within its reach; a Flashbang or Molotov
 * lands as `landItem` says.
 */
export function blowFrags(s: HordeState): void {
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
      landPlus(s, g);
      continue;
    }
    // The burst and reach are the ones it was thrown with (ID-284).
    const damage = CARD.frag.share * (g.dmg ?? 1) * hp;
    const reach = g.reach ?? CARD.frag.radius;
    for (const e of s.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - g.x, e.y - g.y) <= reach + EPS) {
        const dmg = taken(s, e, damage);
        popOn(s, e, dmg);
        noteHit(s, e, dmg, 'frag');
        e.hp = Math.max(0, e.hp - dmg);
      }
    }
    landPlus(s, g);
  }
}

/** A Frag Grenade's burst (ID-124): `CARD.frag.share` of this wave's Shambler HP. */
export const fragDamage = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'tech' | 'taken'>,
): number => mkTimes(s, 'frag-grenades', TECH_FX.mk.frag, CARD.frag.share) * shamblerHp(s);

/**
 * An airstrike bomb's hit (ID-139): `SKILLS.airstrike.share` of this wave's Shambler HP, so it
 * keeps up with the hordes as Molotov's fires (ID-114) and Frag Grenades (ID-124) do, at the
 * skill's power (ID-100).
 */
export const bombDamage = (
  s: Pick<HordeState, 'hordeNumber' | 'wave' | 'hpScale' | 'timed' | 'freeSkills' | 'tech'>,
): number => {
  const base = SKILLS.airstrike.share * shamblerHp(s) * skillPower(s);
  // Firepower (ID-291) is the last factor, so a fight without it keeps its exact float.
  return skillBoost(s, 'airstrike') === 1 ? base : base * skillBoost(s, 'airstrike');
};

/**
 * Design §4, ID-041: each airstrike bomb that lands hits every enemy within its radius at
 * once for `bombDamage`, and flashes.
 */
export function land(s: HordeState): void {
  const landed = s.incoming.filter((i) => due(s.time, i.at));
  if (landed.length === 0) return;
  s.incoming = s.incoming.filter((i) => !due(s.time, i.at));
  const damage = bombDamage(s);
  const radius = bombRadius(s);
  for (const i of landed) {
    // A widened blast (Airstrike Firepower, ID-291) carries its radius; an unresearched one has no key.
    s.blasts.push({
      skill: 'airstrike',
      x: i.x,
      y: i.y,
      at: s.time,
      ...(radius === SKILLS.airstrike.radius ? {} : { radius }),
    });
    for (const e of s.enemies) {
      if (e.hp <= 0 || Math.hypot(e.x - i.x, e.y - i.y) > radius + EPS) continue;
      const dmg = taken(s, e, damage);
      popOn(s, e, dmg);
      noteHit(s, e, dmg, 'airstrike');
      e.hp = Math.max(0, e.hp - dmg);
    }
  }
}

/** Whether `a` is nearer the wall than `b`: the lower x, then the lower id. */
export const nearer = (a: Enemy, b: Enemy): boolean => a.x < b.x || (a.x === b.x && a.id < b.id);

/**
 * The enemy of `live` whose circle of `radius` px covers the most of them, itself counted; ties to the
 * one nearest the wall, then the lowest id. Filed in cells (`crowdCells`), so a crowd costs its
 * neighbours, not its square. Undefined with none.
 */
export function densest(s: HordeState, live: readonly Enemy[], radius: number): Enemy | undefined {
  const cells = crowdCells(s, radius);
  const field = new Set(live);
  let best: Enemy | undefined;
  let bestCount = 0;
  for (const e of live) {
    const count = 1 + crowdAround(cells, e, radius, (o) => !field.has(o));
    if (count > bestCount || (count === bestCount && best && nearer(e, best))) {
      [best, bestCount] = [e, count];
    }
  }
  return best;
}
