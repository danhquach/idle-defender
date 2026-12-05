// @vitest-environment jsdom
// ID-350: an add-on's offer card names the held card and says it is an add-on (no swap warning), and
// the held card's chip shows its add-on as a small second icon with a line in its tip.
import { describe, expect, it } from 'vitest';
import { AMMO_CARDS, grantCard, rollOffer, THROWABLE_CARDS } from '../core/cards.ts';
import { newHorde } from '../core/horde.ts';
import type { Card, HordeState, UpgradeId } from '../core/hordetypes.ts';
import { createRng } from '../core/rng.ts';
import { setup } from '../core/testing.ts';
import { cardText, heldCards } from './hudcards.ts';
import { createHud } from './hud.ts';
import { ART_URLS, CARD_ICON } from './sprites.ts';
import { ADDON_NAME, ADDON_TEXT, addOnTitle } from './text/index.ts';

const noop = (): void => {};

function mount() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const hud = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
  return { root, hud };
}

/** A fresh horde holding `id` (as the starting pick would). */
function holding(id: UpgradeId, addOn?: UpgradeId): HordeState {
  const s = newHorde(1, { ...setup(), harder: true });
  grantCard(s, id);
  if (addOn) s.addOn = { [AMMO_CARDS.includes(addOn) ? 'ammo' : 'throw']: addOn };
  return s;
}
const addOnCard = (id: UpgradeId): Card => ({ kind: 'upgrade', id, addOn: true });

describe('the add-on offer card (ID-350)', () => {
  it('names the add-on and the held card, says Add-on in its tag and has no swap warning', () => {
    const s = holding('incendiary-rounds');
    const t = cardText(addOnCard('shock-rounds'), s);
    expect(t.title).toBe('Shock add-on');
    expect(t.kind).toBe('For your Incendiary');
    expect(t.pitch?.tag).toBe('Add-on');
    expect(t.pitch?.replace).toBeUndefined();
    expect(t.body).toBe(ADDON_TEXT['shock-rounds']);
    expect(t.spoken).toContain('Add-on: Shock for your Incendiary');
    // The same card in a plain offer (an empty slot) is the full card, with its own title.
    const plain = cardText(
      { kind: 'upgrade', id: 'shock-rounds' },
      newHorde(1, { ...setup(), harder: true }),
    );
    expect(plain.title).toBe('Shock Rounds');
    expect(plain.pitch?.tag).toBe('New');
  });

  it('every add-on says something of its own, in 48 characters at most, and fits its title', () => {
    for (const slot of [AMMO_CARDS, THROWABLE_CARDS]) {
      for (const held of slot) {
        const s = holding(held);
        for (const id of slot.filter((c) => c !== held)) {
          expect(ADDON_NAME[id], id).toBeDefined();
          const t = cardText(addOnCard(id), s);
          expect(t.body.length, t.title).toBeLessThanOrEqual(48);
          expect(t.spoken, t.title).toContain(addOnTitle(id, held));
          // One line for the name, as every offer card's (hud-offer.test.ts NAME_MAX).
          expect(t.title.length, t.title).toBeLessThanOrEqual(18);
          expect(t.kind!.length, t.title).toBeLessThanOrEqual(21);
          expect(t.body, id).not.toBe('');
        }
      }
    }
  });

  it('the offer button carries the add-on class, its title, its tag and the card’s icon', () => {
    const { hud, root } = mount();
    const s = holding('flashbang');
    hud.update({ ...s, offer: [addOnCard('molotov'), { kind: 'upgrade', id: 'sharpshooter' }] });
    const [add, plain] = [...root.querySelectorAll<HTMLButtonElement>('.hud-card')];
    expect(add!.classList.contains('hud-card-addon')).toBe(true);
    expect(add!.querySelector('.hud-card-title')!.textContent).toBe('Molotov add-on');
    expect(add!.querySelector('.hud-card-kind')!.textContent).toBe('For your Flashbang');
    expect(add!.querySelector('.hud-card-tag')!.textContent).toBe('Add-on');
    expect(add!.querySelector('.hud-card-warning')).toBeNull();
    expect(add!.querySelector('.hud-card-icon')!.getAttribute('src')).toBe(
      ART_URLS[CARD_ICON.molotov] ?? '',
    );
    expect(plain!.classList.contains('hud-card-addon')).toBe(false);
  });

  it('a real offer from a held slot only ever shows the slot’s other cards as add-ons', () => {
    const s = holding('toxin-rounds');
    for (let seed = 0; seed < 50; seed++) {
      for (const c of rollOffer(createRng(seed), s)) {
        if (c.kind !== 'upgrade' || !AMMO_CARDS.includes(c.id) || c.id === 'toxin-rounds') continue;
        const t = cardText(c, s);
        expect(t.title.endsWith(' add-on'), t.title).toBe(true);
        expect(t.pitch?.tag).toBe('Add-on');
        expect(t.pitch?.replace).toBeUndefined();
      }
    }
  });
});

describe('the held card’s chip shows its add-on (ID-350)', () => {
  it('heldCards carries the add-on and its line for the chip’s tip and the screen reader', () => {
    const [chip] = heldCards(holding('incendiary-rounds', 'shock-rounds'));
    expect(chip!.id).toBe('incendiary-rounds');
    expect(chip!.addOn?.id).toBe('shock-rounds');
    expect(chip!.addOn?.line).toBe('Add-on: Shock. ' + ADDON_TEXT['shock-rounds']);
    expect(chip!.spoken).toContain('Add-on: Shock');
    // No add-on, no field; an unrelated card never gets one.
    expect(heldCards(holding('incendiary-rounds'))[0]!.addOn).toBeUndefined();
    const sharp = {
      ...holding('incendiary-rounds', 'shock-rounds'),
      taken: ['sharpshooter' as const],
    };
    expect(heldCards(sharp)[0]!.addOn).toBeUndefined();
  });

  it('draws a small second icon on the chip and a line in its tip, redrawn when the add-on is taken', () => {
    const { hud, root } = mount();
    const s = holding('frag-grenades');
    hud.update(s);
    const chip = () =>
      root.querySelector<HTMLButtonElement>('.hud-held-card[data-card="frag-grenades"]')!;
    expect(chip().querySelector('.hud-held-addon')).toBeNull();
    hud.update({ ...s, addOn: { throw: 'flashbang' } });
    const icon = chip().querySelector<HTMLImageElement>('.hud-held-addon')!;
    expect(icon.getAttribute('src')).toBe(ART_URLS[CARD_ICON.flashbang] ?? '');
    expect(icon.dataset.addon).toBe('flashbang');
    expect(chip().getAttribute('aria-label')).toContain('Add-on: Flashbang');
    chip().click();
    expect(root.querySelector('.hud-held-tip-addon')!.textContent).toBe(
      'Add-on: Flashbang. ' + ADDON_TEXT.flashbang,
    );
  });
});
