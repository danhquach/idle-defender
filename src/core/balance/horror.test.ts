// Balance: the Mutated Horror boss fight (see shared.ts).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { segmentMaxHp } from '../base.ts';
import { postUsable } from '../cards.ts';
import { BOSS_SKILL, HORROR, STEP, TIMED, type HorrorAbility } from '../data.ts';
import { hordeXp } from '../game.ts';
import { layoutOf, standing, tickInPlace } from '../horde.ts';
import type { HordeState } from '../hordetypes.ts';
import { answerOffer } from '../sim.ts';
import { fieldGame, fieldHorde, linedWall, type FieldGame, noSpawns } from '../testing.ts';
import { cacheFor } from './cache.ts';
import { bareGame, SEEDS } from './shared.ts';

const keep = cacheFor(import.meta.url);
const grow = BOSS_SKILL.broodGrow;
const armourFrom = TIMED.armour.from;
const wallHp = (s: HordeState): number =>
  s.layers[0]!.segments.reduce((n, g) => n + Math.max(0, g.hp), 0);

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
  /**
   * How the fight ended, and the wall HP at the first step with the boss come and nobody left
   * (at the end if lost): the clock runs on after that, and the wall is repaired meanwhile.
   */
  function bossFight(
    game: FieldGame,
    ability: HorrorAbility,
    seed: number,
  ): { outcome: HordeState['outcome']; wall: number } {
    // The first defender on the usable post furthest forward, the rest on the bench.
    const { layers, posts } = layoutOf(game.base);
    const front = posts.filter((p) => postUsable(layers, p)).reduce((a, b) => (b.x > a.x ? b : a));
    let s = fieldHorde(game, seed, game.roster[0]!.id, front.id);
    s.wave = s.waveCount;
    noSpawns(s);
    // Due at once, at its stage's HP: the clock's ×`bossHp` taken back out.
    const hp = 1 / TIMED.bossHp;
    s.bosses = [
      { kind: 'horror', skills: [ability], stage: s.waveCount, hp, elite: false, id: null, at: 0 },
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
    let wall: number | undefined;
    while (s.outcome === 'fighting') {
      if (s.time > 900) throw new RangeError('bossFight: never ended');
      s = s.offer ? answerOffer(s) : tickInPlace(s, STEP);
      if (wall === undefined && s.bosses[0]!.id !== null && s.enemies.length === 0) {
        wall = wallHp(s);
      }
    }
    return { outcome: s.outcome, wall: wall ?? wallHp(s) };
  }
  /** Wins out of SEEDS, and the wall HP left over all of them. */
  function play(game: FieldGame, ability: HorrorAbility): { won: number; wall: number } {
    const runs = Array.from({ length: SEEDS }, (_, i) => bossFight(game, ability, i + 1));
    return {
      won: runs.filter((r) => r.outcome === 'won').length,
      wall: runs.reduce((n, r) => n + r.wall, 0),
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
  // The camp measures one ability as designed: no Brood growth (ID-099), which the shipped
  // bosses have and which would also keep the switched-off Broodmother spawning. Nor the
  // clock's armour growth (from Horde 8), which the camp's Horde 10 would add to the Horror. A
  // Brood's Shamblers have the clock's HP: 141 here, where a wave's had 176 (ID-382).
  beforeAll(() => {
    (BOSS_SKILL as { broodGrow: number }).broodGrow = 0;
    (TIMED.armour as { from: number }).from = 10;
  });
  afterAll(() => {
    (BOSS_SKILL as { broodGrow: number }).broodGrow = grow;
    (TIMED.armour as { from: number }).from = armourFrom;
  });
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
