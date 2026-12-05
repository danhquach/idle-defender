import type { Held } from './armoury.ts';
import { type Base, postXY, spotOf } from './base.ts';
import { levelUp, postUsable } from './cards.ts';
import {
  BANK_CAP,
  BOSS_SKILL,
  type BossSkill,
  CAMP,
  CARD,
  COLUMNS,
  CRAWLER,
  ELITE,
  ENEMIES,
  ENEMY_RADIUS,
  FALL_WARNING,
  FIELD,
  GAP_SENSE,
  HORROR,
  MAX_CONDITION,
  MID_SWAP,
  MUTANTS,
  PERK,
  type PerkId,
  SCREAMER,
  SEGMENT_HEIGHT,
  SEGMENTS,
  SEPARATION_SPEED,
  SHIELD,
  SPEWER,
  STEP,
  SWARM,
  SWOLLEN,
  TECH_FX,
  TIMED,
  TIMED_SKILLS,
  TURRET,
  WALK_SPEED,
  WALL,
} from './data.ts';
import { isGun, professionOf, toolOf } from './loadout.ts';
import { nextWaveDue, wavePace } from './pacing.ts';
import { openReplace } from './replace.ts';
import {
  arrivalAt,
  capRoom,
  clockOf,
  clockOut,
  dueWithin,
  inSurge,
  newClock,
  spawnRate,
  stageAt,
  timedWon,
  walkOf,
  wireCrowd,
} from './timedhorde.ts';
import { chance, int, type Rng, rngFrom } from './rng.ts';
import { damageTaken, dodgeChance, fieldBonus, fieldMaxHp, maxHpOf } from './stats.ts';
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
} from './waves.ts';
import {
  charging,
  clockScale,
  enraged,
  firstAt,
  landDrums,
  mutate,
  roared,
  shieldAura,
  wallTarget,
  withSquadSkills,
} from './hordeboss.ts';
import {
  barbedWire,
  bleed,
  burn,
  gas,
  inFire,
  mendWire,
  moatSlows,
  moatTick,
  roundBleed,
  slicksUnder,
  spikes,
  springTraps,
  stunned,
  toxicBursts,
  toxin,
  trapSlow,
  underFire,
  wearWire,
} from './hordeeffects.ts';
import { breach, place, radiusOf, segmentAt, wallFront } from './hordefield.ts';
import {
  atLevel,
  cardArmour,
  cardMedkit,
  cardLevel,
  due,
  EPS,
  hasTech,
  magazineOf,
  perkFactor,
  rushEnd,
  took,
  wallTechShare,
} from './hordelookup.ts';
import { addPop } from './hordepops.ts';
import {
  engineersNear,
  fire,
  fireTurrets,
  fireWallGun,
  fly,
  heal,
  reloadAll,
  shockNet,
  turretState,
  wear,
} from './hordeshots.ts';
import { blowFrags, land, landTar, throwBack, throwHeld, throwTar } from './hordethrow.ts';
import type {
  Defender,
  DefenderSpec,
  Enemy,
  HordeSetup,
  HordeState,
  Layer,
  MoveResult,
  Post,
  Segment,
  Trap,
  Turret,
} from './hordetypes.ts';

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
    timed = false,
    freeSkills,
    tech = [],
    bosses: given = hordeBosses(hordeNumber, harder),
  } = setup;
  // A timed horde's bosses (ID-338) carry the squad skills their horde earns.
  const bosses = timed ? withSquadSkills(given, hordeNumber) : given;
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
  // A timed horde (ID-336) sends its whole budget on one clock; the wave path sends wave 1's.
  const clock = timed
    ? newClock(
        hordeNumber,
        bosses.some((b) => !b.elite),
        theme,
      )
    : undefined;
  const toSpawn = clock
    ? clock.total
    : waveEnemies({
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
      const max = wireMax(
        1,
        clock ? dueWithin(clock, 0, CARD.wire.window) : toSpawn,
        tech.includes('thick-coils') ? TECH_FX.wireHp : 1,
      );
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
    bosses: bosses.map((b) => ({
      ...b,
      id: null,
      ...(clock ? { at: arrivalAt(b, waveCount(hordeNumber), clock.seconds) } : {}),
    })),
    ...(harder ? { harder: true as const } : {}),
    ...(clock ? { timed: clock } : {}),
    ...(freeSkills ? { freeSkills: { power: freeSkills.power } } : {}),
    swarm: clock ? inSurge(clock.seconds, clock.surges, 0) : harder && swarmWave(hordeNumber, 1),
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
 * The base after a fight: each built segment keeps the fight's HP, rounded up (a
 * sliver left standing stays standing) and capped at the base's max HP (so an
 * in-fight Bulwark never sticks); under Fortify, scaled back by its factor first.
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
  if (s.timed) spawnTimed(s, rng);
  else spawn(s, rng);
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
  landFlung(s);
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
  if (s.timed) advanceClock(s);
  else advanceWave(s);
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
  delete s.drums;
  delete s.fumes;
  delete s.flung;
}

