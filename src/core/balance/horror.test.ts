// Balance: the Mutated Horror boss fight (see shared.ts).
import { describe, expect, it } from 'vitest';
import { segmentMaxHp } from '../base.ts';
import { postUsable } from '../cards.ts';
import { HORROR, type HorrorAbility } from '../data.ts';
import { hordeXp } from '../game.ts';
import { layoutOf, standing, tick } from '../horde.ts';
import type { HordeState } from '../hordetypes.ts';
import { answerOffer } from '../sim.ts';
import { fieldGame, fieldHorde, linedWall, type FieldGame } from '../testing.ts';
import { cacheFor } from './cache.ts';
import { bareGame, SEEDS } from './shared.ts';

const keep = cacheFor(import.meta.url);

describe('the Mutated Horror (ID-024)', () => {
  // A Horde 10 reference camp: the starting wall in concrete, every wall-walk spot
  // built, and the starter roster with the XP of winning Hordes 1–9 (the level bonus with it, ID-146).
  // The Horror alone (its last wave's crowd left out), with the whole squad posted from
  // the start, as recruit cards would have done by then.
  const veteranXp = Array.from({ length: 9 }, (_, i) => hordeXp(i + 1)).reduce((a, b) => a + b);
  function camp(lined: boolean, squad: number): FieldGame {
    let game = fieldGame({
      ...bareGame(10),
      roster: bareGame(10)
        .roster.slice(0, squad)
        .map((d) => ({ ...d, xp: veteranXp })),
    });
    if (lined) game = { ...game, base: linedWall(game.base, 0) };
    const base = structuredClone(game.base);
    for (const seg of base.layers[0]!.slots) {
      if (!seg) continue;
      seg.tier = 'concrete';
      seg.maxHp = seg.hp = segmentMaxHp(seg.kind, 'concrete');
    }
    return { ...game, base };
  }
  function bossFight(game: FieldGame, ability: HorrorAbility, seed: number): HordeState {
    // The first defender on the usable post furthest forward, the rest on the bench.
    const { layers, posts } = layoutOf(game.base);
    const front = posts.filter((p) => postUsable(layers, p)).reduce((a, b) => (b.x > a.x ? b : a));
    let s = fieldHorde(game, seed, game.roster[0]!.id, front.id);
    s.wave = s.waveCount;
    s.toSpawn = 0;
    s.bosses = [
      { kind: 'horror', skills: [ability], stage: s.waveCount, hp: 1, elite: false, id: null },
    ];
    for (const spec of s.bench) {
      const post = s.posts.find(
        (p) => p.defenderId === null && p.kind !== 'ground' && postUsable(s.layers, p),
      );
      if (!post) break;
      post.defenderId = spec.id;
      s.defenders.push(standing(spec, post, 0));
      s.tookPart.push(spec.id);
    }
    s.bench = [];
    while (s.outcome === 'fighting') {
      if (s.time > 900) throw new RangeError('bossFight: never ended');
      s = s.offer || s.replace ? answerOffer(s) : tick(s, 60);
    }
    return s;
  }
  /** Wins out of SEEDS, and the wall HP left over all of them. */
  function play(game: FieldGame, ability: HorrorAbility): { won: number; wall: number } {
    const runs = Array.from({ length: SEEDS }, (_, i) => bossFight(game, ability, i + 1));
    return {
      won: runs.filter((r) => r.outcome === 'won').length,
      wall: runs.reduce(
        (n, r) => n + r.layers[0]!.segments.reduce((m, g) => m + Math.max(0, g.hp), 0),
        0,
      ),
    };
  }
  /** `fn` run with every ability switched off. */
  function plain<T>(fn: () => T): T {
    const h = HORROR as unknown as {
      brood: { count: number };
      charge: { speed: number; hit: number };
      regen: { rate: number };
    };
    const saved = structuredClone(h);
    try {
      h.brood.count = 0;
      h.charge.speed = 1;
      h.charge.hit = 1;
      h.regen.rate = 0;
      return fn();
    } finally {
      Object.assign(h, saved);
    }
  }
  const line = camp(true, 3);
  const abilities: HorrorAbility[] = ['brood', 'charge', 'regen'];

  it('a full firing line beats each Horror on some seeds; a lone pistol Gunner never does', () => {
    for (const ability of abilities) {
      expect(keep(`line ${ability}`, () => play(line, ability)).won, ability).toBeGreaterThan(0);
      expect(keep(`lone ${ability}`, () => play(camp(false, 1), ability)).won, ability).toBe(0);
    }
  }, 60_000);

  it('each ability makes it harder: fewer wins, or as many with more wall lost', () => {
    for (const ability of abilities) {
      const on = keep(`line ${ability}`, () => play(line, ability));
      const off = keep(`plain ${ability}`, () => plain(() => play(line, ability)));
      expect(on.won, ability).toBeLessThanOrEqual(off.won);
      if (on.won === off.won) expect(on.wall, ability).toBeLessThan(off.wall);
    }
  }, 60_000);
});
