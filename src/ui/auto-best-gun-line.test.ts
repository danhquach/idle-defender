// ID-319: the result screen's Auto Best Gun line, in the button's own words, under the squad.
import { describe, expect, it } from 'vitest';
import type { OwnedWeapon } from '../core/armoury.ts';
import { AUTO_BEST_GUN_LABEL, AUTO_BEST_GUN_NAME, autoGunsLine } from './hudsquad.ts';
import { TECH_EFFECT, TECH_NAME, TECH_SHORT } from './text/index.ts';

const military: OwnedWeapon = { uid: 'a', base: 'smg', rarity: 'military', affixes: [] };
const common: OwnedWeapon = { uid: 'b', base: 'shotgun', rarity: 'common', affixes: [] };

describe('Auto Best Gun line (ID-319)', () => {
  it('says what moved in the button’s words, after "Auto Best gun"', () => {
    expect(
      autoGunsLine([
        { name: 'Mara', to: military },
        { name: 'Sam', to: common },
      ]),
    ).toBe('Auto Best gun · Equipped: Mara → Military SMG · Sam → Common Pump Shotgun');
  });

  it('says nothing when nothing moved', () => {
    expect(autoGunsLine([])).toBeNull();
  });

  it('keeps the button’s cap: four names, then a count', () => {
    const m = (name: string, bench?: true) => ({ name, to: military, ...(bench ? { bench } : {}) });
    expect(autoGunsLine([m('a'), m('b'), m('c'), m('d'), m('e'), m('f', true)])).toBe(
      'Auto Best gun · Equipped: a → Military SMG · b → Military SMG · c → Military SMG · d → Military SMG · 2 more (1 on the bench)',
    );
  });

  it('has the switch’s label and the node’s words', () => {
    expect(AUTO_BEST_GUN_LABEL).toBe('Auto');
    expect(AUTO_BEST_GUN_NAME).toBe('Auto Best gun');
    expect(TECH_NAME['auto-best-gun']).toBe('Auto Best Gun');
    expect(TECH_SHORT['auto-best-gun']).toBe('Auto Best Gun');
    expect(TECH_EFFECT['auto-best-gun']).toContain('Never after a loss or patrol report');
  });
});
