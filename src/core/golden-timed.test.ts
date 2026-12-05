// ID-341: digests of a fresh timed horde, a played one, its
// finish and result and the recommended power, recorded after the balance pass's last data.ts edit
// (Node 25 on arm64; Node 22's values are taken from CI where they differ), so any change to the clock
// path's numbers fails here. ID-342 re-recorded them once, for the boss field `wave` becoming `stage`.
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

const GOLDEN: Record<string, string> = {
  'h1-L1-won': '2dd3522c:12025',
  'h10-L9-won': 'a6ddb695:20068',
  'h20-L18-lost': 'd355e7ad:37121',
  'h20-L40-won': 'ea62a9c2:20455',
  'h30-L27-lost': '1282308e:43697',
  'h30-L70-won': '7df76af0:20201',
  'h4-L4-won': '4fa6ba10:17044',
  'h45-L40-lost': '8e44dc7e:43622',
  'h5-L5-won': 'bbdae9b5:18875',
  'h50-L150-won': '5e4bec6d:20368',
  'h50-L45-lost': '7d7f5736:44623',
  'replay-won': '6e7c1731:13807',
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there, taken from the branch on CI.
 * ID-342: every case but h1 re-recorded on Node 25 for the boss field `wave` becoming `stage` (each
 * boss entry is one character longer; every digest with its `stage` read back as `wave` equals the
 * one it replaces, shown before the change). The Node 22 entries (h20-L18, h20-L40, h50-L150, h50-L45)
 * are dropped until CI's Node 22 values are filled in.
 * ID-360: the Recommended Power refit (Hordes 1-8, boss 1.7) re-recorded h1, h4, h5, h10, h20, h30 and h50
 * on Node 25: only their `rec` moved (h45 and the replay, which carry the same fights, are unchanged), so no
 * fight moved. The Node 22 entries are dropped again until CI's values are filled in.
 */
const NODE_22: Record<string, string> = {
  // ID-360: taken from CI's Node 22 run after the Recommended refit.
  'h20-L18-lost': '6a76fba7:37124',
  'h20-L40-won': 'e616d382:20459',
  'h50-L45-lost': '30ef5058:44623',
  'h50-L150-won': '3c16f6a7:20368',
};

/** Node's major version: picks the digests recorded on that runtime. */
const nodeMajor = Number(process.versions.node.split('.')[0]);
const EXPECTED = nodeMajor === 22 ? { ...GOLDEN, ...NODE_22 } : GOLDEN;

describe('the timed path is pinned (ID-341)', () => {
  it('matches the digests recorded after the balance pass', () => {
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
