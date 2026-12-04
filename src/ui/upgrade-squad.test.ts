// @vitest-environment jsdom
// ID-317: Upgrade squad's words (the confirm, the done line), the view's offer and the button in the
// squad heading: not drawn until Bulk Upgrade is researched, greyed with its reason, one answer.
import { describe, expect, it, vi } from 'vitest';
import type { OwnedWeapon } from '../core/armoury.ts';
import { planUpgradeSquad, type UpgradePlan } from '../core/bulkupgrade.ts';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { upgradeSquadQuestion, upgradeSquadText } from './hudoffers.ts';
import { createInventory } from './inventory.ts';
import { inventoryView, UPGRADE_WAIT } from './invview.ts';
import { flush } from './testing.ts';

const gun = (uid: string, level: number, step = 0): OwnedWeapon => ({
  uid,
  base: 'smg',
  rarity: 'common',
  affixes: [],
  level,
  ...(step ? { step } : {}),
});

function camp(
  guns: OwnedWeapon[],
  scrap: number,
  tech: GameState['tech'] = ['bulk-upgrade'],
): GameState {
  const g = newGame('horde');
  const roster = guns.map((w, i) => {
    const who = recruit(i + 1);
    return { ...who, loadout: { ...who.loadout, primary: w } };
  });
  return {
    ...g,
    tech,
    hordeNumber: 30,
    roster,
    camp: { ...g.camp, recruits: roster.length },
    stock: { ...g.stock, scrap },
  };
}

/** The parts of a plan the words read. */
const words = (n: number, total: number, eligible: number, top = 0) => ({
  steps: Array.from({ length: n }, () => ({}) as UpgradePlan['steps'][number]),
  total,
  eligible,
  top,
});

describe('the confirm and the done line', () => {
  it('says how many, the price and what the player has', () => {
    expect(upgradeSquadQuestion(words(6, 1240, 6), 3400)).toBe(
      'Upgrade 6 squad guns by +1 for 1,240 Scrap? You have 3,400.',
    );
    expect(upgradeSquadQuestion(words(1, 30, 1), 45)).toBe(
      'Upgrade 1 squad gun by +1 for 30 Scrap? You have 45.',
    );
  });

  it('short of Scrap says how many of how many, the cheapest first and how many do not fit', () => {
    expect(upgradeSquadQuestion(words(4, 820, 6), 900)).toBe(
      'Upgrade 4 of 6 squad guns by +1 for 820 Scrap? You have 900. The cheapest go first; 2 don’t fit.',
    );
    expect(upgradeSquadQuestion(words(2, 100, 3), 150)).toBe(
      'Upgrade 2 of 3 squad guns by +1 for 100 Scrap? You have 150. The cheapest go first; 1 doesn’t fit.',
    );
  });

  it('adds the guns already at +5, last', () => {
    expect(upgradeSquadQuestion(words(5, 900, 5, 1), 1000)).toBe(
      'Upgrade 5 squad guns by +1 for 900 Scrap? You have 1,000. 1 is already at +5.',
    );
    expect(upgradeSquadQuestion(words(2, 100, 3, 2), 150)).toBe(
      'Upgrade 2 of 3 squad guns by +1 for 100 Scrap? You have 150. The cheapest go first; 1 doesn’t fit. 2 are already at +5.',
    );
  });

  it("is the real plan's words, and the done line says what was spent and what is left", () => {
    const g = camp([gun('a', 3), gun('b', 7, 2)], 1000);
    const p = planUpgradeSquad(g);
    if (!p.ok) throw new Error(p.code);
    expect(upgradeSquadQuestion(p, g.stock.scrap)).toBe(
      'Upgrade 2 squad guns by +1 for 240 Scrap? You have 1,000.',
    );
    expect(upgradeSquadText(p, p.game.stock.scrap)).toBe(
      'Upgraded 2 squad guns · 240 Scrap spent, 760 left.',
    );
    expect(upgradeSquadText({ steps: words(1, 1240, 1).steps, total: 1240 }, 2160)).toBe(
      'Upgraded 1 squad gun · 1,240 Scrap spent, 2,160 left.',
    );
  });
});

