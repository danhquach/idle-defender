// ID-218: Normal must stay a no-op. Digests of a fresh horde, a played horde, its finish and
// result and the recommended power, recorded on main before difficulty modes landed, for a
// spread of Normal hordes plus a replay. Any change to Normal's numbers fails here.
import { beforeAll, describe, expect, it } from 'vitest';
import { finishSquadHorde, squadResult, startSquadHorde } from './hordeonly.ts';
import { playSquadHorde } from './sim.ts';
import { hordeHp, recommendedPower, squadPower } from './squadpower.ts';
import { setTimedHordes, timedHordes } from './timedhorde.ts';
import { squadAt } from './balance/shared.ts';

// ID-343: the clock ships on; these digests are the wave path's, so the flag is forced off here. They
// staying unchanged is the proof that switching the flag off restores the old fight.
beforeAll(() => {
  setTimedHordes(false);
  expect(timedHordes()).toBe(false);
});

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
  'h1-L1-won': '53e4512d:11925',
  'h10-L9-won': '97e61734:19988',
  'h20-L18-lost': 'b014621:40796',
  'h20-L40-won': 'b1487f6:19854',
  'h30-L27-lost': '9fd4f989:48696',
  'h30-L70-won': 'e28e35e2:19936',
  'h4-L4-won': '7eeecccf:16940',
  'h45-L40-lost': 'ff99cd49:67750',
  'h5-L5-won': 'c79d4477:18782',
  'h50-L150-won': '504df428:20023',
  'h50-L45-lost': '3332dd47:49168',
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
  // ID-351: every entry re-recorded locally (Node 25): Reinforce and Sandbags became Bulwark, one card offered
  // from the start, so the offers (and the RNG) shift. NODE_22 holds CI's Node 22 values.
  // ID-354: every entry re-recorded locally (Node 25): Kevlar Vests and First Aid Kits became Vests & Medkits,
  // one card offered from the start (no hurt-survivor gate), so the offers (and the RNG) shift.
  // ID-352: every entry re-recorded locally (Node 25): Patch Up and Field Repairs became Repair Crew (rare,
  // offered for a hurt survivor too, and it heals), so the offers (and the RNG) shift.
  // ID-350: h4-L4, h5-L5, h50-L150, h50-L45 and replay re-recorded locally (Node 25): a slot that holds a card
  // offers its other cards as add-ons, never as swaps, so the offers (and the RNG) shift. The other entries and
  // NODE_22's two (h20-L18, h20-L40) are unchanged.
  // ID-355: h20-L40, h30-L27, h5-L5 and h50-L45 re-recorded locally (Node 25): their plays pick Long Sight or
  // Speed Loaders, whose far crit and first-shot bonus change those fights. With both bonuses set to 0 every
  // entry above reproduces exactly. NODE_22's h20-L40 entry is dropped until CI's Node 22 value is filled in.
  'replay-won': '4fcde605:13729',
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there. Taken from the branch on CI
 * (re-taken in ID-236), the same code path that matches main above byte for byte on Node 25.
 */
const NODE_22: Record<string, string> = {
  // ID-352: taken from the branch on CI after the re-record above (the old entries went stale).
  'h20-L18-lost': 'b39c88b5:40803',
  // ID-355: h20-L40-won taken from CI after its Node 25 value changed.
  'h20-L40-won': '71066596:19858',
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
