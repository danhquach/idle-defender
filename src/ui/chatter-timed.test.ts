// Survivor chatter on a timed horde (ID-339, design "Timed hordes" part 6): a surge beaten, the
// clock running out, and the last enemy in overtime; the wave path's "wave cleared" stays off.
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHAT_LINES,
  chatter,
  newChat,
  PERSONALITIES,
  type ChatEvent,
  type ChatState,
} from './chatter.ts';
import { STEP, TIMED_HORDES } from '../core/data.ts';
import { newHorde } from '../core/horde.ts';
import type { HordeState } from '../core/hordetypes.ts';
import { setTimedHordes } from '../core/timedhorde.ts';
import { enemy, setup } from '../core/testing.ts';

afterEach(() => setTimedHordes(TIMED_HORDES));

/** A timed Horde 5 (one surge, 54-60 s) with one survivor, nothing to spawn, nobody firing. */
function fight(): HordeState {
  const s = newHorde(1, { ...setup(), hordeNumber: 5, harder: true, timed: true });
  s.toSpawn = 0;
  s.defenders[0]!.nextShotAt = 1e9;
  return s;
}
const later = (s: HordeState, f: (t: HordeState) => void): HordeState => {
  const t = structuredClone(s);
  t.time += STEP;
  f(t);
  return t;
};
const begun = (s: HordeState): ChatState => chatter(newChat(), null, s, 0, 'full');
const events = (c: ChatState): [string, ChatEvent][] => c.bubbles.map((b) => [b.by, b.event]);

describe('chatter on the clock (ID-339)', () => {
  it('every personality has lines for a surge beaten and the clock out', () => {
    for (const p of PERSONALITIES) {
      expect(CHAT_LINES[p].surge.length).toBeGreaterThanOrEqual(3);
      expect(CHAT_LINES[p].clockOut.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('a surge beaten: its last enemy down once the surge is over', () => {
    const s = fight();
    s.time = 58;
    s.swarm = true;
    enemy(s, { surge: true });
    enemy(s, {});
    // The surge's enemy dies while the other stands: marker off, a surge beaten.
    const done = later(s, (x) => {
      x.swarm = false;
      x.enemies = x.enemies.filter((e) => !e.surge);
    });
    expect(events(chatter(begun(s), s, done, 0.03, 'full'))).toEqual([['a', 'surge']]);
  });

  it('no surge call when a plain enemy of a late stage dies', () => {
    const s = fight();
    s.time = 15;
    enemy(s, { wave: 3 });
    enemy(s, { wave: 3 });
    const gone = later(s, (x) => x.enemies.pop());
    expect(chatter(begun(s), s, gone, 0.03, 'full').bubbles.map((b) => b.event)).not.toContain(
      'surge',
    );
  });

  it('the clock running out says so once, with enemies standing', () => {
    const s = fight();
    s.time = s.timed!.seconds - STEP / 2;
    enemy(s, {});
    enemy(s, {});
    const out = later(s, () => {});
    expect(events(chatter(begun(s), s, out, 0.03, 'full'))).toEqual([['a', 'clockOut']]);
    const after = later(out, () => {});
    expect(chatter(begun(out), out, after, 0.03, 'full').bubbles).toEqual([]);
  });

  it('the last enemy in overtime is the usual last-enemy call', () => {
    const s = fight();
    s.time = s.timed!.seconds + 5;
    enemy(s, {});
    enemy(s, {});
    const one = later(s, (x) => x.enemies.pop());
    expect(events(chatter(begun(s), s, one, 0.03, 'full'))).toEqual([['a', 'lastEnemy']]);
  });

  it('an empty field mid-clock is not a wave cleared', () => {
    const s = fight();
    s.time = 20;
    enemy(s, {});
    const none = later(s, (x) => (x.enemies = []));
    expect(chatter(begun(s), s, none, 0.03, 'full').bubbles).toEqual([]);
  });
});
