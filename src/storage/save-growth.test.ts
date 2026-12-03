// ID-315: a patrol sent with Swift Patrols keeps its shorter trip across a save. The save reader takes
// a trip of the full time or of one of the three shortened times and nothing in between.
import { describe, expect, it } from 'vitest';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { sendMapPatrol, tripMs, tripMsCut, withMap } from '../core/scout.ts';
import { decodeSave, encodeSave } from './save.ts';
import { NOW } from './testing.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

function camp(tech?: GameState['tech']): GameState {
  const g = newGame('horde');
  return withMap(
    {
      ...g,
      hordeNumber: 9,
      roster: [recruit(1)],
      reserve: [2, 3, 4].map((n) => recruit(n)),
      camp: { ...g.camp, recruits: 4 },
      ...(tech ? { tech } : {}),
    },
    123,
  );
}

function out(tech?: GameState['tech']): GameState {
  const g = camp(tech);
  const r = sendMapPatrol(g, g.map!.areas[0]!.kind, ['recruit-2'], 99, NOW);
  if (!r.ok) throw new Error(r.code);
  return r.game;
}

function reread(game: GameState, change: (g: Loose) => void = () => {}) {
  const save = JSON.parse(encodeSave(game, NOW));
  change(save.game);
  return decodeSave(JSON.stringify(save));
}

describe('save: a patrol sent with Swift Patrols (ID-315)', () => {
  const SP = ['swift-patrols-1', 'swift-patrols-2', 'swift-patrols-3'] as const;

  it('round-trips a shortened trip at each tier', () => {
    for (const n of [1, 2, 3]) {
      const g = out(SP.slice(0, n) as unknown as GameState['tech']);
      const p = g.map!.patrols[0]!;
      expect(p.backAt - p.sentAt).toBe(tripMs(p.danger, SP.slice(0, n) as never));
      expect(reread(g)?.game).toEqual(g);
    }
  });

  it('refuses a trip that is neither the full time nor a researched one', () => {
    const g = out(SP as unknown as GameState['tech']);
    const p = g.map!.patrols[0]!;
    // Exactly 5% off, a cut no node makes.
    const five = tripMsCut(p.danger, 5);
    expect(reread(g, (s) => (s.map.patrols[0].backAt = p.sentAt + five))).toBeNull();
    for (const bad of [1, -1, 60_000]) {
      expect(reread(g, (s) => (s.map.patrols[0].backAt += bad))).toBeNull();
    }
  });

  it('refuses hostile trip values', () => {
    const g = out(SP as unknown as GameState['tech']);
    const p = g.map!.patrols[0]!;
    for (const bad of [
      null,
      '1e3',
      String(p.backAt),
      1.5,
      1e308,
      -0.5,
      p.sentAt,
      -1,
      {},
      [],
      true,
    ]) {
      expect(
        reread(g, (s) => (s.map.patrols[0].backAt = bad)),
        String(bad),
      ).toBeNull();
    }
    // -0 is read as 0, which is before the send: refused unless sent at 0.
    expect(reread(g, (s) => (s.map.patrols[0].backAt = -0))).toBeNull();
  });

  it('refuses a shortened trip with no Swift Patrols researched', () => {
    const g = out(SP as unknown as GameState['tech']);
    expect(reread(g, (s) => delete s.tech)).toBeNull();
    // One researched cut does not allow a bigger one.
    const one = out(['swift-patrols-1']);
    const p = one.map!.patrols[0]!;
    expect(
      reread(one, (s) => (s.map.patrols[0].backAt = p.sentAt + tripMs(p.danger, SP as never))),
    ).toBeNull();
  });

  it('loads a trip sent at Swift I after Swift II is bought', () => {
    const sent = out(['swift-patrols-1']);
    const later = { ...sent, tech: ['swift-patrols-1', 'swift-patrols-2'] } as GameState;
    expect(reread(later)?.game).toEqual(later);
  });

  it('still takes the full time, as before', () => {
    const g = out();
    expect(reread(g)?.game).toEqual(g);
  });
});
