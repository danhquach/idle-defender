// ID-218: Normal must stay a no-op. Digests of a fresh horde, a played horde, its finish and
// result and the recommended power, recorded on main before difficulty modes landed, for a
// spread of Normal hordes plus a replay. Any change to Normal's numbers fails here.
import { describe, expect, it } from 'vitest';
import { finishSquadHorde, squadResult, startSquadHorde } from './hordeonly.ts';
import { playSquadHorde } from './sim.ts';
import { hordeHp, recommendedPower, squadPower } from './squadpower.ts';
import { squadAt } from './balance/shared.ts';

/** FNV-1a over the JSON text: enough to tell any change in the numbers. */
function digest(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16)}:${text.length}`;
}

/** Horde and the gun level of its squad: weak ones lose, strong ones win. */
const CASES: [number, number][] = [
  [1, 1],
  [4, 4],
  [5, 5],
  [10, 9],
  [20, 18],
  [30, 27],
  [45, 40],
  [50, 45],
  [20, 40],
  [30, 70],
  [50, 150],
];

/**
 * The recorded digests (main, before ID-218, Node 25 on arm64; re-recorded in ID-236, whose
 * wire rows carry a `broken` flag and heal and cut, a deliberate change to Normal; h45 and h50 re-recorded in
 * ID-265, whose research HP ramp (`SQUAD_RESEARCH_HP`, from Horde 30, so h30 and below are untouched) makes
 * Horde 31 on harder, on Node 25 only: NODE_22 below has no entry for them yet, so CI's Node 22 may differ
 * and its values are to be taken from CI). A few long fights end a tick or
 * two apart on another Node (its Math functions round their last bit differently, which is why
 * the balance cache is keyed on Node's version too), so CI's Node 22 has its own entries below.
 */
const GOLDEN: Record<string, string> = {
  'h1-L1-won': '2dfa836f:11997',
  'h10-L9-won': 'b2bb81ae:19821',
  'h20-L18-lost': 'e2111dac:20805',
  'h20-L40-won': 'e0c20e18:20222',
  'h30-L27-lost': 'cf71801:45749',
  'h30-L70-won': '1dea920d:20208',
  'h4-L4-won': '9bc20f7b:17048',
  'h45-L40-lost': '37bef95a:73280',
  'h5-L5-won': '5d25ba68:18678',
  'h50-L150-won': 'c38f9bab:20103',
  'h50-L45-lost': '5f958457:48460',
  // ID-286: every entry re-recorded locally (Node 25): Toxin Canister joins every fight's offer pool (the
  // pool is in the state's text; a played fight also reshuffles). With it left out of `SQUAD_CARDS` the
  // ID-285 values below reproduce exactly (4ee18ea1:11963 for h1, 4ce48d19:13596 for the replay), so the
  // card adds no state key and draws no RNG on its own.
  // ID-285: every entry re-recorded locally (Node 25): Toxin Rounds joins every fight's offer pool, so the
  // offers (and the RNG) shift; with it left out of the pool the ID-287 values below reproduce exactly
  // (e0c6024f:11933 for h1, a0092725:13581 for the replay).
  // ID-287: every entry but h1 re-recorded locally (Node 25): non-fighting jobs reload slower.
  // CI (Node 22) confirms them; where it differs there, its value goes in NODE_22.
  // ID-320: h20-L40, h30-L27, h30-L70 and h50-L45 re-recorded locally (Node 25): Long Sight also
  // tightens spread and Speed Loaders shorten the throw gap, so long fights that pick them play
  // out differently. With those two effects backed out, the values above reproduce exactly.
  'replay-won': 'e7b492dd:13613',
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there. Taken from the branch on CI
 * (re-taken in ID-236), the same code path that matches main above byte for byte on Node 25.
 */
const NODE_22: Record<string, string> = {
  // ID-286: taken from the branch on CI after the pool change (the ID-285 entries were stale).
  'h20-L18-lost': '54af7d36:20809',
  // ID-320: h20-L40's Node 22 digest is to be taken from CI (its ID-286 value went stale with
  // the re-record above), as h45 and h50 were left in ID-265.
};

/** Node's major version: picks the digests recorded on that runtime. */
const nodeMajor = Number(process.versions.node.split('.')[0]);
const EXPECTED = nodeMajor === 22 ? { ...GOLDEN, ...NODE_22 } : GOLDEN;

describe('Normal is unchanged by difficulty modes (ID-218)', () => {
  it('matches the digests recorded before modes', () => {
    const out: Record<string, string> = {};
    for (const [n, level] of CASES) {
      const game = squadAt(n, level);
      const fresh = startSquadHorde(game, 11, 0);
      const horde = playSquadHorde(game, 11, undefined, undefined, n);
      out[`h${n}-L${level}-${horde.outcome}`] = digest({
        fresh,
        horde,
        next: finishSquadHorde(game, horde),
        result: squadResult(game, horde),
        power: squadPower(game),
        rec: recommendedPower(n),
        hp: hordeHp(n),
      });
    }
    // A replay of Horde 10 from a game at Horde 30.
    const far = squadAt(30, 20);
    const replay = playSquadHorde(far, 5, undefined, undefined, 10);
    out[`replay-${replay.outcome}`] = digest({
      replay,
      next: finishSquadHorde(far, replay),
      result: squadResult(far, replay),
    });
    expect(out).toEqual(EXPECTED);
  }, 600_000);
});
