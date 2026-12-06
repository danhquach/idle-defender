// ID-342 clock guard (the clock's replacement for the wave path's rec-wave-golden): Recommended Power and the
// horde's HP (total and by kind) on the clock, to the last bit, for every mode, effective horde, theme and squad
// size. The digests were recorded on origin/main 16572f2 (v0.5.288), before ID-342 removed the wave path
// from these functions, and are never to be re-recorded by a cleanup: a change to them is a change to the
// shipping numbers. ID-360 re-recorded them on purpose (Node 25): Hordes 1-8 refitted and `rec.timed.boss` 1.7
// move Recommended Power (the horde HP and the fights are unchanged). ID-364 re-recorded them again on purpose (Node 25):
// `TIMED.bossHp` 0.4 moves the horde HP, `rec.timed.boss` 1.5 and `TIMED.modeHp` Recommended Power. Node 22's value, if it differs from Node 25's (Math functions round their last bit
// differently), is taken from CI. ID-366 (#736) re-recorded them on purpose (Node 25): the 150 s / 210 s clocks, `TIMED.clockHp`
// (horde HP) and the refitted `POWER.rec.timed` move every digest. ID-365 (#735) re-recorded them on purpose (Node 25): `POWER.rec.timed` (late, boss, early Hordes 9, 10, 15),
// `TIMED.recPlain`, `TIMED.recBoss` and `TIMED.modeHp.hell` move Recommended Power and Hell's HP; the Node 22 values are taken from CI.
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

// ID-360 (#726): `TIMED.recPlain` lifts a higher mode's plain hordes' Recommended Power (x1.15), so the Nightmare and Hell
// digests moved (Nightmare bc1d7b83:470683, Hell d69d7bc5:237475 before); Normal's did not.
const RECORDED: Record<string, string> = {
  normal: '68bff073:685204',
  nightmare: 'e6294009:470134',
  hell: 'dc058c0e:237013',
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
