// What is left of patrols (design §10): the location tables, a member's strength, the loot
// focus and a trip's length. Sending and settling went with the full game (ID-376).
import { describe, expect, it } from 'vitest';
import { LOCATION_IDS, LOCATIONS, MATERIALS, WEAPONS } from './data.ts';
import { newGame } from './game.ts';
import { focusOptions, memberStrength, tripOf } from './patrol.ts';

const ALL = ['gas-station', 'pharmacy', 'hardware'] as const;

describe('locations (design §10)', () => {
  it('has loot tables of real things with positive weights', () => {
    for (const id of LOCATION_IDS) {
      for (const e of LOCATIONS[id].loot) {
        expect(e.weight, id).toBeGreaterThan(0);
        if (e.kind === 'material') {
          expect(MATERIALS).toContain(e.id);
          expect(e.min).toBeGreaterThan(0);
          expect(e.max).toBeGreaterThanOrEqual(e.min);
        }
        if (e.kind === 'weapon') for (const b of e.bases) expect(Object.keys(WEAPONS)).toContain(b);
      }
    }
  });
  it('works out strength from level and weapon rarity', () => {
    const bob = newGame().roster[0]!;
    expect(memberStrength(bob)).toBeCloseTo(1.8); // level 1, a Rusty pistol
    const relic = {
      ...bob,
      loadout: {
        primary: { uid: 'h1', base: 'rifle' as const, rarity: 'relic' as const, affixes: [] },
        secondary: null,
        item: null,
      },
    };
    expect(memberStrength(relic)).toBeCloseTo(2.5);
  });
  it('lists what the ticked buildings can drop, "Anything" first and the crater\'s "anything" never', () => {
    expect(focusOptions(['gas-station'])).toEqual([
      'anything',
      'scrap',
      'food',
      'gas',
      'batteries',
    ]);
    expect(focusOptions(ALL)).toEqual([
      'anything',
      'scrap',
      'wood',
      'metal',
      'food',
      'medicine',
      'chemicals',
      'gas',
      'batteries',
      'weapons',
    ]);
    expect(focusOptions(['crater'])).toEqual(['anything', 'genes', 'weapons']);
    expect(focusOptions(['pharmacy'])).not.toContain('gas');
  });
  it('works a trip out as the longest travel, the searches added up and the highest tier (D2)', () => {
    expect(tripOf('riverside')).toEqual({ travel: 20, search: 45, tier: 2, minutes: 85 });
    expect(tripOf('strip-mall')).toEqual({ travel: 15, search: 21, tier: 2, minutes: 51 });
    expect(tripOf('riverside', ['gas-station'])).toEqual({
      travel: 5,
      search: 5,
      tier: 1,
      minutes: 15,
    });
    expect(tripOf('riverside', ['gas-station', 'pharmacy'])).toEqual({
      travel: 20,
      search: 25,
      tier: 2,
      minutes: 65,
    });
    // A single location is a place whose only building is itself.
    for (const id of LOCATION_IDS) expect(tripOf(id)).toEqual(tripOf(id, [id]));
    expect(() => tripOf('riverside', [])).toThrow();
  });
});
