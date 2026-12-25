// A patrol by car (ID-030): the trip the save reader times a patrol with.
import { describe, expect, it } from 'vitest';
import { PLACE_IDS } from './data.ts';
import { newGame } from './game.ts';
import { tripOf } from './patrol.ts';

describe('a patrol by car (ID-030)', () => {
  it('halves travel each way, rounded up to whole minutes; the search is unchanged', () => {
    // The gas station: 5 each way, 5 searching.
    expect(tripOf('gas-station', undefined, true)).toEqual({
      travel: 3,
      search: 5,
      tier: 1,
      minutes: 11,
    });
    // The supermarket: 7 → 4 each way.
    expect(tripOf('supermarket', undefined, true).minutes).toBe(4 + 6 + 4);
    // Riverside: the longest travel, 20 → 10 each way, 45 searching.
    expect(tripOf('riverside', undefined, true)).toMatchObject({ travel: 10, search: 45 });
    for (const place of PLACE_IDS) {
      const foot = tripOf(place);
      const car = tripOf(place, undefined, true);
      expect(car.travel).toBe(Math.ceil(foot.travel / 2));
      expect(car.search).toBe(foot.search);
      expect(car.tier).toBe(foot.tier);
    }
  });
  it('a new game starts with no car', () => {
    expect(newGame().camp.cars).toBe(0);
  });
});
