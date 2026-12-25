// ID-341: digests of a fresh timed horde, a played one, its
// finish and result and the recommended power, recorded after the balance pass's last data.ts edit
// (Node 25 on arm64; Node 22's values are taken from CI where they differ), so any change to the clock
// path's numbers fails here. ID-342 re-recorded them once, for the boss field `wave` becoming `stage`.
import { describe, expect, it } from 'vitest';
import { finishSquadHorde, squadResult, startSquadHorde } from './hordeonly.ts';
import { playSquadHorde } from './sim.ts';
import { hordeHp, recommendedPower, squadPower } from './squadpower.ts';
import { squadAt } from './balance/shared.ts';
import { asRecorded } from './testing.ts';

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
  'h1-L1-won': '1eb5c08e:9700',
  'h10-L9-won': '3ea3123a:17034',
  'h20-L18-lost': '3a406bc8:38369',
  'h20-L40-won': 'f197753a:17427',
  'h30-L27-lost': 'd70e3ab4:40282',
  'h30-L70-won': 'd45ab29a:17999',
  'h4-L4-won': '197279ea:14568',
  'h45-L40-lost': '766edda2:56446',
  'h5-L5-won': '41e297d0:15927',
  'h50-L150-won': '4e175bd2:17741',
  'h50-L45-lost': 'df6f6e8a:42813',
  'replay-won': 'a191d6d4:11446',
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
 * ID-364: `TIMED.bossHp` 0.4, the Horrors 15 s apart, `rec.timed.boss` 1.5 and `TIMED.modeHp` re-recorded h10, h20, h30 and h50 (both
 * cases each) and the replay on Node 25: the Horde 10 row is h10-L9-won. h1, h4, h5 and h45 did not move. The Node 22 entries are
 * dropped until CI's values are filled in.
 * ID-366 (#736): the 150 s / 210 s clocks, `clockHp`, the last surge at 3x and the refitted Recommended Power re-recorded every case
 * on Node 25 (same outcomes: the keys did not change). The Node 22 entries below are taken from this ticket's CI.
 * ID-365 (#735): `POWER.rec.timed`, `TIMED.recPlain`, `TIMED.recBoss` re-recorded h10, h20 (both), h30 (both), h45 and h50 (both) on Node 25 (only `rec`
 * moved: the fights, outcomes and keys did not); h1, h4, h5 and the replay did not move. The Node 22 entries below are taken from this ticket's CI.
 * ID-377 re-recorded every case because the digest covers the saved game, which lost the full-game
 * fields; each equals main's with those keys removed (Node 24, and Node 22 for its entries).
 */
const NODE_22: Record<string, string> = {
  'h20-L18-lost': '983eaed6:38370',
  'h20-L40-won': '7fd25f4:17429',
  'h45-L40-lost': 'a268e89a:56448',
  'h50-L150-won': 'd6b99cc0:17741',
  'h50-L45-lost': '34b335e6:42813',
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
        fresh: asRecorded(fresh),
        horde: asRecorded(horde),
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
      replay: asRecorded(replay),
      next: finishSquadHorde(far, replay),
      result: squadResult(far, replay),
    });
    expect(out).toEqual(EXPECTED);
  }, 600_000);
});
