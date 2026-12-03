// Shared setup for the professions balance files (ID-323): professions.test.ts (the gain cap)
// and professions-offgun.test.ts (a fighting job off its guns), split so each runs in its own
// CI job. The sim helpers live here once; each test file passes its own `keep` (cacheFor of
// its own file) to `winsFor`. Fixtures only; never imported by game code.
import { gunPower, rollWeapon, type OwnedWeapon } from '../armoury.ts';
import { JOBS, type Job, type JobId } from '../data.ts';
import type { GameState, RosterDefender } from '../game.ts';
import { playSquadHorde } from '../sim.ts';
import { recommendedPower, squadPower } from '../squadpower.ts';
import { createRng } from '../rng.ts';
import { squadAt } from './shared.ts';

// 60, not shared.ts's 20 (ID-149): one survivor in six moves the win rate by a few points,
// so 20 seeds can't tell a 10-point gap from noise.
export const SEEDS = 60;
/** A full squad (each at level 13, `squadAt`), about at its Recommended Power: the plain squad wins about half. */
export const HORDE = 12;

/** `d` with no profession: the plain survivor every profession is weighed against. */
const plain = (d: RosterDefender): RosterDefender =>
  ({ ...d, job: undefined }) as unknown as RosterDefender;

/** The plain squad at `HORDE` with Military Carbines at the gun level nearest Recommended Power. */
export function baseSquad(): GameState {
  const target = recommendedPower(HORDE);
  let best = squadAt(HORDE, 1);
  for (let lv = 2; lv <= 200; lv++) {
    const g = squadAt(HORDE, lv);
    if (Math.abs(squadPower(g) - target) < Math.abs(squadPower(best) - target)) best = g;
  }
  return { ...best, roster: best.roster.map(plain) };
}

/** A Military gun of `base` at the squad's gun level, the 6th survivor's uid. */
const gunOf = (game: GameState, base: OwnedWeapon['base']): OwnedWeapon => {
  const ref = game.roster[5]!.loadout.primary as OwnedWeapon;
  return rollWeapon(createRng(13), ref.uid, base, 'military', ref.level);
};

/** The plain squad with its 6th survivor a `job`, holding `held` (their Carbine by default). */
export function withJob(game: GameState, job: JobId | null, held?: OwnedWeapon): GameState {
  const roster = game.roster.map((d, i) => {
    if (i !== 5) return d;
    const loadout = held ? { ...d.loadout, primary: held } : d.loadout;
    return job === null ? { ...d, loadout } : { ...d, loadout, job };
  });
  return { ...game, roster };
}

/** A fighting job's best gun (by dmg/s) at the squad's rarity and level. */
export function bestGun(game: GameState, job: JobId): OwnedWeapon {
  const guns = ((JOBS[job] as Job).guns ?? []).map((b) => gunOf(game, b));
  return guns.reduce((a, b) => (gunPower(b) > gunPower(a) ? b : a));
}

/** A gun none of fighting job `job`'s: the Carbine, or the SMG for a Hunter. */
export const offGun = (game: GameState, job: JobId): OwnedWeapon =>
  gunOf(game, (JOBS[job] as Job).guns?.includes('rifle') ? 'smg' : 'rifle');

/** Fights won by `game` at `HORDE` over the seeds, kept under `key` by the test file's `keep`. */
export const winsFor =
  (keep: <T>(key: string, play: () => T) => T) =>
  (key: string, game: GameState): number =>
    keep(key, () => {
      let won = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        if (playSquadHorde(game, seed * 101, undefined, undefined, HORDE).outcome === 'won') won++;
      }
      return won;
    });
