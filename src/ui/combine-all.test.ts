// @vitest-environment jsdom
// ID-316: Combine all's words (the confirm, the done line), the view's offer and the button in the
// stash heading: not drawn until Auto Combine is researched, greyed with its reason, one answer.
import { describe, expect, it, vi } from 'vitest';
import { rollWeapon, type OwnedWeapon } from '../core/armoury.ts';
import { recruit } from '../core/camp.ts';
import { planCombineAll } from '../core/combineall.ts';
import type { Rarity, WeaponId } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { combineAllQuestion, combineAllText } from './hudoffers.ts';
import { createInventory } from './inventory.ts';
import { COMBINE_WAIT, inventoryView } from './invview.ts';
import { flush } from './testing.ts';

const gun = (uid: string, base: WeaponId, rarity: Rarity, level?: number): OwnedWeapon =>
  rollWeapon(createRng(3), uid, base, rarity, level);

function camp(stash: OwnedWeapon[], tech: GameState['tech'] = ['auto-combine']): GameState {
  const g = newGame('horde');
  return {
    ...g,
    tech,
    hordeNumber: 30,
    roster: [recruit(1)],
    camp: { ...g.camp, recruits: 1 },
    armoury: stash,
  };
}

const sameKind = (n: number, rarity: Rarity = 'common'): OwnedWeapon[] =>
  Array.from({ length: n }, (_, i) => gun(`h${i + 2}`, 'smg', rarity));

describe('the confirm and the done line', () => {
  it('names what is left, strongest grade first, the same guns together (×n), the stash guns gone for good', () => {
    const made = [
      gun('a', 'shotgun', 'military', 9),
      gun('b', 'rifle', 'military', 12),
      gun('c', 'smg', 'prototype', 12),
      gun('d', 'rifle', 'military', 12),
    ];
    const used = Array.from({ length: 14 }, (_, i) => gun(`u${i}`, 'smg', 'common'));
    expect(combineAllQuestion({ combines: 5, used, made })).toBe(
      'Combine 14 guns into 4 (5 combines)? Makes: Lv 12 Prototype SMG · Lv 12 Military Carbine ×2 · Lv 9 Military Pump Shotgun. The 14 guns are gone for good.',
    );
    expect(combineAllText({ used, made })).toBe('Combined 14 guns into 4.');
  });

  it("says 1 combine for one, and is the real plan's words: 9 Common SMGs into 1 Prototype", () => {
    const one = planCombineAll(camp(sameKind(3)));
    if (!one.ok) throw new Error(one.code);
    expect(combineAllQuestion(one)).toBe(
      'Combine 3 guns into 1 (1 combine)? Makes: Lv 1 Military SMG. The 3 guns are gone for good.',
    );
    const nine = planCombineAll(camp(sameKind(9)));
    if (!nine.ok) throw new Error(nine.code);
    expect(combineAllQuestion(nine)).toBe(
      'Combine 9 guns into 1 (4 combines)? Makes: Lv 1 Prototype SMG. The 9 guns are gone for good.',
    );
  });

  it('the made guns are the planned stash own new guns (affixes included), and that stash has nothing more to combine', () => {
    const g = camp([...sameKind(9), gun('h20', 'rifle', 'rusty')]);
    const p = planCombineAll(g);
    if (!p.ok) throw new Error(p.code);
    // The plan's game is what a commit saves; planning it again from that gives nothing more.
    expect(planCombineAll(p.game)).toEqual({ ok: false, code: 'combine-all-none' });
    expect(p.game.armoury.filter((w) => !g.armoury.includes(w))).toEqual(p.made);
    expect(p.made.every((w) => w.affixes.length > 0)).toBe(true);
    expect(combineAllQuestion(p)).toContain(`Makes: ${'Lv 1 Prototype SMG'}`);
  });
});

describe('the view', () => {
  it('has no Combine all until Auto Combine is researched', () => {
    expect(inventoryView(camp(sameKind(9), []), null, true, undefined, true).combineAll).toBeNull();
    expect(inventoryView(camp(sameKind(9)), null, true, undefined, true).combineAll).toEqual({
      disabled: false,
      title: '',
      note: '',
    });
  });

  it("is greyed with Combine's wait note in a fight, and with the none words when no set can", () => {
    expect(inventoryView(camp(sameKind(9)), null, true, undefined, false).combineAll).toEqual({
      disabled: true,
      title: COMBINE_WAIT,
      note: '',
    });
    expect(inventoryView(camp(sameKind(2)), null, true, undefined, true).combineAll).toEqual({
      disabled: true,
      title: 'Nothing to combine (sets of 3 at +0)',
      note: 'Nothing to combine (sets of 3 at +0)',
    });
    // +1 guns do not make a set.
    const up = sameKind(3).map((w) => ({ ...w, step: 1 }));
    expect(inventoryView(camp(up), null, true, undefined, true).combineAll?.disabled).toBe(true);
  });
});

