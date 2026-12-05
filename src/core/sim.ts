// The headless balance simulator (design §16): plays hordes with a fixed scripted
// player, no page and no clock, so the starting numbers in `data.ts` can be checked
// by the balance tests and the `npm run balance` report without playing by hand.
import { repairSegment } from './base.ts';
import { chooseCard, postUsable, replaces, skipOffer } from './cards.ts';
import { available, finishHorde, newGame, recover, startHorde, type GameState } from './game.ts';
import { layoutOf, tick, tickInPlace } from './horde.ts';
import { windingUp } from './hordeboss.ts';
import { took } from './hordelookup.ts';
import type { Card, HordeState, Outcome, UpgradeId } from './hordetypes.ts';
import {
  acceptJoins,
  bestGuns,
  fillSquad,
  finishSquadHorde,
  isFit,
  highestBeaten,
  squadDrop,
  squadOf,
  startSquadHorde,
  winScrap,
  salvageOf,
  scrapAfter,
  squadCap,
  stashCap,
  stashWith,
  type SquadDrop,
} from './hordeonly.ts';
import { effHorde, localHorde, modeOf } from './modes.ts';
import { repairsState, skillLock, useRepairs, useSkill } from './skills.ts';
import { squadPower } from './squadpower.ts';
import { replaceInjured, replacePosts, skipReplace } from './replace.ts';
import { levelOf } from './stats.ts';
import { FARM, FIELD, WALL } from './data.ts';
import { clockOf, overtimeOf } from './timedhorde.ts';

/** Longest a simulated horde may run, in fight seconds, before it counts as stuck. */
const MAX_FIGHT = 3600;

/** What one simulated horde came to. */
export interface HordeRun {
  hordeNumber: number;
  seed: number;
  outcome: Exclude<Outcome, 'fighting'>;
  /** Wave reached (the last one on a win). */
  wave: number;
  waveCount: number;
  /** Fight time in seconds; offers don't count. */
  seconds: number;
  /** Defenders who took part, and how many of them were injured. */
  tookPart: number;
  injured: number;
  /** Share of the base's wall and gate HP left at the end, 0…1. */
  wallLeft: number;
  /**
   * A timed horde (ID-336): the clock's length, the seconds of it held, and the seconds of
   * overtime; `wave` and `waveCount` then report the stage and the stage count.
   */
  clock?: number;
  held?: number;
  overtime?: number;
}

/** A horde-only campaign's fight (`playSquadCampaign`). */
export interface SquadRun extends HordeRun {
  /** Survivors in the fight, and their mean level going in. */
  squad: number;
  level: number;
  /** Whether it was a replay of a beaten horde, farmed (ID-102). */
  replay: boolean;
  /** The squad's Squad Power going in (ID-102). */
  power: number;
  /** How close enemies came to the wall, px (`nearestEnemy`); only when watched. */
  nearest?: number;
}

/** The scripted player's start: the first fit defender on the usable post furthest forward. */
export function opening(game: GameState, now: number): { defenderId: string; postId: number } {
  const fit = game.roster.find((d) => available(d, now));
  if (!fit) throw new RangeError('opening: nobody can defend');
  const { layers, posts } = layoutOf(game.base);
  let best: (typeof posts)[number] | undefined;
  for (const p of posts) if (postUsable(layers, p) && (!best || p.x > best.x)) best = p;
  if (!best) throw new RangeError('opening: no usable post');
  return { defenderId: fit.id, postId: best.id };
}

/**
 * The scripted player's answer to an open offer: a recruit if offered, else the first card,
 * passing over Hollow Points until Aim for the Head is held (ID-130: with only a Gunner's
 * crit it does next to nothing, so a real player wouldn't take it); every replacement taken.
 */
export function answerOffer(s: HordeState): HordeState {
  // Bans or a small card pool can leave an empty pick: the scripted player skips it.
  if (s.offer?.length === 0) return skipOffer(s);
  if (s.offer) {
    const recruit = s.offer.findIndex((c) => c.kind === 'recruit');
    if (recruit >= 0) return chooseCard(s, recruit);
    const useful = s.offer.findIndex(
      (c) => c.kind !== 'upgrade' || c.id !== 'hollow-point-rounds' || took(s, 'aim-for-the-head'),
    );
    return chooseCard(s, Math.max(0, useful));
  }
  const post = replacePosts(s)[0];
  const r = post ? replaceInjured(s, s.bench[0]!.id, post.id) : undefined;
  return r?.ok ? r.state : skipReplace(s);
}

