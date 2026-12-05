// ID-341: the timed twin of golden-normal.test.ts. Digests of a fresh timed horde, a played one, its
// finish and result and the recommended power, recorded after the balance pass's last data.ts edit
// (Node 25 on arm64; Node 22's values are taken from CI where they differ). It runs on the shipping
// default (the flag is on since ID-343, asserted below), so any change to the clock path's numbers fails
// here. golden-normal.test.ts forces the flag off and its digests are unchanged.
import { beforeAll, describe, expect, it } from 'vitest';
import { finishSquadHorde, squadResult, startSquadHorde } from './hordeonly.ts';
import { playSquadHorde } from './sim.ts';
import { hordeHp, recommendedPower, squadPower } from './squadpower.ts';
import { timedHordes } from './timedhorde.ts';
import { squadAt } from './balance/shared.ts';

// ID-343: the shipping default, not a forced flag.
beforeAll(() => {
  expect(timedHordes()).toBe(true);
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

const GOLDEN: Record<string, string> = {
  'h1-L1-won': '2eb7094e:12025',
  'h10-L9-won': 'f6ccc56c:20066',
  'h20-L18-lost': '9532e9f4:37117',
  'h20-L40-won': '36a6a833:20451',
  'h30-L27-lost': 'bff7c412:43691',
  'h30-L70-won': '39e0ffe2:20195',
  'h4-L4-won': 'ae4602ab:17042',
  'h45-L40-lost': 'f6a58f88:43618',
  'h5-L5-won': '95591e13:18874',
  'h50-L150-won': '3d13ae93:20362',
  'h50-L45-lost': 'f55bd20e:44617',
  'replay-won': 'fed33244:13806',
};

/**
 * CI's runtime (Node 22 on x64): the digests that differ there, taken from the branch on CI.
 * ID-357: every case re-recorded on Node 25 after the card rework (ID-350 – ID-356) merged with the
 * timed path; the Node 22 entries taken from this branch on CI. ID-343: only h1 changed (TIMED.earlyHp[0]); its
 * Node 22 value, if it differs from Node 25's, comes from CI in a follow-up commit.
 */
const NODE_22: Record<string, string> = {
  'h20-L18-lost': '1f6630ca:37120',
  'h20-L40-won': 'cb2d16bb:20455',
  'h50-L150-won': '206e6837:20362',
  'h50-L45-lost': '4733d552:44617',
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
