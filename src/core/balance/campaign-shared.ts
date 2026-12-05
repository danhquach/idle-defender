// Shared by the campaign balance files (pace.test.ts: ID-364 pace and ID-360 earned floors; farming.test.ts, ID-363): one
// place for the numbers and fixtures they share, so they cannot drift. A fixture only; never imported by game code.
import { FARM, START_STOCK } from '../data.ts';
import type { GameState } from '../game.ts';
import { campOf, finishSquadHorde, winScrap } from '../hordeonly.ts';
import { gearUp, playSquadCampaign, playSquadHorde } from '../sim.ts';
import { squadPower } from '../squadpower.ts';

/** Seconds a fight adds to a campaign's hours beside its own length (camp, picks, the walk back), as the design counts them. */
export const FIXED = 60;
/**
 * The wave campaign's hours to Normal Horde 50 over 5 seeds (`playSquadCampaign(i x 1000, 50)`), re-measured with the wave
 * path at commit 16572f2 (the last one that played it as the shipping fight; flag off): 408 fights of 297 s. The
 * design's older figure is 44.1 h (ID-364 issue text).
 */
export const WAVE_HOURS = 40.5;
/** Fights a campaign may use: 70% of the cap (`playSquadCampaign`'s hordes x 10), so the cap is never close. */
export const FIGHT_HEADROOM = 0.7;
/** The campaigns' last horde and the fight cap of `playSquadCampaign` for it (its default). */
export const LAST = 50;
export const MAX_FIGHTS = LAST * 10;

/** Hours of campaigns: fight seconds plus `FIXED` a fight. */
export const hoursOf = (campaigns: readonly { fights: number; seconds: number }[]): number =>
  campaigns.reduce((sum, c) => sum + c.seconds + FIXED * c.fights, 0) / 3600;

export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;

/** Hordes whose Scrap stock the worst-luck campaigns record (REF_EARNED_FLOOR's points). */
export const FLOOR_HORDES = [20, 30, 40, 50] as const;
/** The farming guard's hordes (ID-102): the campaigns' first 13. */
export const GUARANTEE_HORDE = 13;

/** One worst-luck campaign to Normal Horde `LAST`, in the numbers pace.test.ts asserts. */
export interface WorstLuck {
  fights: number;
  seconds: number;
  /** New (not replayed) fights at each horde: every try, won or lost. */
  tries: Record<number, number>;
  /** Replays at each horde, up to the win of Horde `GUARANTEE_HORDE` (the farming guard's prefix of the campaign). */
  replays: Record<number, number>;
  /** The Scrap stock on first reaching each of `FLOOR_HORDES`, over the start stock plus the first clears' pay before it. */
  factor: Record<number, number>;
  end: [horde: number, outcome: string];
  /** Whether Horde `GUARANTEE_HORDE` was won as a new fight. */
  past13: boolean;
}

export function worstLuckCampaign(seed: number): WorstLuck {
  const stock: Record<number, number> = {};
  const runs = playSquadCampaign(seed, LAST, {
    worstLuck: true,
    onFight: (game, n) => {
      if (n === game.hordeNumber && stock[n] === undefined) stock[n] = game.stock.scrap;
    },
  });
  const tries: Record<number, number> = {};
  const replays: Record<number, number> = {};
  let past13 = false;
  for (const r of runs) {
    if (!r.replay) tries[r.hordeNumber] = (tries[r.hordeNumber] ?? 0) + 1;
    else if (!past13) replays[r.hordeNumber] = (replays[r.hordeNumber] ?? 0) + 1;
    if (r.hordeNumber === GUARANTEE_HORDE && !r.replay && r.outcome === 'won') past13 = true;
  }
  const factor: Record<number, number> = {};
  for (const n of FLOOR_HORDES) {
    let earned = START_STOCK.scrap;
    for (let k = 1; k < n; k++) earned += winScrap(k, 'normal');
    factor[n] = (stock[n] ?? NaN) / earned;
  }
  const last = runs.at(-1)!;
  return {
    fights: runs.length,
    seconds: runs.reduce((sum, r) => sum + r.seconds, 0),
    tries,
    replays,
    factor,
    end: [last.hordeNumber, last.outcome],
    past13,
  };
}

/** The farming guard's campaigns end here; its camps are the walls `FARM_WALLS` (design §11: walls 7 to 19 are the guarded ones). */
export const FARM_LAST = 20;
export const FARM_WALLS = [7, 19] as const;
/** Replays a camp farms near and far. */
export const FARM_FIGHTS = 6;

/** One stuck camp's farming, a minute's gain near the wall against far below it (ID-363). */
export interface Camp {
  wall: number;
  /** Replays won of `FARM_FIGHTS` near the wall. */
  nearWins: number;
  nearXp: number;
  farXp: number;
  nearPower: number;
  farPower: number;
}

/**
 * The real stuck camps of one scripted campaign (average luck, `playSquadCampaign(seed, FARM_LAST)`): the camp at the
 * first replay under each new horde, which is after a loss (17 of 38 camps over 5 campaigns: near wins 0.91, XP 2.61x,
 * Squad Power 2.78x) or during a rest wait (`restWait`, ID-147; 21 camps: 0.75, 2.16x, 2.57x). Both kinds are kept, as
 * the campaign meets them. Then `FARM_FIGHTS` replays of the horde just
 * below the wall (near) and of the one `FARM.farOff` + 1 below that (far), each from that camp. XP and Squad Power
 * gained per fight minute; the whole camp counts, so a survivor resting on the bench keeps their XP and gun (ID-147).
 */
export function farmCamps(seed: number): Camp[] {
  const snaps = new Map<number, GameState>();
  playSquadCampaign(seed, FARM_LAST, {
    onFight: (game, n) => {
      if (n < game.hordeNumber && !snaps.has(game.hordeNumber))
        snaps.set(game.hordeNumber, structuredClone(game));
    },
  });
  const whole = (s: GameState): GameState => ({ ...s, roster: campOf(s), reserve: [] });
  const xp = (s: GameState): number => campOf(s).reduce((t, d) => t + d.xp, 0);
  const farm = (game: GameState, n: number, fightSeed: number) => {
    let g = game;
    let seconds = 0;
    let wins = 0;
    for (let i = 0; i < FARM_FIGHTS; i++) {
      const h = playSquadHorde(g, fightSeed + i, undefined, undefined, n);
      seconds += h.time;
      if (h.outcome === 'won') wins++;
      g = gearUp(finishSquadHorde(g, h));
    }
    const minutes = seconds / 60;
    return {
      wins,
      xp: (xp(g) - xp(game)) / minutes,
      power: (squadPower(whole(g)) - squadPower(whole(game))) / minutes,
    };
  };
  const camps: Camp[] = [];
  for (const [wall, game] of snaps) {
    if (wall < FARM_WALLS[0] || wall > FARM_WALLS[1]) continue;
    // The fights' seeds depend on the campaign's seed and the wall, never on the order of the camps.
    const near = farm(game, wall - 1, seed / 10 + wall);
    const far = farm(game, wall - 1 - FARM.farOff - 1, seed / 10 + wall);
    camps.push({
      wall,
      nearWins: near.wins,
      nearXp: near.xp,
      farXp: far.xp,
      nearPower: near.power,
      farPower: far.power,
    });
  }
  return camps;
}
