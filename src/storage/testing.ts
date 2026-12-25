// Fixtures shared by the storage tests; never imported by game code.
import { crewGame } from '../core/testing.ts';
import type { GameState, RosterDefender } from '../core/game.ts';
import { jobFor, textSeed } from '../core/jobs.ts';
import { levelOf } from '../core/stats.ts';

/** `game`'s stock as a save from before ID-025 (v3 and older) holds it. */
export const oldStock = (game: GameState): Record<string, number> => ({ ...game.stock });

/** `game` as JSON from before ID-026 (v4 and older): no camp either. */
export function prePatrol(game: GameState): Record<string, unknown> {
  return preCamp(game);
}

/** `game` as JSON from before ID-033 (v6 and older): no camp. */
export function preCamp(game: GameState): Record<string, unknown> {
  const json = preReserve(game);
  delete json.camp;
  return json;
}

/** A stats object in the shape before ID-084: Grit for Instinct, Might for Agility, Aim for Sharp Mind, Tech for Tinker. */
const oldStatsOf = (s: Record<string, number>): Record<string, number> => ({
  aim: s.mind!,
  might: s.agility!,
  tech: s.tinker!,
  grit: s.instinct!,
});

/**
 * `game` as JSON from before ID-084 (v12 and older): the old four stats on every defender.
 */
export function preStats(game: GameState): Record<string, unknown> {
  const json = preBank(game);
  forEveryone(json, (d) => {
    if (d.stats) d.stats = oldStatsOf(d.stats);
  });
  return json;
}

type JsonPointed = { xp?: number; stats?: Record<string, number>; banked?: number };

/** Runs `f` on every defender in save JSON `json`. */
function forEveryone(json: Record<string, unknown>, f: (d: JsonPointed) => void): void {
  for (const d of json.roster as JsonPointed[]) f(d);
  for (const d of (json.reserve ?? []) as JsonPointed[]) f(d);
}

/** Drops `level` from every owned weapon (anything with a uid) in `v`, in place. */
function dropLevels(v: unknown): void {
  if (Array.isArray(v)) v.forEach(dropLevels);
  else if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.uid === 'string') delete o.level;
    Object.values(o).forEach(dropLevels);
  }
}

/**
 * `game` as JSON from before ID-146 (v16 and older): stat points on every defender and
 * survivor waiting to join. Someone past level 1 has 1 point spent in Sharp Mind, the rest
 * unspent, and the 2 a level an even older save banked (ID-096); level 1 has none.
 */
export function prePoints(game: GameState): Record<string, unknown> {
  const json = preJobs(game);
  forEveryone(json, (d) => {
    const past = levelOf(d.xp!).level - 1;
    d.stats = { instinct: 0, agility: 0, mind: Math.min(1, past), tinker: 0 };
    if (past > 0) d.banked = 2 * past;
  });
  return json;
}

/** `game` as JSON from before ID-150 (v19 and older): nobody asking to join. */
export function preJoin(game: GameState): Record<string, unknown> {
  const json = JSON.parse(JSON.stringify(game)) as Record<string, unknown>;
  delete json.joining;
  // Themed hordes (ID-238, v26) came later: every older save is without them.
  delete json.themes;
  return json;
}

/** `game` as JSON from before ID-149 (v17 and older): no profession on anyone. */
export function preJobs(game: GameState): Record<string, unknown> {
  const json = preJoin(game);
  for (const d of [...(json.roster as object[]), ...((json.reserve ?? []) as object[])]) {
    delete (d as { job?: unknown }).job;
  }
  return json;
}

/**
 * `game` as a v17 or older save written at `savedAt` loads (ID-149): everyone on the roster
 * and in the reserve with the profession rolled from their id and that time.
 */
export function rolled(game: GameState, savedAt = NOW): GameState {
  const seed = textSeed(String(savedAt));
  const roll = (d: RosterDefender): RosterDefender => ({ ...d, job: jobFor(d.id, seed) });
  return { ...game, roster: game.roster.map(roll), reserve: game.reserve.map(roll) };
}

/** `game` as JSON from before ID-100 (v15 and older): no skill pick. */
export function prePick(game: GameState): Record<string, unknown> {
  const json = prePoints(game);
  delete json.skillPick;
  return json;
}

/** `game` as JSON from before ID-098 (v14 and older): no farm, and no gun levels. */
export function preFarm(game: GameState): Record<string, unknown> {
  const json = prePick(game);
  delete json.farm;
  dropLevels(json);
  return json;
}

/** `game` as JSON from before ID-096 (v13 and older): no banked points. */
export function preBank(game: GameState): Record<string, unknown> {
  const json = preFarm(game);
  forEveryone(json, (d) => delete d.banked);
  return json;
}

/** `game` as JSON from before ID-066 (v11 and older): no reserve. */
export function preReserve(game: GameState): Record<string, unknown> {
  const json = preStats(game);
  delete json.reserve;
  return json;
}

/** A fixed save time, in ms since the epoch. */
export const NOW = 1_800_000_000_000;

/** A game a player could reach: a horde lost with Bob injured, and some Scrap. */
export function played(): GameState {
  const g = crewGame();
  return {
    ...g,
    stock: { scrap: 331 },
    roster: g.roster.map((d) => (d.id === 'bob' ? { ...d, injuredUntil: NOW + 7_171_400 } : d)),
  };
}

/** A patrol's survivor and a camp level-up's, as the full game's camp took them in. */
export const joinedSurvivors = (): RosterDefender[] => [
  {
    id: 's5-0',
    name: 'Lena',
    loadout: {
      primary: { uid: 's5-0', base: 'pistol', rarity: 'common', affixes: [] },
      secondary: null,
      item: null,
    },
    xp: 75,
    job: 'teacher',
    injuredUntil: null,
  },
  {
    id: 'c2',
    name: 'Lena',
    loadout: {
      primary: { uid: 'c2', base: 'pistol', rarity: 'common', affixes: [] },
      secondary: null,
      item: null,
    },
    xp: 25,
    job: 'guard',
    injuredUntil: null,
  },
];
