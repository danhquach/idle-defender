// ID-342 clock guard (the clock's replacement for the wave path's rec-wave-golden): Recommended Power and the
// horde's HP (total and by kind) on the clock, to the last bit, for every mode, effective horde, theme and squad
// size. The digests were recorded on origin/main 16572f2 (v0.5.288), before this ticket removed the wave path
// from these functions, and are never to be re-recorded by a cleanup: a change to them is a change to the
// shipping numbers. Node 22's value, if it differs from Node 25's (Math functions round their last bit
// differently), is taken from CI.
import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './data.ts';
import { hordeKindHp } from './hordeonly.ts';
import { MODE_IDS, MODES } from './modes.ts';
import { hordeHp, recommendedPower } from './squadpower.ts';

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
  normal: '3fbe6e02:683979',
  nightmare: '145f91a3:469767',
  hell: '36057eec:237334',
};

/** Node 22 on CI (x64), where it differs from the entries above. */
const NODE_22: Record<string, string> = {};

const nodeMajor = Number(process.versions.node.split('.')[0]);
const EXPECTED = nodeMajor === 22 ? { ...RECORDED, ...NODE_22 } : RECORDED;

describe('the clock of Recommended Power and horde HP is unchanged (ID-342)', () => {
  it('matches the digests recorded before the wave path was removed', () => {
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