/** The weakest wall segment's share of its max HP at which the scripted player uses Field Repairs (ID-231). */
const REPAIRS_AT = 0.3;

/** How often (fight s) the scripted player looks while Field Repairs is ready to be used (ID-231). */
const REPAIRS_LOOK = 5;

/** The step to the scripted player's next look: `step`, or `REPAIRS_LOOK` when Field Repairs waits. */
const lookStep = (s: HordeState, step: number): number =>
  repairsState(s) === 'ready' ? Math.min(step, REPAIRS_LOOK) : step;

/**
 * The scripted player's Field Repairs (ID-231): `s` with it used once the weakest built wall
 * segment is down to `REPAIRS_AT` of its max HP, or as it was. Unbuilt slots don't count.
 */
export function useRepairsIfLow(s: HordeState): HordeState {
  if (repairsState(s) !== 'ready') return s;
  const built = s.layers.flatMap((l) => l.segments).filter((g) => g.kind !== null);
  if (!built.some((g) => g.hp <= g.maxHp * REPAIRS_AT)) return s;
  const r = useRepairs(s);
  return r.ok ? r.state : s;
}

/**
 * Plays `game`'s next horde to the end with the scripted player; returns the finished
 * horde. Throws once it has run past `maxFight` fight seconds (a stuck fight).
 */
export function playHorde(
  game: GameState,
  seed: number,
  now: number,
  maxFight = MAX_FIGHT,
): HordeState {
  const { defenderId, postId } = opening(game, now);
  let s = startHorde(game, seed, defenderId, postId, now);
  while (s.outcome === 'fighting') {
    if (s.time > maxFight) throw new RangeError(`playHorde: horde ${s.hordeNumber} never ended`);
    s = s.offer || s.replace ? answerOffer(s) : tick(useRepairsIfLow(s), lookStep(s, 60));
  }
  return s;
}

/** The numbers the balance tests and report read off a finished horde. */
export function summarise(horde: HordeState, seed: number): HordeRun {
  if (horde.outcome === 'fighting') throw new RangeError('summarise: the horde is still on');
  const segs = horde.layers.flatMap((l) => l.segments).filter((g) => g.kind !== null);
  const max = segs.reduce((n, g) => n + g.maxHp, 0);
  return {
    hordeNumber: horde.hordeNumber,
    seed,
    outcome: horde.outcome,
    wave: horde.wave,
    waveCount: horde.waveCount,
    seconds: Math.round(horde.time),
    tookPart: horde.tookPart.length,
    injured: horde.injured.length,
    wallLeft: max > 0 ? segs.reduce((n, g) => n + Math.max(0, g.hp), 0) / max : 0,
    ...(horde.timed
      ? {
          clock: horde.timed.seconds,
          held: Math.round(Math.min(clockOf(horde), horde.timed.seconds)),
          overtime: Math.round(overtimeOf(horde)),
        }
      : {}),
  };
}

/** Repairs damaged segments one at a time, most damaged first, while the stock covers them. */
export function repairWhatYouCan(game: GameState): GameState {
  const damaged = game.base.layers
    .flatMap((l) => l.slots.map((seg, row) => ({ column: l.column, row, seg })))
    .filter(({ seg }) => seg !== null && seg.hp < seg.maxHp)
    .sort((a, b) => a.seg!.hp / a.seg!.maxHp - b.seg!.hp / b.seg!.maxHp);
  let { base, stock } = game;
  for (const { column, row } of damaged) {
    const r = repairSegment(base, stock, column, row);
    if (r.ok) ({ base, stock } = r);
  }
  return { ...game, base, stock };
}

/**
 * The horde-only scripted player's squad and guns (ID-096): they accept everyone asking to
 * join (`acceptJoins`, ID-150), fill any open slot from the fit bench (`fillSquad`, ID-147),
 * then tap "Best gun for everyone" (`bestGuns`, ID-152: each gun in its holder's hands).
 */
