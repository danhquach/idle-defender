// Balance: farming (ID-098, ID-102, ID-363 #729; see shared.ts). Farming far below the wall is never a faster way to get
// stronger than farming near it. The worst-luck guarantee test (seeds 1000 and 2000 to Horde 13) is covered by
// pace.test.ts, whose worst-luck campaigns include them.
// The camps are real ones: five scripted campaigns (`playSquadCampaign(i x 1000, 20)`), each camp at the first replay
// under a new horde: after a loss (17 camps: near wins 0.91, XP 2.61x, Squad Power 2.78x) or during a rest wait (21 camps:
// 0.75, 2.16x, 2.57x); both kinds are kept, as the campaign meets them. Walls 7 to 19 (design §11 guards these; the 40 to 50 walls are measured there, not asserted). A made-up
// squad stood at a wall (the old `stuckAt`) could not win the near horde (5 of 60 replays), so the test compared a
// loss with a win, not near with far.
import { describe, expect, it } from 'vitest';
import { cacheFor } from './cache.ts';
import { FARM_FIGHTS, farmCamps, type Camp } from './campaign-shared.ts';

const keep = cacheFor(import.meta.url);

const SEEDS = 5;

describe('farming (ID-102, ID-363)', () => {
  it('farming more than 3 hordes below the highest beaten is never faster than near the wall', () => {
    // The camps' numbers only are kept, per campaign (the snapshots are taken inside the kept function).
    const camps: Camp[] = [];
    for (let i = 1; i <= SEEDS; i++) camps.push(...keep(`camps ${i}`, () => farmCamps(i * 1000)));
    const sum = (key: Exclude<keyof Camp, 'wall'>): number => camps.reduce((t, c) => t + c[key], 0);
    const winRate = sum('nearWins') / (camps.length * FARM_FIGHTS);
    const xp = sum('nearXp') / sum('farXp');
    const power = sum('nearPower') / sum('farPower');
    console.log(
      `farming: ${camps.length} camps, near wins ${winRate.toFixed(2)}, XP a minute near/far ${xp.toFixed(2)}, ` +
        `Squad Power a minute near/far ${power.toFixed(2)}, XP ahead near on ${camps.filter((c) => c.nearXp > c.farXp).length}`,
    );
    // Precondition: the camp can win the near horde, so near is paid wins, not losses.
    expect(winRate, 'near-wall win rate').toBeGreaterThanOrEqual(0.6);
    // ID-365 (#735), restated in design §11: 15 camps measured, not 38: the 150 s clocks pay 1.6x, so campaigns stall at fewer walls.
    expect(camps.length, 'camps').toBeGreaterThanOrEqual(12);
    // Measured 2.41 (37 of 38 camps ahead).
    expect(xp, `XP a minute near/far ${xp}`).toBeGreaterThanOrEqual(1.5);
    // Measured 2.68 (35 of 38 camps ahead). Gun drops decide single camps, so only the total is asserted, and its bound is
    // 0.9, not 1: the title's "never faster" is the XP rule; Squad Power must only not fall far behind.
    expect(power, `Squad Power a minute near/far ${power}`).toBeGreaterThanOrEqual(0.9);
  }, 900_000);
});
