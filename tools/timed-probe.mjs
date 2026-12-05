// The timed-horde probe (ID-341): plays a squad at a share of Recommended Power through
// `playSquadHorde` with a read-only observer, for a spec file (JSON), in ONE process.
//   nice -n 19 node --experimental-strip-types tools/timed-probe.mjs <spec.json>
// Spec: { name, timed, overrides?, scenarios, rec?, campaign?, parity?, hell?, hold?, out? }
//   timed     the in-memory flag (setTimedHordes) for every fight of the row
//   overrides deep-merged, in place, onto exported objects before anything is played, keyed
//             "<module>.<export>" with module one of data, modes, hordeonly, squadpower, e.g.
//             { "data.TIMED": { "ramp": { "peakAt": 0.85 } } }; arrays merge by index
//   scenarios [{ label, mode, n, share, seeds, ref?, size? }]: `ref` adds the reference player's research
//             (`withRef`), `size` builds a squad of that many (default 6); the expected squad nearest `share` x Recommended
//             Power (Normal: `squadAt` levels, as the Recommended Power balance test picks it;
//             a higher mode: `squadAbove`); seeds 1..seeds, seed = s x 101
//   rec       also print the largest step of Recommended Power between neighbouring hordes (1-150)
//   campaign  { seeds, last, worstLuck?, fixed?, floors? }: `playSquadCampaign(i x 1000, last)` for seeds 1..seeds: first-try
//             wins at every horde, fights, fight seconds, hours (fight s + `fixed` s a fight, default 60) and, at the
//             hordes in `floors`, the lowest seed's Scrap over the start stock plus first clears (REF_EARNED_FLOOR's measure)
//   hell      N seeds of hell.test.ts's start: the gun level that holds Normal 50 and Nightmare 50, then Hell 1 played by it
//   hold      N seeds of the gun level that holds Normal 50, then Nightmare 1 played by it
//   parity    play the first N seeds of the first scenario again, unobserved, and require the same fight
// Each row is a fresh process: timedhorde.ts memoises the surge spans and totals, waves.ts its
// scales, and nothing resets them. Prints one table (and the JSON to `out` when given).
import { writeFileSync, readFileSync } from 'node:fs';
import * as data from '../src/core/data.ts';
import * as hordeonly from '../src/core/hordeonly.ts';
import * as modes from '../src/core/modes.ts';
import * as squadpower from '../src/core/squadpower.ts';
import {
  holdFrom,
  holdLevel,
  inMode,
  squad,
  squadAbove,
  squadAt,
  withRef,
} from '../src/core/balance/shared.ts';
import { rollWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import { newGame } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { xpForLevel } from '../src/core/stats.ts';
import { playSquadCampaign, playSquadHorde } from '../src/core/sim.ts';
import { clockOf, overtimeOf, setTimedHordes } from '../src/core/timedhorde.ts';

const WINDOW = 15;
const MODULES = { data, modes, hordeonly, squadpower };

const isObject = (v) => v !== null && typeof v === 'object';

/** Deep-merges `patch` into `target` in place; a key absent from `target` is an error (a typo). */
function merge(target, patch, path) {
  for (const [key, value] of Object.entries(patch)) {
    if (!Array.isArray(target) && !(key in target))
      throw new Error(`override ${path}.${key} does not exist`);
    if (isObject(value) && isObject(target[key])) merge(target[key], value, `${path}.${key}`);
    else target[key] = value;
  }
}

function applyOverrides(overrides = {}) {
  for (const [name, patch] of Object.entries(overrides)) {
    const [mod, exp] = name.split('.');
    const target = MODULES[mod]?.[exp];
    if (!isObject(target)) throw new Error(`override target ${name} is not an object`);
    merge(target, patch, name);
  }
}

/** Horde `n`'s expected squad whose Squad Power is nearest `target` (the Recommended Power test's pick). */
function squadNear(n, target) {
  let best = squadAt(n, 1);
  for (let lv = 2; lv <= 200; lv++) {
    const g = squadAt(n, lv);
    if (
      Math.abs(squadpower.squadPower(g) - target) < Math.abs(squadpower.squadPower(best) - target)
    )
      best = g;
  }
  return best;
}

const wallOf = (s) =>
  s.layers
    .flatMap((l) => l.segments)
    .reduce((sum, g) => sum + (g.kind !== null ? Math.max(0, g.hp) : 0), 0);

/** A read-only observer: wall HP lost per `WINDOW` s of the clock (of fight time on the wave path). */
function observer() {
  const o = {
    wall0: 0,
    last: -1,
    lost: [],
    drums: new Set(),
    breaks: new Set(),
    clouds: new Set(),
    peak: 0,
  };
  o.fn = (s) => {
    const wall = wallOf(s);
    if (o.last < 0) o.wall0 = o.last = wall;
    const t = s.timed ? clockOf(s) : s.time;
    const w = Math.floor(t / WINDOW);
    while (o.lost.length <= w) o.lost.push(0);
    o.lost[w] += Math.max(0, o.last - wall);
    o.last = wall;
    for (const g of s.drums ?? []) o.drums.add(g.at);
    for (const f of s.fumes ?? []) (f.harmless ? o.breaks : o.clouds).add(f.at);
    o.peak = Math.max(o.peak, s.enemies.length);
  };
  return o;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function play(game, n, seed, observed) {
  const o = observer();
  try {
    const s = observed
      ? playSquadHorde(game, seed, undefined, { nearest: Infinity }, n, false, false, o.fn)
      : playSquadHorde(game, seed, undefined, undefined, n);
    return {
      outcome: s.outcome,
      seconds: Math.round(s.time),
      overtime: Math.round(overtimeOf(s)),
      clock: s.timed?.seconds ?? 0,
      injured: s.injured.length,
      level: s.level,
      wallLeft: o.last < 0 ? 0 : o.last / (o.wall0 || 1),
      lostShare: o.lost.map((x) => x / (o.wall0 || 1)),
      drums: o.drums.size,
      breaks: o.breaks.size,
      clouds: o.clouds.size,
      peak: o.peak,
    };
  } catch (e) {
    return { outcome: 'stuck', error: String(e.message ?? e) };
  }
}

/** A squad of `size` at Normal Horde `n` (level 25, Military Rifles), as squad8.test.ts builds it. */
function squadOfSize(size, n, levels) {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: n,
    roster: Array.from({ length: size }, (_, i) => ({
      ...recruit(i + 1),
      xp: xpForLevel(25),
      loadout: {
        primary: rollWeapon(createRng(i + 7), `h${i + 1}`, 'rifle', 'military', levels[i]),
        secondary: null,
        item: null,
      },
    })),
    camp: { ...g.camp, recruits: size },
    slots: { squad: Math.max(0, size - data.SQUAD_CAP), stash: 0 },
  };
}

/** squad8.test.ts's pick: the squad of `size` nearest `target` Squad Power. */
function squadAtShare(size, n, target) {
  const at = (levels) => squadOfSize(size, n, levels);
  let base = 1;
  while (base < 400 && squadpower.squadPower(at(Array(size).fill(base + 1))) <= target) base++;
  let best = at(Array(size).fill(base));
  for (let k = 1; k <= size; k++) {
    const g = at(Array.from({ length: size }, (_, i) => (i < k ? base + 1 : base)));
    if (
      Math.abs(squadpower.squadPower(g) - target) < Math.abs(squadpower.squadPower(best) - target)
    )
      best = g;
  }
  return best;
}

/** The scenario's squad and its Recommended Power (`ref`: with the reference player's research; `size`: a bigger squad). */
function gameFor(sc) {
  const mode = sc.mode ?? 'normal';
  const eff = modes.effHorde(mode, sc.n);
  const size = sc.size ?? (mode === 'normal' ? undefined : 8);
  const rec = squadpower.recommendedPower(eff, mode, size);
  let game;
  if (sc.size) game = squadAtShare(sc.size, sc.n, rec * sc.share);
  else if (mode === 'normal') game = squadNear(sc.n, rec * sc.share);
  else game = squadAbove(mode, sc.n, sc.share);
  return { game: sc.ref ? withRef(game, sc.n) : game, rec };
}

function scenario(sc) {
  const t0 = Date.now();
  const mode = sc.mode ?? 'normal';
  const { game, rec } = gameFor(sc);
  const runs = [];
  for (let seed = 1; seed <= sc.seeds; seed++) runs.push(play(game, sc.n, seed * 101, true));
  const won = runs.filter((r) => r.outcome === 'won');
  const clock = runs[0]?.clock ?? 0;
  const lateFrom = clock > 0 ? Math.floor((clock - WINDOW) / WINDOW) : Infinity;
  const peakWindow = (r) => (r.lostShare ?? []).reduce((b, x, i, a) => (x > a[b] ? i : b), 0);
  return {
    label: sc.label ?? `${mode} ${sc.n} x${sc.share}`,
    n: sc.n,
    mode,
    share: sc.share,
    rec,
    seeds: sc.seeds,
    wins: won.length,
    stuck: runs.filter((r) => r.outcome === 'stuck').length,
    secondsMedian: median(runs.map((r) => r.seconds ?? 0)),
    overtimeMedian: median(runs.map((r) => r.overtime ?? 0)),
    overtimeWorst: Math.max(0, ...runs.map((r) => r.overtime ?? 0)),
    injuredMean: +mean(runs.map((r) => r.injured ?? 0)).toFixed(2),
    wallLeftMean: +mean(runs.map((r) => r.wallLeft ?? 0)).toFixed(2),
    // Seeds that lost wall HP in the last WINDOW s of the clock or in overtime; and whose worst window starts there.
    pressureSeeds:
      clock > 0
        ? runs.filter((r) => (r.lostShare ?? []).slice(lateFrom).some((x) => x > 0)).length
        : null,
    peakLateSeeds: clock > 0 ? runs.filter((r) => peakWindow(r) >= lateFrom).length : null,
    windowLoss: [0, 1, 2, 3, 4, 5].map(
      (w) => +mean(runs.map((r) => r.lostShare?.[w] ?? 0)).toFixed(3),
    ),
    drums: runs.reduce((a, r) => a + (r.drums ?? 0), 0),
    breaks: runs.reduce((a, r) => a + (r.breaks ?? 0), 0),
    clouds: runs.reduce((a, r) => a + (r.clouds ?? 0), 0),
    levelMean: +mean(runs.map((r) => r.level ?? 1)).toFixed(1),
    peakEnemies: Math.max(0, ...runs.map((r) => r.peak ?? 0)),
    wallSeconds: +((Date.now() - t0) / 1000).toFixed(1),
    runs,
  };
}

/** modes.test.ts's start: the gun level that just holds Normal 50 (guards), and Nightmare 1 won by it at the first try. */
function holdProbe(seeds) {
  const t0 = Date.now();
  const guards = (game) => ({
    ...game,
    roster: game.roster.map((d) => ({ ...d, job: 'guard' })),
  });
  const hold = holdFrom((level) => withRef(guards(squad(50, level))), 50);
  const nightmare = inMode(guards(squad(51, hold)), 'nightmare');
  let won = 0;
  for (let i = 1; i <= seeds; i++) {
    const r = playSquadHorde(withRef(nightmare), i * 1000 + 1, undefined, undefined, 1);
    if (r.outcome === 'won') won++;
  }
  return {
    hold,
    nightmare1Wins: `${won}/${seeds}`,
    wallSeconds: +((Date.now() - t0) / 1000).toFixed(1),
  };
}

/** hell.test.ts's start: the level that holds Nightmare 50, and Hell 1 won at the first try by it. */
function hellProbe(seeds) {
  const t0 = Date.now();
  const normal = holdLevel();
  const level = holdFrom((l) => withRef(inMode(squad(51, l), 'nightmare', 50)), 50, normal);
  const game = { ...inMode(squad(51, level), 'hell'), modes: { nightmare: 51, hell: 1 } };
  let won = 0;
  for (let i = 1; i <= seeds; i++) {
    if (playSquadHorde(withRef(game, 1), i * 1000 + 1, undefined, undefined, 1).outcome === 'won')
      won++;
  }
  return {
    normal,
    level,
    hell1Wins: `${won}/${seeds}`,
    wallSeconds: +((Date.now() - t0) / 1000).toFixed(1),
  };
}

/** Campaigns, as the horde-only and refplayer fixtures play them. */
function campaign(c) {
  const t0 = Date.now();
  const firstTry = {};
  const stocks = {};
  let fights = 0;
  let seconds = 0;
  for (let i = 1; i <= c.seeds; i++) {
    const seen = new Set();
    const first = new Set();
    const runs = playSquadCampaign(i * 1000, c.last, {
      worstLuck: c.worstLuck ?? false,
      onFight: (game, n) => {
        if (n === game.hordeNumber && !seen.has(n)) {
          seen.add(n);
          (stocks[n] ??= []).push(game.stock.scrap);
        }
      },
    });
    fights += runs.length;
    for (const r of runs) {
      seconds += r.seconds;
      if (!r.replay && !first.has(r.hordeNumber)) {
        first.add(r.hordeNumber);
        (firstTry[r.hordeNumber] ??= []).push(r.outcome === 'won' ? 1 : 0);
      }
    }
  }
  const floors = {};
  for (const n of c.floors ?? []) {
    let clears = data.START_STOCK.scrap;
    for (let k = 1; k < n; k++) clears += hordeonly.winScrap(k, 'normal');
    floors[n] = +(Math.min(...(stocks[n] ?? [NaN])) / clears).toFixed(3);
  }
  return {
    seeds: c.seeds,
    last: c.last,
    firstTryWins: Object.fromEntries(
      Object.entries(firstTry).map(([n, xs]) => [
        n,
        `${xs.reduce((a, b) => a + b, 0)}/${xs.length}`,
      ]),
    ),
    fights,
    fightSeconds: seconds,
    hours: +((seconds + (c.fixed ?? 60) * fights) / 3600).toFixed(2),
    floors,
    wallSeconds: +((Date.now() - t0) / 1000).toFixed(1),
  };
}

function main() {
  const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const t0 = Date.now();
  applyOverrides(spec.overrides);
  setTimedHordes(Boolean(spec.timed));
  const out = {
    name: spec.name,
    timed: Boolean(spec.timed),
    overrides: spec.overrides ?? {},
    rows: [],
  };
  for (const sc of spec.scenarios) out.rows.push(scenario(sc));
  if (spec.parity) {
    const sc = spec.scenarios[0];
    const { game } = gameFor(sc);
    out.parity = [];
    for (let seed = 1; seed <= spec.parity; seed++) {
      const a = play(game, sc.n, seed * 101, true);
      const b = play(game, sc.n, seed * 101, false);
      const same = ['outcome', 'seconds', 'overtime', 'injured', 'level'].every(
        (k) => a[k] === b[k],
      );
      out.parity.push({
        seed: seed * 101,
        same,
        observed: [a.outcome, a.seconds, a.overtime],
        plain: [b.outcome, b.seconds, b.overtime],
      });
    }
  }
  if (spec.hell) out.hellRow = hellProbe(spec.hell);
  if (spec.hold) out.hold = holdProbe(spec.hold);
  if (spec.campaign) out.campaign = campaign(spec.campaign);
  if (spec.rec) {
    let worst = { ratio: 0, n: 0 };
    for (let n = 2; n <= 150; n++) {
      const ratio = squadpower.recommendedPower(n) / squadpower.recommendedPower(n - 1);
      if (ratio > worst.ratio) worst = { ratio: +ratio.toFixed(3), n };
    }
    out.recStep = worst;
  }
  out.wallSeconds = +((Date.now() - t0) / 1000).toFixed(1);
  const lines = [`row ${out.name} timed=${out.timed} (${out.wallSeconds} s)`];
  for (const r of out.rows) {
    lines.push(
      `  ${r.label}: wins ${r.wins}/${r.seeds} stuck ${r.stuck} rec ${r.rec} fight s median ${r.secondsMedian} overtime med/worst ${r.overtimeMedian}/${r.overtimeWorst} injured ${r.injuredMean} wallLeft ${r.wallLeftMean} pressure ${r.pressureSeeds} peakLate ${r.peakLateSeeds} lvl ${r.levelMean} peak ${r.peakEnemies} drums/breaks/clouds ${r.drums}/${r.breaks}/${r.clouds} windowLoss ${r.windowLoss.join(',')} (${r.wallSeconds} s)`,
    );
  }
  if (out.parity)
    lines.push(`  parity: ${out.parity.filter((p) => p.same).length}/${out.parity.length} same`);
  if (out.campaign) {
    const c = out.campaign;
    lines.push(
      `  campaign ${c.seeds} seeds to Horde ${c.last}: fights ${c.fights} fight s ${c.fightSeconds} hours ${c.hours} floors ${JSON.stringify(c.floors)} (${c.wallSeconds} s)`,
      `    first try: ${Object.entries(c.firstTryWins)
        .map(([n, w]) => `${n}:${w}`)
        .join(' ')}`,
    );
  }
  if (out.hellRow)
    lines.push(
      `  hell: Normal 50 hold ${out.hellRow.normal}, Nightmare 50 hold ${out.hellRow.level}; Hell 1 first try ${out.hellRow.hell1Wins} (${out.hellRow.wallSeconds} s)`,
    );
  if (out.hold)
    lines.push(
      `  hold: Normal 50 held at gun level ${out.hold.hold}; Nightmare 1 first try ${out.hold.nightmare1Wins} (${out.hold.wallSeconds} s)`,
    );
  if (out.recStep)
    lines.push(`  largest rec step: x${out.recStep.ratio} at Horde ${out.recStep.n}`);
  console.log(lines.join('\n'));
  if (spec.out) writeFileSync(spec.out, JSON.stringify(out, null, 1));
}

main();