export const gearUp = (game: GameState): GameState => bestGuns(fillSquad(acceptJoins(game))).game;

/**
 * The scripted player between hordes: waits until the whole roster is fit, then
 * repairs what it can afford. Never builds. Returns the game and the clock it starts at.
 */
export function nextHorde(game: GameState, now: number): { game: GameState; now: number } {
  const at = Math.max(now, ...game.roster.map((d) => d.injuredUntil ?? now));
  return { game: repairWhatYouCan(recover(game, at)), now: at };
}

/**
 * Plays hordes from a new game until `hordes` have been fought. Between hordes the
 * scripted player waits until the whole roster is fit, repairs what it can afford
 * (most damaged segment first) and retries a lost horde. It never builds. Horde `i`
 * (from 0) uses seed `seed + i`.
 */
export function playCampaign(seed: number, hordes: number): HordeRun[] {
  if (!Number.isInteger(hordes) || hordes < 0) {
    throw new RangeError(`playCampaign: bad count ${hordes}`);
  }
  let game = newGame();
  let now = 0;
  const runs: HordeRun[] = [];
  for (let i = 0; i < hordes; i++) {
    ({ game, now } = nextHorde(game, now));
    const horde = playHorde(game, seed + i, now);
    now += horde.time * 1000;
    runs.push(summarise(horde, seed + i));
    game = finishHorde(game, horde, now);
  }
  return runs;
}

/**
 * The horde-only scripted player's cards (ID-066, ID-077), best first: damage, then
 * shots that spread it or hold enemies back, then reach, then the wall. Any card not
 * listed comes last.
 */
const SQUAD_PICKS: readonly UpgradeId[] = [
  'hollow-points',
  'sharpshooter',
  'rapid-fire',
  'frag-grenades',
  'wall-machine-gun',
  'flashbang',
  'molotov',
  'toxin-canister',
  'shock-net',
  'piercing-rounds',
  'concussion-rounds',
  'extended-mags',
  'incendiary-rounds',
  'shock-rounds',
  'toxin-rounds',
  // The mode cards (ID-222) show only when their boss skill is in the fight (Suppressing Fire,
  // Cauterise, Momentum and Adrenaline in every fight, ID-235, ID-245), so they rank above
  // the utility picks but under the damage core.
  'breaching-rounds',
  'cauterise',
  'suppressing-fire',
  'adrenaline-rush',
  'gas-masks',
  'momentum',
  'ricochet',
  'speed-loaders',
  'scavenged-ammo',
  'long-sight',
  'barbed-wire',
  'oil-bomb',
  'tar-moat',
  'bulwark',
  'repair-crew',
];

/**
 * Which card of the open offer the horde-only scripted player takes: the best by
 * `SQUAD_PICKS`. It keeps the ammo it loaded first (ID-097), and the throwable it took
 * first (ID-139): a card that would replace either comes last.
 */
export function squadPick(s: Pick<HordeState, 'offer' | 'taken'>): number {
  const rank = (c: Card): number => {
    // An add-on (ID-350) ranks as the card it adds; only a swap goes last.
    if (c.kind === 'upgrade' && !c.addOn && replaces(s, c.id)) return SQUAD_PICKS.length + 1;
    const i = c.kind === 'upgrade' ? SQUAD_PICKS.indexOf(c.id) : -1;
    return i < 0 ? SQUAD_PICKS.length : i;
  };
  const ranks = (s.offer ?? []).map(rank);
  return ranks.indexOf(Math.min(...ranks));
}

/**
 * How close to the wall any enemy standing in `s` is (ID-096): px in front of the
 * outermost layer's face, 0 for one at it or past it; Infinity with none or no wall.
 */
export function nearestEnemy(s: Pick<HordeState, 'layers' | 'enemies'>): number {
  const built = s.layers.filter((l) => l.segments.some((seg) => seg.kind !== null));
  if (built.length === 0) return Infinity;
  const front = Math.max(...built.map((l) => l.x)) + WALL.depth;
  let near = Infinity;
  for (const e of s.enemies) if (e.hp > 0) near = Math.min(near, e.inCamp ? 0 : e.x - front);
  return Math.max(0, near);
}

