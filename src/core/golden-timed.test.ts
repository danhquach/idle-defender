// ID-341: the timed twin of golden-normal.test.ts. Digests of a fresh timed horde, a played one, its
// finish and result and the recommended power, recorded after the balance pass's last data.ts edit
// (Node 25 on arm64; Node 22's values are taken from CI where they differ). With the timed flag on
// (set here, in memory) any change to the clock path's numbers fails here. golden-normal.test.ts
// stays flag off and untouched.
import { beforeAll, describe, expect, it } from 'vitest';
import { finishSquadHorde, squadResult, startSquadHorde } from './hordeonly.ts';
import { playSquadHorde } from './sim.ts';
import { hordeHp, recommendedPower, squadPower } from './squadpower.ts';
import { setTimedHordes, timedHordes } from './timedhorde.ts';
import { squadAt } from './balance/shared.ts';

beforeAll(() => {
  setTimedHordes(true);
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
  'h1-L1-won': 'f8c47b6e:12137',
  'h10-L9-won': 'd127997a:20159',
  'h20-L18-lost': 'fdfd69b:40907',
  'h20-L40-won': 'a7658bd9:20514',
  'h30-L27-lost': '5ba11a8:45494',
  'h30-L70-won': 'e127ca4d:20237',
  'h4-L4-won': 'c0706257:17126',
  'h45-L40-lost': '297193b:43698',
  'h5-L5-won': '2faf4855:19372',
  'h50-L150-won': '43332843:20366',
  'h50-L45-lost': '5bdc2010:43749',
  'replay-won': 'c5071671:13884',
};

/** CI's runtime (Node 22 on x64): the digests that differ there, taken from the branch on CI. */
const NODE_22: Record<string, string> = {
  'h20-L18-lost': '3a4e541a:40910',
  'h20-L40-won': 'ff53122d:20518',
  'h50-L150-won': '6c39476f:20366',
  'h50-L45-lost': 'e447a97a:43749',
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