/**
 * A boss or mini-boss arrives (one RNG draw for its row), at its wave's HP times its spec's;
 * the timed path (ID-336) shares it and gives the HP of the stage as `hp`.
 */
function bringBoss(
  s: HordeState,
  b: HordeState['bosses'][number],
  i: number,
  rng: Rng,
  hp?: number,
): Enemy {
  const e = place(s, b.kind, s.spawnX ?? FIELD.right, 0);
  if (b.elite) e.elite = true;
  const r = radiusOf(e);
  e.y = int(rng, Math.ceil(r), Math.floor(FIELD.height - r));
  e.hp = e.maxHp = Math.round((hp ?? e.hp) * b.hp);
  b.id = e.id;
  const next: Partial<Record<BossSkill, number>> = {};
  for (const k of b.skills) {
    const at = TIMED_SKILLS.includes(k)
      ? firstAt(k, s.time, s.timed && !b.elite ? clockScale(s.hordeNumber) : 1)
      : undefined;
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
  return e;
}

function spawn(s: HordeState, rng: Rng): void {
  if (due(s.time, s.breakUntil)) {
    s.bosses.forEach((b, i) => {
      if (b.id !== null || b.wave !== s.wave) return;
      bringBoss(s, b, i, rng);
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

/**
 * A timed horde's spawns (ID-336, design "Timed hordes" part 2), in a step at clock `t`: the
 * surge flag; each boss and mini-boss whose time has come (HP of its stage, not the clock's,
 * and no live cap); then the plain enemies the curve owes (the last step owes all that is
 * left), each drawing what a wave spawn draws: its kind, then its row. At the live cap an
 * enemy waits in `owed`; those still unsent when the clock ends are dropped.
 */
function spawnTimed(s: HordeState, rng: Rng): void {
  const c = s.timed!;
  const t = clockOf(s);
  s.swarm = inSurge(c.seconds, c.surges, t);
  s.bosses.forEach((b, i) => {
    if (b.id !== null || b.at === undefined || t < b.at - EPS) return;
    bringBoss(
      s,
      b,
      i,
      rng,
      enemyHp(b.kind, s.hordeNumber, b.wave, s.hpScale) * (b.elite ? 1 : TIMED.bossHp),
    );
  });
  if (clockOut(s)) {
    if (c.dropped === undefined && c.sent < c.total) {
      c.dropped = c.total - c.sent;
      c.owed = 0;
    }
    s.toSpawn = 0;
    return;
  }
  c.owed =
    t + STEP >= c.seconds - EPS
      ? c.total - c.sent
      : Math.min(c.total - c.sent, c.owed + spawnRate(c, t) * STEP);
  const scale = s.theme ? themeScale(s.theme, s.hordeNumber, false) : null;
  while (c.owed >= 1 && c.sent < c.total && capRoom(s) > 0) {
    const kind = s.theme
      ? themeKind(s.theme, rng())
      : waveMix(s.hordeNumber).length > 1
        ? kindFor(s.hordeNumber, rng(), s.swarm)
        : 'shambler';
    const r = ENEMIES[kind].radius;
    const e = place(s, kind, s.spawnX ?? FIELD.right, int(rng, r, FIELD.height - r));
    if (scale && scale.hp !== 1) e.hp = e.maxHp = Math.round(e.hp * scale.hp);
    if (s.swarm) e.surge = true;
    c.owed -= 1;
    c.sent += 1;
  }
  s.toSpawn = c.total - c.sent;
}

/**
 * Poison pools (ID-222): a glob that lands becomes a pool; each survivor within
 * `BOSS_SKILL.poison.radius` px of a pool loses `BOSS_SKILL.poison.rate` of max HP a second
 * (once, in overlapping pools), straight off HP, less with Gas Masks.
 */
function poison(s: HordeState): void {
  if (!s.globs && !s.pools && !s.drums && !s.fumes) return;
  // Toxic Bomb (ID-338): drums land as clouds, ended clouds go.
  if (s.drums || s.fumes) landDrums(s);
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
  // A harmless cloud (a broken throw's) hurts nobody.
  const clouds = s.fumes?.filter((f) => !f.harmless) ?? [];
  if ((!s.pools || s.pools.length === 0) && clouds.length === 0) return;
  const factor = took(s, 'gas-masks') ? 1 - CARD.gasMasks.cut : 1;
  for (const d of s.defenders) {
    if (d.hp <= 0) continue;
    const inside = (s.pools ?? []).some(
      (p) => Math.hypot(d.x - p.x, d.y - p.y) <= BOSS_SKILL.poison.radius + EPS,
    );
    const gassed = clouds.some(
      (f) => Math.hypot(d.x - f.x, d.y - f.y) <= BOSS_SKILL.toxic.radius + EPS,
    );
    if (!inside && !gassed) continue;
    const before = d.hp;
    // In a cloud and a pool at once, the stronger rate only (ID-338).
    const rate = gassed
      ? Math.max(inside ? BOSS_SKILL.poison.rate : 0, BOSS_SKILL.toxic.rate)
      : BOSS_SKILL.poison.rate;
    d.hp = Math.max(0, d.hp - rate * d.maxHp * STEP * factor);
    // Adrenaline (ID-245): a Poison tick is always the light boost.
    if (d.hp < before) {
      d.hitBy = 'horror';
      startRush(s, d, false);
      medkit(s, d);
    }
    // Gas Masks (ID-356): a survivor standing in a Poison pool (not a cloud alone) heals.
    if (inside && took(s, 'gas-masks')) {
      d.hp = Math.min(d.maxHp, d.hp + CARD.gasMasks.heal * d.maxHp * STEP);
    }
  }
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
 * Where a flung enemy comes down (ID-338): the wall's face on the outermost standing segment
 * nearest its row, else where it was lifted from. The view draws its arc to it (ID-340).
 */
export function flungLanding(
  s: Pick<HordeState, 'layers'>,
  f: Pick<NonNullable<HordeState['flung']>[number], 'enemy' | 'row' | 'fromX' | 'fromY'>,
): { x: number; y: number; target: ReturnType<typeof wallTarget> } {
  const target = wallTarget(s, f.row);
  if (!target) return { x: f.fromX, y: f.fromY, target };
  return {
    x: target.layer.x + WALL.depth + standOff(f.enemy),
    y: (target.segment.index + 0.5) * SEGMENT_HEIGHT,
    target,
  };
}

/**
 * Enemies a boss's Fling threw land (ID-338): each on the outermost standing wall segment nearest
 * its row (re-read now, the wall may have changed), at the wall's face with its HP and statuses,
 * past the wire, tar and slicks, and the segment takes `BOSS_SKILL.fling.damage`. With every wall
 * down it comes down where it was lifted from.
 */
function landFlung(s: HordeState): void {
  if (!s.flung) return;
  const air: NonNullable<HordeState['flung']> = [];
  for (const f of s.flung) {
    if (!due(s.time, f.lands)) {
      air.push(f);
      continue;
    }
    const e = f.enemy;
    const { x, y, target } = flungLanding(s, f);
    e.x = x;
    e.y = y;
    if (target) hitSegment(s, target.layer, target.segment, BOSS_SKILL.fling.damage);
    e.inCamp = s.layers.every((l) => e.x < l.x + WALL.depth);
    s.enemies.push(e);
  }
  if (air.length > 0) s.flung = air;
  else delete s.flung;
}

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
 * Momentum (ID-245): a counted kill (every enemy `removeDead` pays for). A boss or mini-boss
 * refills every survivor's throws (ID-356); every `CARD.momentum.kills` kills reload every gun.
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
  if (s.timed) {
    // A timed horde (ID-336): one multiplier (`xpScale`, a theme's inside it) on a plain kill.
    if (e.horror || e.elite || e.wave === undefined) return base;
    const owed = base * s.timed.xp + (s.xpCarry ?? 0);
    const whole = Math.floor(owed + 1e-9);
    s.xpCarry = owed - whole;
    return whole;
  }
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
  // A timed horde (ID-337): every kind walks faster by horde, and no walk passes `speedMax`.
  // `TIMED.rush` (ID-341): once the clock is out every enemy walks that much faster (2 as it ships).
  const walk = walkOf(s) * (clockOut(s) ? TIMED.rush : 1);
  const maxWalk = TIMED.speedMax * STEP;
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
    const charge = charging(s, e);
    const raw =
      ENEMIES[e.kind].speed *
      STEP *
      (slowed ? 1 - wireSlow : 1) *
      (s.slicks.length > 0 && slicksUnder(s, e).length > 0 ? 1 - CARD.oil.slow : 1) *
      // Tar Moat (ID-264, ID-353): the strip in the wire band.
      (s.moat !== undefined && moatSlows(s, e) ? 1 - CARD.moat.slow : 1) *
      // Molotov's cost (ID-139): the flames drive enemies on.
      (s.fires.length > 0 && inFire(s, e) ? 1 + CARD.molotov.panic : 1) *
      trapSlow(s, e) *
      screamed(screamers, e) *
      (roared(s, e) ? 1 + BOSS_SKILL.roar.speed : 1) *
      (charge ? HORROR.charge.speed : 1) *
      (enraged(e) ? 1 + BOSS_SKILL.enrage.speed : 1) *
      (underFire(s, e) ? 1 - (e.horror ? CARD.suppress.bossSlow : CARD.suppress.slow) : 1) *
      walk;
    // A boss's Charge is exempt from the cap.
    const speed = s.timed && !charge ? Math.min(maxWalk, raw) : raw;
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

/** The least time between two hit marks on one segment (ID-072); its flash lasts 0.25 s. */
export const HIT_MARK_GAP = 0.4;

/** Takes `damage` off a standing segment; only the damage it actually takes wears its turret. */
function hitSegment(s: HordeState, layer: Layer, segment: Segment, hit: number): void {
  if (segment.hp <= 0) return;
  // Bulwark (ID-351, Sandbags' effect, ID-132): the outermost built layer takes less of every hit.
  const damage = sandbagged(s, layer)
    ? hit * (1 - atLevel(s, 'bulwark', CARD.bulwark.shield))
    : hit;
  // What it lost (ID-082), on its camp-side face, away from the enemies striking it.
  const y = (segment.index + 0.5) * SEGMENT_HEIGHT;
  const lost = Math.min(damage, segment.hp);
  addPop(s, layer.x, y, lost, false, 'wall', `w${layer.column}:${segment.index}`);
  wearMounted(s, layer.column, segment.index, Math.min(damage, segment.hp));
  segment.hp = Math.max(0, segment.hp - damage);
  if (damage > 0) startWallRush(s);
  // A crowd hitting one segment starts a new flash at most every HIT_MARK_GAP s, so it
  // never stays washed out over the damage it shows (ID-072).
  if (damage > 0 && !(s.time - (segment.hitAt ?? -Infinity) < HIT_MARK_GAP)) segment.hitAt = s.time;
}

/** Whether Bulwark (ID-351) shields `layer` (and bags stand in front of it): held, and `layer` is the outermost built one. */
export const sandbagged = (s: Pick<HordeState, 'taken' | 'layers'>, layer: Layer): boolean =>
  took(s, 'bulwark') && layer.x + WALL.depth >= wallFront(s) - EPS;

/**
 * Bulwark's cover (ID-351): the share of each hit a survivor on the line doesn't take, 0 unless it is held
 * and the outermost built layer has no broken segment (a built one at 0 HP).
 */
export const coverOf = (s: Pick<HordeState, 'taken' | 'layers' | 'cardLevels'>): number =>
  took(s, 'bulwark') &&
  !s.layers.some(
    (l) =>
      l.x + WALL.depth >= wallFront(s) - EPS &&
      l.segments.some((g) => g.kind !== null && g.hp <= 0),
  )
    ? atLevel(s, 'bulwark', CARD.bulwark.cover)
    : 0;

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
 * the profession's and Vests & Medkits' armour (ID-131, ID-354) off, then the auto medkit. A hit that would drop a Paramedic
 * above 1 HP to 0 may leave them at 1 HP instead (`dodgeChance`, ID-149); rolled only then.
 */
function hurt(s: HordeState, d: Defender, damage: number, rng: Rng): void {
  const before = d.hp;
  const hit = damageTaken(d, damage * (1 - coverOf(s)), cardArmour(s));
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
  medkit(s, d);
}

/**
 * Adrenaline (ID-245): a survivor lost HP, so the squad fires faster for `CARD.rush.seconds`.
 * A running boost is only refreshed (its start, speaker and size stay; a heavy hit renews the
 * heavy window, a light one never extends it); otherwise a new one starts at `at`.
 * A hit on the wall (`wall`, ID-356) has a window of its own, `wallUntil`: it never touches
 * the survivor windows, and a wall-only boost starts with `until` already over (`wall` set).
 */
function startRush(s: HordeState, d: Defender, heavy: boolean, wall = false): void {
  if (!took(s, 'adrenaline-rush')) return;
  const until = s.time + CARD.rush.seconds;
  const r = s.rush;
  if (wall) {
    if (r !== undefined && !due(s.time, rushEnd(r))) {
      r.wallUntil = until;
      return;
    }
    // A wall-only start: `wall` tells the view it is no survivor's hit (no chatter line).
    s.rush = { at: s.time, by: d.id, wall: true, until: s.time, wallUntil: until };
    return;
  }
  // A survivor hit tests the survivor window only: a wall-only boost running doesn't swallow
  // its start (cues, speaker, size), and the wall window is carried over.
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
    ...(r?.wallUntil !== undefined && !due(s.time, r.wallUntil) ? { wallUntil: r.wallUntil } : {}),
  };
}

/** Adrenaline (ID-356): the wall took damage; the first survivor standing is the one who calls it. */
function startWallRush(s: HordeState): void {
  if (!took(s, 'adrenaline-rush')) return;
  const d = s.defenders.find((x) => x.hp > 0);
  if (d) startRush(s, d, false, true);
}

/**
 * The auto medkit of Vests & Medkits (ID-354): a hit left `d` standing under `CARD.vests.below` of
 * their max HP, and they have not used theirs this fight (tracked by id, so a survivor swapped in
 * has their own): they heal the level's share of max HP at once, up to max. A survivor already
 * under the line when the card is picked uses it on their next hit that leaves them under it.
 */
function medkit(s: HordeState, d: Defender): void {
  const share = cardMedkit(s);
  if (share === 0 || d.hp <= 0 || d.hp >= d.maxHp * CARD.vests.below) return;
  const used = (s.medkitUsed ??= []);
  if (used.includes(d.id)) return;
  used.push(d.id);
  d.hp = Math.min(d.maxHp, d.hp + share * d.maxHp);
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

/**
 * A timed horde's win and stage change (ID-336): won once the clock is out, the field clear
 * and every boss come and gone; else the stage the clock moves into next step (rarity, the
 * wire's rows and the loss share follow `s.wave`). No break, nothing waits.
 */
function advanceClock(s: HordeState): void {
  if (timedWon(s)) {
    // A jump may leave the stage behind: a won fight holds them all.
    s.wave = s.waveCount;
    s.outcome = 'won';
    return;
  }
  const stage = stageAt(s.timed!.seconds, s.waveCount, clockOf(s) + STEP);
  if (stage === s.wave) return;
  s.wave = stage;
  resizeWire(s);
  for (const row of s.wire) row.hit = [];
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
  // A timed horde (ID-336): the enemies standing plus those due in the next `CARD.wire.window` s.
  if (s.timed) {
    return wireMax(
      cardLevel(s, 'barbed-wire'),
      wireCrowd(s, CARD.wire.window),
      hasTech(s, 'thick-coils') ? TECH_FX.wireHp : 1,
    );
  }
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
export function resizeWire(s: HordeState): void {
  const max = wireFull(s);
  for (const row of s.wire) {
    row.durability = (row.durability / row.max) * max;
    row.max = max;
  }
}
