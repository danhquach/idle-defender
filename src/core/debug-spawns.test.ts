// Debug mode's spawn amount (ID-372): a timed fight's plain-enemy count times a fixed multiplier,
// never below what is sent, bosses apart, refused for anything off the list.
import { describe, expect, it } from 'vitest';
import {
  jumpToClock,
  jumpToZero,
  reachHorde,
  scaleSpawns,
  SPAWN_SCALES,
  type DebugFight,
} from './debug.ts';
import { newGame } from './game.ts';
import { newHorde, tick } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import { startSquadHorde } from './hordeonly.ts';
import { chooseCard } from './cards.ts';
import { setup } from './testing.ts';
import { clockOf } from './timedhorde.ts';

const NOW = 1_700_000_000_000;
const okFight = (r: DebugFight): HordeState => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const reason = (r: DebugFight): string => (r.ok ? 'ok' : r.reason);
const fresh = (): HordeState => {
  const g = reachHorde(newGame('horde', 1), 5);
  if (!g.ok) throw new Error(g.reason);
  return startSquadHorde(g.game, 9, NOW, 5);
};
/** A horde the one-survivor squad holds for the whole clock, so a played fight is not cut short. */
const easy = (): HordeState => startSquadHorde(newGame('horde', 1), 9, NOW, 1);
/** One step of the fight, a level-up offer answered with its first card (an open offer holds the clock). */
const step = (s: HordeState): HordeState => {
  const x = s.offer ? chooseCard(s, 0) : s;
  return tick(x, 0.1);
};
const play = (s: HordeState, steps: number): HordeState => {
  let x = s;
  for (let i = 0; i < steps; i++) x = step(x);
  return x;
};
/** Plays until the fight's clock reads `t` seconds. */
const playTo = (s: HordeState, t: number): HordeState => {
  let x = s;
  while (clockOf(x) < t && x.outcome === 'fighting') x = step(x);
  return x;
};