function mount(game: GameState, canCombine = true, answer: 'yes' | 'no' = 'yes') {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  let g = game;
  const onCombineAll = vi.fn(() => {
    if (answer === 'no') return null;
    const p = planCombineAll(g);
    if (!p.ok) return p;
    g = p.game;
    inv.refresh();
    return { ok: true as const, text: combineAllText(p) };
  });
  const inv = createInventory(root, {
    state: () => ({ game: g, resumes: false, canCombine }),
    onCombineAll,
  });
  inv.open();
  const scrim = document.querySelector<HTMLElement>('.camp-scrim')!;
  const all = () => scrim.querySelector<HTMLButtonElement>('.inv-combine-all');
  return { all, onCombineAll, scrim, game: () => g };
}

describe('the button', () => {
  it('is not drawn without Auto Combine, nor without an onCombineAll to ask', () => {
    expect(mount(camp(sameKind(9), [])).all()).toBeNull();
  });

  it('sits between the stash heading and the buy button, named by its words', () => {
    const m = mount(camp(sameKind(9)));
    const head = m.scrim.querySelector('.inv-stash-head')!;
    expect([...head.children].map((c) => c.tagName)).toEqual(['H3', 'BUTTON', 'BUTTON']);
    expect(head.children[1]).toBe(m.all());
    expect(m.all()!.textContent).toBe('Combine all');
    expect(m.all()!.getAttribute('aria-label')).toBe('Combine all');
  });

  it('a press asks once and shows what it said; the stash heading follows', async () => {
    const m = mount(camp(sameKind(9)));
    expect(m.scrim.querySelector('.inv-stash-heading')!.textContent).toBe('Stash 9/40');
    m.all()!.click();
    await flush();
    expect(m.onCombineAll).toHaveBeenCalledOnce();
    expect(m.scrim.querySelector('.inv-status')!.textContent).toBe('Combined 9 guns into 1.');
    expect(m.scrim.querySelector('.inv-stash-heading')!.textContent).toBe('Stash 1/40');
    expect(m.all()!.disabled).toBe(true);
  });

  it('focus stays on a control after a combine that greys the button (never the body)', async () => {
    const m = mount(camp(sameKind(9)));
    m.all()!.click();
    await flush();
    expect(m.all()!.disabled).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.matches('.inv-slot, .inv-combine-all')).toBe(true);
  });

  it('a no says nothing and changes nothing', async () => {
    const m = mount(camp(sameKind(9)), true, 'no');
    m.all()!.click();
    await flush();
    expect(m.scrim.querySelector('.inv-status')!.textContent).toBe('');
    expect(m.game().armoury).toHaveLength(9);
  });

  it('in a fight it is greyed with the wait note in its name and a press does nothing', async () => {
    const m = mount(camp(sameKind(9)), false);
    expect(m.all()!.disabled).toBe(true);
    expect(m.all()!.title).toBe(COMBINE_WAIT);
    expect(m.all()!.getAttribute('aria-label')).toBe(`Combine all: ${COMBINE_WAIT}`);
    m.all()!.click();
    await flush();
    expect(m.onCombineAll).not.toHaveBeenCalled();
  });

  it('with nothing to combine the reason is also a line in sight, not only a tooltip', () => {
    const m = mount(camp(sameKind(2)));
    expect(m.scrim.querySelector('.inv-bulk-why')!.textContent).toBe(
      'Nothing to combine (sets of 3 at +0)',
    );
    // Not in a fight (its wait note is the tooltip), and not when it can combine.
    expect(mount(camp(sameKind(2)), false).scrim.querySelector('.inv-bulk-why')).toBeNull();
    expect(mount(camp(sameKind(9))).scrim.querySelector('.inv-bulk-why')).toBeNull();
  });

  it('with nothing to combine it is greyed with the none words', () => {
    const m = mount(camp(sameKind(2)));
    expect(m.all()!.disabled).toBe(true);
    expect(m.all()!.title).toBe('Nothing to combine (sets of 3 at +0)');
  });
});
