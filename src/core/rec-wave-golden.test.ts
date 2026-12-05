// ID-341 wave guard: with the timed flag off, Recommended Power and the horde's HP (total and by
// kind) are the wave path's, to the last bit, for every mode, effective horde, theme and squad
// size. Digests recorded on origin/main's code before any timed form touched these functions and
// never re-recorded here: a change to them is a change to the wave path. Node 22's value, if it
// differs from Node 25's (Math functions round their last bit differently), is taken from CI.
import { beforeAll, describe, expect, it } from 'vitest';
import { THEME_IDS } from './data.ts';
import { hordeKindHp } from './hordeonly.ts';
import { MODE_IDS, MODES } from './modes.ts';
import { hordeHp, recommendedPower } from './squadpower.ts';
import { setTimedHordes, timedHordes } from './timedhorde.ts';

/** FNV-1a over the JSON text: enough to tell any change in the numbers. */
function digest(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16)}:${text.length}`;
}

/** Effective hordes 1 to this, in every mode that reaches them (a mode's horde is past its offset). */
const LAST = 150;
const SIZES = [1, 2, 3, 4, 5, 6, 7, 8];
const THEMES = [null, ...THEME_IDS];

const RECORDED: Record<string, string> = {
  normal: 'ca2e866:628840',
  nightmare: '8d2e9d79:433199',
  hell: '981e063d:219906',
};

/** Node 22 on CI (x64), where it differs from the entries above. */
const NODE_22: Record<string, string> = {};

const nodeMajor = Number(process.versions.node.split('.')[0]);
const EXPECTED = nodeMajor === 22 ? { ...RECORDED, ...NODE_22 } : RECORDED;

describe('the wave path of Recommended Power and horde HP is unchanged (ID-341)', () => {
  // ID-343: the clock ships on, so the flag is forced off for the wave path's digests.
  beforeAll(() => setTimedHordes(false));

  it('runs with the timed flag off', () => {
    expect(timedHordes()).toBe(false);
  });

  it('matches the digests recorded before the timed forms', () => {
    const out: Record<string, string> = {};
    for (const mode of MODE_IDS) {
      const rows: unknown[] = [];
      for (let n = MODES[mode].offset + 1; n <= LAST; n++) {
        for (const size of SIZES) {
          rows.push([
            n,
            size,
            recommendedPower(n, mode, size),
            hordeHp(n, mode, size),
            THEMES.map((theme) => hordeKindHp(n, mode, size, theme)),
          ]);
        }
      }
      out[mode] = digest(rows);
    }
    expect(out).toEqual(EXPECTED);
  });
});