describe('spawn amount (ID-372)', () => {
  it('lists the seven multipliers', () => {
    expect([...SPAWN_SCALES]).toEqual([0.25, 0.5, 1, 1.5, 2, 3, 4]);
  });

  it('1x leaves a played fight identical to an unscaled one', () => {
    const plain = fresh();
    const base = plain.timed!.total;
    const scaled = okFight(scaleSpawns(plain, base, 1));
    expect(JSON.stringify(scaled)).toBe(JSON.stringify(plain));
    expect(JSON.stringify(play(scaled, 300))).toBe(JSON.stringify(play(plain, 300)));
  });

  it('sets the total to base times the multiplier, and what is left to send with it', () => {
    const s = fresh();
    const base = s.timed!.total;
    for (const x of SPAWN_SCALES) {
      const r = okFight(scaleSpawns(s, base, x));
      expect(r.timed!.total).toBe(Math.round(base * x));
      expect(r.toSpawn).toBe(r.timed!.total - r.timed!.sent);
    }
    expect(okFight(scaleSpawns(s, base, 2)).timed!.total).toBe(base * 2);
    // The input is never changed.
    expect(s.timed!.total).toBe(base);
  });

  it('2x sends twice the plain enemies over a played fight; bosses are as they were', () => {
    const s = fresh();
    const base = s.timed!.total;
    const double = okFight(scaleSpawns(s, base, 2));
    expect(double.bosses).toEqual(s.bosses);
    // The curve scales with the total: a minute in, twice the enemies have come.
    const one = play(s, 600).timed!.sent;
    const two = play(double, 600).timed!.sent;
    expect(one).toBeGreaterThan(5);
    expect(two).toBeGreaterThan(one * 1.5);
  });

  it('0.25x mid-fight never drops the total below what is sent, and the owed ledger fits', () => {
    const s = play(fresh(), 600);
    expect(s.timed!.sent).toBeGreaterThan(4);
    const r = okFight(scaleSpawns(s, s.timed!.total, 0.25));
    expect(r.timed!.total).toBeGreaterThanOrEqual(r.timed!.sent);
    expect(r.timed!.owed).toBeLessThanOrEqual(r.timed!.total - r.timed!.sent);
    expect(r.toSpawn).toBeGreaterThanOrEqual(0);
    const tiny = okFight(scaleSpawns(s, 1, 0.25));
    expect(tiny.timed!.total).toBe(tiny.timed!.sent);
    expect(tiny.toSpawn).toBe(0);
    expect(play(tiny, 50).timed!.sent).toBe(tiny.timed!.sent);
  });

  it("1x mid-fight sets the rest of the curve to the fight's own count", () => {
    const s = fresh();
    const base = s.timed!.total;
    const mid = play(s, 100);
    const four = okFight(scaleSpawns(mid, base, 4));
    const back = okFight(scaleSpawns(four, base, 1));
    expect(back.timed!.rate).toBe(base);
    expect(back.timed!.total - back.timed!.sent).toBeLessThan(base);
  });

  /** Plays to the clock's end, noting the most plain enemies any one step sent. */
  function toEnd(s0: HordeState): { end: HordeState; most: number } {
    let s = s0;
    let most = 0;
    // Until the clock is out (the last plain enemy is sent by then, or dropped at the live cap).
    while (s.outcome === 'fighting' && clockOf(s) < s.timed!.seconds + 1) {
      const before = s.timed!.sent;
      s = step(s);
      most = Math.max(most, s.timed!.sent - before);
    }
    return { end: s, most };
  }

  it.each([2, 4])(
    '%sx picked mid-fight spreads over the rest of the curve, no pile-up at the end',
    (x) => {
      const base = easy().timed!.total;
      const mid = playTo(easy(), 75);
      expect(mid.outcome).toBe('fighting');
      const sent = mid.timed!.sent;
      const changed = okFight(scaleSpawns(mid, base, x));
      const left = changed.timed!.total - sent;
      // Half the curve is run: about half of base x is still to come.
      expect(left).toBeGreaterThan(base * x * 0.3);
      expect(left).toBeLessThan(base * x * 0.7);
      const { end, most } = toEnd(changed);
      expect(end.outcome).toBe('fighting');
      expect(most).toBeLessThanOrEqual(8);
      expect(end.timed!.sent + (end.timed!.dropped ?? 0)).toBe(changed.timed!.total);
      expect(end.timed!.sent).toBeGreaterThan(sent + left * 0.5);
    },
  );

  it('0.25x mid-fight keeps sending, at the lower pace', () => {
    const base = easy().timed!.total;
    const mid = playTo(easy(), 75);
    const changed = okFight(scaleSpawns(mid, base, 0.25));
    const more = changed.timed!.total - changed.timed!.sent;
    expect(more).toBeGreaterThan(0);
    const { end, most } = toEnd(changed);
    expect(most).toBeLessThanOrEqual(3);
    expect(end.timed!.sent).toBeGreaterThan(mid.timed!.sent + more * 0.5);
  });

  it('jumpToClock works with a rate set, and is refused in overtime like the change', () => {
    const base = easy().timed!.total;
    const changed = okFight(scaleSpawns(playTo(easy(), 30), base, 3));
    const jumped = okFight(jumpToClock(changed, 140));
    expect(jumped.timed!.owed).toBeLessThanOrEqual(jumped.timed!.total - jumped.timed!.sent);
    expect(play(jumped, 5).timed!.sent).toBeGreaterThan(changed.timed!.sent);
    const over = okFight(jumpToZero(changed));
    expect(reason(scaleSpawns(over, base, 2))).toBe('The clock is out');
  });

  it('refuses anything off the list, a wave fight and a finished fight', () => {
    const s = fresh();
    const base = s.timed!.total;
    for (const x of [0, -1, 0.3, 5, NaN, Infinity, -Infinity, 2.0000001, Number.MAX_VALUE]) {
      expect(reason(scaleSpawns(s, base, x))).toBe('No such spawn amount');
    }
    expect(reason(scaleSpawns(newHorde(1, setup()), 10, 2))).toBe('Timed fights only');
    const over = { ...s, outcome: 'won' as const };
    expect(reason(scaleSpawns(over, base, 2))).toBe('The fight is over');
  });
});
