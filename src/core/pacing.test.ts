// ID-171, ID-342: the full game's wave pacing.
import { describe, expect, it } from 'vitest';
import { FULL_PACE } from './pacing.ts';

describe('the full game’s pacing (ID-171, ID-342)', () => {
  it('spawns one every 0.8 s and rests 3 s before each wave after the first', () => {
    expect(FULL_PACE).toEqual({ interval: 0.8, break: 3 });
  });
});
