import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './game.ts';
import type { HordeState } from './hordetypes.ts';
import { answerOffer, gearUp, nearestEnemy, playSquadHorde, summarise } from './sim.ts';
import { loadoutFrom } from './loadout.ts';
import { gunPower, rollWeapon } from './armoury.ts';
import { recruit } from './camp.ts';
import { createRng } from './rng.ts';
import { newHorde } from './horde.ts';
import { enemy, fieldHorde, setup } from './testing.ts';

/** Horde 1 on the starting base: bob on post 0, jack and john on the bench. */
const fresh = (): HordeState => fieldHorde(newGame(), 1);

describe('answerOffer', () => {
  it('takes the recruit card when one is offered', () => {
    const s = fresh();
    s.offer = [
      { kind: 'upgrade', id: 'sharpshooter' },
      { kind: 'recruit', defender: { ...s.bench[1]! } },
      { kind: 'upgrade', id: 'bulwark' },
    ];
    const after = answerOffer(s);
    expect(after.offer).toBeNull();
    expect(after.defenders.map((d) => d.id)).toEqual(['bob', 'john']);
    expect(after.mods.damage).toBe(1);
  });

  it('takes the first card when no recruit is offered', () => {
    const s = fresh();
    s.offer = [
      { kind: 'upgrade', id: 'sharpshooter' },
      { kind: 'upgrade', id: 'rapid-fire' },
      { kind: 'upgrade', id: 'bulwark' },
    ];
    expect(answerOffer(s).mods.damage).toBeCloseTo(1.1);
  });

  it('sends the first bench defender in for an injured one', () => {
    const s = fresh();
    const [bob] = s.defenders.splice(0, 1);
    s.posts[0]!.defenderId = null;
    s.injured.push({
      defender: { id: 'bob', name: 'Bob', loadout: loadoutFrom('pistol') },
      postId: bob!.postId,
      at: 0,
      offered: false,
      by: null,
    });
    s.replace = { injuredId: 'bob', postId: 0 };
    const after = answerOffer(s);
    expect(after.replace).toBeNull();
    expect(after.defenders.map((d) => [d.id, d.postId])).toEqual([['jack', 0]]);
  });

  it('throws with nothing open', () => {
    expect(() => answerOffer(fresh())).toThrow(RangeError);
  });
});

describe('summarise', () => {
  it('reads the result off a finished horde', () => {
    const h = fresh();
    h.outcome = 'lost';
    h.wave = 3;
    h.time = 100.4;
    const lost = h.layers[0]!.segments[0]!.maxHp;
    h.layers[0]!.segments[0]!.hp = 0;
    const max = h.layers[0]!.segments.reduce((t, g) => t + g.maxHp, 0);
    expect(summarise(h, 5)).toEqual({
      hordeNumber: 1,
      seed: 5,
      outcome: 'lost',
      wave: 3,
      waveCount: 5,
      seconds: 100,
      tookPart: 1,
      injured: 0,
      wallLeft: (max - lost) / max,
    });
  });

  it('counts no wall as none left, and throws mid-fight', () => {
    const h = fresh();
    expect(() => summarise(h, 1)).toThrow(RangeError);
    h.outcome = 'won';
    h.layers = [];
    expect(summarise(h, 1).wallLeft).toBe(0);
  });
});

describe('gearUp (ID-096)', () => {
  it('hands the stash’s strongest guns to the weakest-armed survivors, while they are stronger', () => {
    const relic = rollWeapon(createRng(1), 'h1', 'rifle', 'relic');
    const rusty = rollWeapon(createRng(2), 'h2', 'smg', 'rusty');
    const g: GameState = {
      ...newGame('horde'),
      roster: [recruit(1), recruit(2)],
      armoury: [rusty, relic],
    };
    expect(gunPower(relic)).toBeGreaterThan(gunPower(rusty));
    const after = gearUp(g);
    const held = after.roster.map((d) => d.loadout.primary);
    expect(held).toContainEqual(relic);
    // The rusty gun goes on only if it beats the pistol it would replace.
    const rustyBetter = gunPower(rusty) > gunPower('pistol');
    expect(held.some((h) => h === rusty || (typeof h === 'object' && h.uid === 'h2'))).toBe(
      rustyBetter,
    );
    expect(g.roster.every((d) => d.loadout.primary === 'pistol')).toBe(true); // input untouched
    // Nothing better in the stash: no change.
    expect(gearUp(after)).toEqual(after);
  });
});

describe('playSquadHorde (ID-105)', () => {
  // The starting game picks two skills, so the scripted player looks every second to use them.
  it('watching only looks: the fight is the same as one not watched', () => {
    const game = newGame('horde');
    expect(game.skillPick.length).toBeGreaterThan(0);
    const seen = { nearest: Infinity };
    const watched = playSquadHorde(game, 1000, undefined, seen);
    expect(watched).toEqual(playSquadHorde(game, 1000));
    expect(seen.nearest).toBeLessThan(Infinity);
  });
});

describe('nearestEnemy (ID-096)', () => {
  it('px from the wall’s face to the closest standing enemy; 0 at it, Infinity with none', () => {
    const s = newHorde(1, setup());
    expect(nearestEnemy(s)).toBe(Infinity);
    const built = s.layers.filter((l) => l.segments.some((seg) => seg.kind !== null));
    const face = Math.max(...built.map((l) => l.x)) + 20;
    enemy(s, { x: face + 300, y: 200 });
    enemy(s, { x: face + 500, y: 200 });
    expect(nearestEnemy(s)).toBe(300);
    enemy(s, { x: face + 10, y: 200, hp: 0 }); // dead: not counted
    expect(nearestEnemy(s)).toBe(300);
    enemy(s, { x: face - 5, y: 200 });
    expect(nearestEnemy(s)).toBe(0);
  });
});