/**
 * How often (fight s) a watched horde is looked at. Watching only slices the ticks, and a
 * fight ticked in slices plays the same, so a watched fight is the same as one not watched.
 */
const WATCH_EVERY = 0.5;

/**
 * The horde-only scripted player's skills (ID-102): it looks every `look` fight s and uses
 * each picked skill that is ready once `crowd` enemies stand on the field, aimed at the one
 * nearest the wall.
 */
const SQUAD_SKILL_USE = { look: 1, crowd: 6 } as const;

/** The scripted player's skills (`SQUAD_SKILL_USE`): `s` with every ready skill used, or as it was. */
export function useSkills(s: HordeState): HordeState {
  const live = s.enemies.filter((e) => e.hp > 0 && !e.inCamp);
  if (live.length < SQUAD_SKILL_USE.crowd) return s;
  const near = live.reduce((a, e) => (e.x < a.x ? e : a));
  const x = Math.min(FIELD.right, Math.max(0, near.x));
  const y = Math.min(FIELD.height, Math.max(0, near.y));
  let out = s;
  for (const id of s.skills) {
    if (skillLock(out, id) !== null) continue;
    const r = useSkill(out, id, x, y);
    if (r.ok) out = r.state;
  }
  return out;
}

/**
 * The scripted player's boss focus on the clock (ID-341): while a boss winds up Toxic Bomb the
 * squad's guns are on it (`focusId`), so the throw can break (its counter); once the wind-up is
 * over the focus is let go. Timed fights only: a wave fight never sets a focus, so no wave
 * digest moves. Sets the one field on `s` and reads the rest.
 */
export function focusToxicBoss(s: HordeState): void {
  if (!s.timed) return;
  const boss = s.enemies.find(
    (e) => e.hp > 0 && e.horror && !e.elite && windingUp(s, e) === 'toxic',
  );
  if (boss) s.focusId = boss.id;
  else if (s.focusId !== null && s.enemies.find((e) => e.id === s.focusId)?.horror)
    s.focusId = null;
}

/** How often (fight s) the player looks while a boss with Toxic Bomb is on the field on the clock. */
const TOXIC_LOOK_STEP = 0.5;

/**
 * Plays horde-only Horde `hordeNumber` (the next new one by default, or a beaten one to
 * farm, ID-098) to the end with the scripted player (ID-066): it takes cards by
 * `squadPick` and uses its picked skills (`useSkills`, ID-102). With `watch`, also how
 * close the enemies came to the wall (`nearestEnemy`, looked at every `WATCH_EVERY` s).
 */
export function playSquadHorde(
  game: GameState,
  seed: number,
  maxFight = MAX_FIGHT,
  watch?: { nearest: number },
  hordeNumber = localHorde(game),
  /** Test only (ID-237): the squad's bullets carry no gun class, so no enemy trait applies. */
  noTraits = false,
  /** Test only (ID-238): the horde without its theme, the plain horde of its number. */
  noTheme = false,
  /**
   * Test and tool only (ID-341, `tools/timed-probe.mjs`): called with the fight after every look
   * (with `watch`, every `WATCH_EVERY` fight s). Read-only: it must not touch the state, so a
   * watched fight is the one not watched and no digest moves.
   */
  observe?: (s: HordeState) => void,
): HordeState {
  let s = startSquadHorde(game, seed, 0, hordeNumber, noTheme);
  if (noTraits) s.noTraits = true;
  const baseStep = s.skills.length > 0 ? SQUAD_SKILL_USE.look : 60;
  const look = (): void => {
    if (watch) watch.nearest = Math.min(watch.nearest, nearestEnemy(s));
    observe?.(s);
  };
  // Whether `s` came from our own tick, so nothing else holds it and the next tick can
  // skip the copy (`tickInPlace`). A card pick or a skill makes a state that may share
  // parts with others, so the tick after one copies as usual.
  let owned = false;
  while (s.outcome === 'fighting') {
    if (s.time > maxFight)
      throw new RangeError(`playSquadHorde: horde ${s.hordeNumber} never ended`);
    if (s.offer) {
      // An empty pick (bans or a small pool took every card) is skipped.
      s = s.offer.length === 0 ? skipOffer(s) : chooseCard(s, squadPick(s));
      owned = false;
    } else {
      focusToxicBoss(s);
      const next = useRepairsIfLow(useSkills(s));
      // Watching ticks each look in slices (ID-105): the player still looks to use its skills
      // every `step`, so watching never changes how it plays.
      const toxic =
        next.timed !== undefined &&
        next.enemies.some((e) => e.horror?.skills.includes('toxic') && !e.elite);
      const step = lookStep(next, toxic ? Math.min(baseStep, TOXIC_LOOK_STEP) : baseStep);
      const slices = watch ? Math.ceil(step / WATCH_EVERY) : 1;
      s = owned && next === s ? tickInPlace(s, step / slices) : tick(next, step / slices);
      owned = true;
      for (let k = 1; k < slices && !s.offer && !s.replace && s.outcome === 'fighting'; k++) {
        look();
        s = tickInPlace(s, step / slices);
      }
    }
    look();
  }
  return s;
}

