// Debug mode's damage and kill tally (ID-372): absent unless a debug fight starts it, a no-op then,
// and when on it counts the HP the enemies really lost (never overkill) and the kills by kind,
// without changing the fight.
import { describe, expect, it } from 'vitest';
import { newGame } from './game.ts';
import { tick } from './horde.ts';
import type { HordeState } from './hordetypes.ts';
import { startSquadHorde } from './hordeonly.ts';
import { noteDamage, noteHit, noteKill, startTally } from './tally.ts';
import { enemy, setup } from './testing.ts';
import { newHorde } from './horde.ts';

const NOW = 1_700_000_000_000;
const fresh = (n = 3): HordeState =>
  startSquadHorde({ ...newGame('horde', 1), hordeNumber: n }, 9, NOW, n);

/** Plays `steps` steps, adding up the HP the enemies lost (a dead one's last HP) and the deaths. */
function run(s0: HordeState, steps: number) {
  let s = s0;
  const hp = new Map<number, number>();
  let lost = 0;
  let dead = 0;
  for (let i = 0; i < steps; i++) {
    s = tick(s, 0.1);
    const now = new Set<number>();
    for (const e of s.enemies) {
      now.add(e.id);
      const was = hp.get(e.id) ?? e.maxHp;
      if (e.hp < was) lost += was - e.hp;
      hp.set(e.id, e.hp);
    }
    for (const [id, h] of hp) {
      if (now.has(id)) continue;
      lost += h;
      dead += 1;
      hp.delete(id);
    }
  }
  return { s, lost, dead };
}

describe('the debug tally (ID-372)', () => {
  it('is absent from a normal fight, and every helper is then a no-op', () => {
    const s = fresh();
    noteDamage(s, 'x', 5);
    noteKill(s, 'shambler');
    noteHit(s, { hp: 10 }, 5, 'x');
    expect('tally' in s).toBe(false);
    expect('tally' in run(s, 200).s).toBe(false);
  });

  it('does not change the fight: same state as an untallied run, bar the tally itself', () => {
    const plain = run(fresh(), 300).s;
    const t = fresh();
    startTally(t);
    const tallied = run(t, 300).s;
    const { tally, ...rest } = tallied;
    expect(tally).toBeDefined();
    expect(JSON.stringify(rest)).toBe(JSON.stringify(plain));
  });

  it('adds up the HP enemies lost, and the kills by kind', () => {
    const s = fresh(3);
    startTally(s);
    const { s: end, lost, dead } = run(s, 400);
    const dealt = Object.values(end.tally!.dealt).reduce((a, b) => a + b, 0);
    expect(dealt).toBeGreaterThan(0);
    expect(dealt).toBeCloseTo(lost, 4);
    const kills = Object.values(end.tally!.kills).reduce((a, b) => a! + b!, 0);
    expect(kills).toBe(dead);
    expect(kills).toBeGreaterThan(0);
  });

  it('keys survivors by their id and counts no overkill', () => {
    const s = newHorde(1, setup());
    startTally(s);
    const e = enemy(s, { hp: 10 });
    noteHit(s, e, 100, 'bob');
    noteHit(s, { hp: 0 }, 50, 'bob');
    noteHit(s, e, -5, 'bob');
    expect(s.tally!.dealt).toEqual({ bob: 10 });
    noteDamage(s, '__proto__', 5);
    noteDamage(s, 'fire', NaN);
    expect(Object.keys(s.tally!.dealt)).toEqual(['bob']);
    // A hostile key is dropped, and the map has no prototype to pollute.
    noteDamage(s, '__proto__', 5);
    expect(Object.getPrototypeOf(s.tally!.dealt)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    noteDamage(s, 'constructor', 3);
    const dealt: Record<string, number | undefined> = s.tally!.dealt;
    expect(dealt['constructor']).toBe(3);
    delete dealt['constructor'];
    noteKill(s, 'shambler');
    noteKill(s, 'shambler');
    expect(s.tally!.kills).toEqual({ shambler: 2 });
  });
});