describe('the view', () => {
  it('has no Upgrade squad until Bulk Upgrade is researched', () => {
    expect(
      inventoryView(camp([gun('a', 3)], 500, []), null, true, undefined, true).upgradeSquad,
    ).toBeNull();
    expect(
      inventoryView(camp([gun('a', 3)], 500), null, true, undefined, true).upgradeSquad,
    ).toEqual({
      disabled: false,
      title: '',
      note: '',
    });
  });

  it("is greyed with the wait note in a fight, and with the planner's words when nothing can go up", () => {
    expect(
      inventoryView(camp([gun('a', 3)], 500), null, true, undefined, false).upgradeSquad,
    ).toEqual({
      disabled: true,
      title: UPGRADE_WAIT,
      note: '',
    });
    expect(
      inventoryView(camp([gun('a', 3, 5)], 500), null, true, undefined, true).upgradeSquad,
    ).toEqual({
      disabled: true,
      title: 'Every squad gun is at +5',
      note: 'Every squad gun is at +5',
    });
    expect(
      inventoryView(camp([gun('a', 12)], 119), null, true, undefined, true).upgradeSquad,
    ).toEqual({
      disabled: true,
      title: 'Scrap short: the cheapest step is 120',
      note: 'Scrap short: the cheapest step is 120',
    });
  });
});

function mount(game: GameState, canCombine = true, answer: 'yes' | 'no' = 'yes') {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  let g = game;
  const onUpgradeSquad = vi.fn(() => {
    if (answer === 'no') return null;
    const p = planUpgradeSquad(g);
    if (!p.ok) return p;
    g = p.game;
    inv.refresh();
    return { ok: true as const, text: upgradeSquadText(p, g.stock.scrap) };
  });
  const inv = createInventory(root, {
    state: () => ({ game: g, resumes: false, canCombine }),
    onUpgradeSquad,
  });
  inv.open();
  const scrim = document.querySelector<HTMLElement>('.camp-scrim')!;
  const up = () => scrim.querySelector<HTMLButtonElement>('.inv-upgrade-squad');
  return { up, onUpgradeSquad, scrim, game: () => g };
}

describe('the button', () => {
  it('is not drawn without Bulk Upgrade', () => {
    expect(mount(camp([gun('a', 3)], 500, [])).up()).toBeNull();
  });

  it('sits in the squad heading, named by its words, plain text', () => {
    const m = mount(camp([gun('a', 3)], 500));
    const head = m.scrim.querySelector('.inv-squad-head')!;
    expect(head.firstElementChild!.tagName).toBe('H3');
    expect(head.contains(m.up())).toBe(true);
    expect(m.up()!.textContent).toBe('Upgrade squad');
    expect(m.up()!.getAttribute('aria-label')).toBe('Upgrade squad');
    expect(m.up()!.children).toHaveLength(0);
  });

  it('a press asks once and shows what it said; the Scrap and the gun follow', async () => {
    const m = mount(camp([gun('a', 3), gun('b', 5)], 500));
    m.up()!.click();
    await flush();
    expect(m.onUpgradeSquad).toHaveBeenCalledOnce();
    expect(m.scrim.querySelector('.inv-status')!.textContent).toBe(
      'Upgraded 2 squad guns · 80 Scrap spent, 420 left.',
    );
    expect(m.game().roster.map((d) => (d.loadout.primary as OwnedWeapon).step)).toEqual([1, 1]);
  });

  it('a no says nothing and changes nothing', async () => {
    const m = mount(camp([gun('a', 3)], 500), true, 'no');
    m.up()!.click();
    await flush();
    expect(m.scrim.querySelector('.inv-status')!.textContent).toBe('');
    expect(m.game().stock.scrap).toBe(500);
  });

  it('focus stays on a control after an upgrade that greys the button (never the body)', async () => {
    const m = mount(camp([gun('a', 3, 4)], 500));
    m.up()!.click();
    await flush();
    expect(m.up()!.disabled).toBe(true);
    expect(m.up()!.title).toBe('Every squad gun is at +5');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('in a fight it is greyed with the wait note in its name and a press does nothing', async () => {
    const m = mount(camp([gun('a', 3)], 500), false);
    expect(m.up()!.disabled).toBe(true);
    expect(m.up()!.title).toBe(UPGRADE_WAIT);
    expect(m.up()!.getAttribute('aria-label')).toBe(`Upgrade squad: ${UPGRADE_WAIT}`);
    m.up()!.click();
    await flush();
    expect(m.onUpgradeSquad).not.toHaveBeenCalled();
  });

  it('the reason is also a line in sight (touch has no tooltip), but not in a fight or when it can go', () => {
    const m = mount(camp([gun('a', 12)], 100));
    expect(m.scrim.querySelector('.inv-bulk-why')!.textContent).toBe(
      'Scrap short: the cheapest step is 120',
    );
    expect(mount(camp([gun('a', 12)], 100), false).scrim.querySelector('.inv-bulk-why')).toBeNull();
    expect(mount(camp([gun('a', 3)], 500)).scrim.querySelector('.inv-bulk-why')).toBeNull();
  });

  it('with Scrap short of the cheapest step it is greyed with the words', () => {
    const m = mount(camp([gun('a', 12)], 100));
    expect(m.up()!.disabled).toBe(true);
    expect(m.up()!.title).toBe('Scrap short: the cheapest step is 120');
  });
});