/**
 * How the horde-only scripted player farms (ID-102): after each loss at a new horde, it
 * replays the highest horde beaten `replays` times, then tries the new one again.
 */
export const SQUAD_FARM = { replays: 3 } as const;

/**
 * Whether the scripted player waits out a rest (ID-147): the squad has an open slot that only
 * someone resting could fill (no fit survivor on the bench) and a horde is beaten, so they
 * replay the highest beaten one, as a player would, rather than try a new horde short.
 */
export const restWait = (game: GameState): boolean =>
  highestBeaten(game) >= 1 &&
  squadOf(game).length < squadCap(game) &&
  game.reserve.some((d) => !isFit(d)) &&
  !game.reserve.some(isFit);

/** How a scripted horde-only campaign is played (`playSquadCampaign`). */
export interface SquadPlay {
  /** Most fights in all, replays included. */
  maxFights?: number;
  /** Watch how close enemies come to the wall (`SquadRun.nearest`). */
  watch?: boolean;
  /**
   * The worst luck (ID-102): every replay drop but a guaranteed upgrade (bonus guns too,
   * ID-122) is thrown away and counts toward the bad-luck guarantee, as if it were no
   * upgrade for anyone.
   */
  worstLuck?: boolean;
  /**
   * The campaign's theme seed (ID-238): themed hordes (15, 25, ...) come in an order from it. Set
   * on the sim's game only, never on `newGame`, so a fixture's recruit and the baselines hold.
   */
  themeSeed?: number;
  /** Called before each fight with the camp as it stands and the (mode) horde about to be played. */
  onFight?: (game: GameState, hordeNumber: number) => void;
}

/**
 * A replay's result at the worst luck (`SquadPlay.worstLuck`): `next` (the game after
 * `finishSquadHorde`) with the stash as it was, plus `drop`'s gun only if it was a
 * guaranteed upgrade; with no guaranteed upgrade, the bad-luck count up by 1 as for a drop
 * that is no upgrade.
 */
export function unlucky(
  game: GameState,
  next: GameState,
  drop: SquadDrop,
  /** The (mode) horde won: its Scrap is paid, but not the salvage of guns this path keeps. */
  hordeNumber: number,
): GameState {
  const mode = modeOf(game);
  const win = scrapAfter(game.stock, winScrap(effHorde(mode, hordeNumber), mode));
  // A theme's first-clear gun (ID-238) is no drop's luck: it stays, drop or not.
  const guns = [
    ...(drop.kind === 'guaranteed' ? [drop.weapon] : []),
    ...(drop.theme ? [drop.theme] : []),
  ];
  const kept = stashWith(game.armoury, guns, stashCap(game));
  if (drop.kind === 'guaranteed') {
    return { ...next, armoury: kept.armoury, stock: scrapAfter(win, salvageOf(kept.thrown)) };
  }
  return {
    ...next,
    stock: scrapAfter(win, salvageOf(kept.thrown)),
    armoury: kept.armoury,
    farm: {
      ...next.farm,
      badLuck: drop.noUpgrades
        ? game.farm.badLuck
        : Math.min(FARM.guarantee, game.farm.badLuck + 1),
    },
  };
}

/**
 * A horde-only campaign (ID-066, ID-102) from a new game until Horde `hordes` is won, as
 * the player plays it: a win adds XP (levels, ID-146), a survivor and a gun (equipped
 * by `gearUp`); a loss pays its little XP, then the player farms (`SQUAD_FARM`) and tries
 * again. While a rest leaves the squad short (`restWait`, ID-147) they replay the highest
 * beaten horde instead of a new one. Stops after `maxFights` fights in all (`hordes × 10` by default). Fight `i` (from
 * 0) uses seed `seed + i`. Returns every fight, in order: the horde, whether it was a
 * replay, the squad size it was fought with, the squad's mean level and Squad Power, and
 * with `watch` how close enemies came to the wall.
 */
export function playSquadCampaign(seed: number, hordes: number, play: SquadPlay = {}): SquadRun[] {
  const maxFights = play.maxFights ?? hordes * 10;
  let game = newGame('horde');
  if (play.themeSeed !== undefined) game = { ...game, themes: { seed: play.themeSeed >>> 0 } };
  const runs: SquadRun[] = [];
  let farm = 0;
  for (let i = 0; i < maxFights && game.hordeNumber <= hordes; i++) {
    const n = farm > 0 || restWait(game) ? highestBeaten(game) : game.hordeNumber;
    const replay = n < game.hordeNumber;
    const seen = play.watch ? { nearest: Infinity } : undefined;
    play.onFight?.(game, n);
    const horde = playSquadHorde(game, seed + i, MAX_FIGHT, seen, n);
    const squad = squadOf(game);
    runs.push({
      ...summarise(horde, seed + i),
      replay,
      squad: squad.length,
      level: squad.reduce((t, d) => t + levelOf(d.xp).level, 0) / squad.length,
      power: squadPower(game),
      ...(seen ? { nearest: seen.nearest } : {}),
    });
    const drop = replay && play.worstLuck ? squadDrop(game, horde) : null;
    let next = finishSquadHorde(game, horde);
    if (drop) next = unlucky(game, next, drop, n);
    game = gearUp(next);
    // A rest-wait replay (ID-147) is no farming: only a lost new horde starts that.
    if (farm > 0) farm--;
    else if (!replay && horde.outcome !== 'won' && n > 1) farm = SQUAD_FARM.replays;
  }
  return runs;
}

const minutes = (s: number): string => (s / 60).toFixed(1);

/**
 * The balance report (`npm run balance`): hordes 1…`hordes` on the starting base over
 * `seeds` seeds (1…seeds), then a campaign per seed. Plain text, one line per row.
 */
export function balanceReport(seeds: number, hordes: number): string {
  for (const n of [seeds, hordes]) {
    // Capped so a typo can't start an hours-long run.
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      throw new RangeError(`balanceReport: expected a whole number from 1 to 100, got ${n}`);
    }
  }
  const lines = [
    'Starting base, no building',
    'Horde  Won    Wave  Minutes min/median/max  Injured',
  ];
  for (let n = 1; n <= hordes; n++) {
    const runs = Array.from({ length: seeds }, (_, i) =>
      summarise(playHorde({ ...newGame(), hordeNumber: n }, i + 1, 0), i + 1),
    );
    const secs = runs.map((r) => r.seconds).sort((a, b) => a - b);
    const won = runs.filter((r) => r.outcome === 'won').length;
    const wave = Math.round(runs.reduce((t, r) => t + r.wave, 0) / seeds);
    const injured = runs.reduce((t, r) => t + r.injured, 0) / seeds;
    lines.push(
      [
        String(n).padEnd(6),
        `${won}/${seeds}`.padEnd(6),
        `${wave}/${runs[0]!.waveCount}`.padEnd(5),
        [secs[0]!, secs[secs.length >> 1]!, secs[secs.length - 1]!]
          .map(minutes)
          .join('/')
          .padEnd(22),
        injured.toFixed(1),
      ].join(' '),
    );
  }
  lines.push('', `Campaign of ${hordes * 2} hordes, no building: next horde (wins/losses)`);
  for (let i = 1; i <= seeds; i++) {
    const runs = playCampaign(i * 1000, hordes * 2);
    const won = runs.filter((r) => r.outcome === 'won').length;
    lines.push(`seed ${i}: next horde ${won + 1} (${won}/${runs.length - won})`);
  }
  return lines.join('\n');
}
