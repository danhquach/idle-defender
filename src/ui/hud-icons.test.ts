// @vitest-environment jsdom
// Design §15, ID-041: every horde cash shop item and skill button shows its icon beside
// its label; the icon is decoration, so a screen reader reads only the label.
import { describe, expect, it } from 'vitest';
import { SHOP, SHOP_ITEMS, SKILL_IDS, SKILLS } from '../core/data.ts';
import { newHorde } from '../core/horde.ts';
import { setup } from '../core/testing.ts';
import { createHud } from './hud.ts';
import { LOCKED_NOTE, shopButtons, skillButtons } from './hudstatus.ts';
import { ART_URLS, SHOP_ICON, SKILL_ICON } from './sprites.ts';
import { ACTIVE_SKILL_NAME, SHOP_NAME } from './text/index.ts';

describe('shop and skill icons (ID-041)', () => {
  it('puts each button’s bundled icon, with empty alt text, beside its label', () => {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const noop = () => {};
    const hud = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, false);
    const s = newHorde(1, setup());
    hud.update(s);
    const buttons = [
      ...root.querySelectorAll<HTMLButtonElement>('.hud-shop-item:not(.hud-repairs)'),
    ];
    const icons = [...SHOP_ITEMS.map((i) => SHOP_ICON[i]), ...SKILL_IDS.map((k) => SKILL_ICON[k])];
    const labels = [...shopButtons(s), ...skillButtons(s, null)].map(
      (b) => `${b.label} · ${b.cost}`,
    );
    expect(buttons).toHaveLength(icons.length);
    buttons.forEach((button, i) => {
      const img = button.querySelector('img')!;
      expect(img.getAttribute('src')).toBe(ART_URLS[icons[i]!]);
      expect(img.getAttribute('src')).toBeTruthy();
      expect(img.alt).toBe('');
      const shown = button.querySelector('.hud-shop-label')!.textContent;
      expect(`${shown}${button.querySelector('.btn-cost')!.textContent}`).toBe(labels[i]);
    });
  });

  it('starts every button in its tallest look, so the bar measures as it will show (ID-064)', () => {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const noop = () => {};
    createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, false);
    const buttons = [
      ...root.querySelectorAll<HTMLButtonElement>('.hud-shop-item:not(.hud-repairs)'),
    ];
    const rest = [
      ...SHOP_ITEMS.map((i) => ({ name: SHOP_NAME[i], cost: SHOP[i].cost })),
      ...SKILL_IDS.map((k) => ({ name: ACTIVE_SKILL_NAME[k], cost: SKILLS[k].cost })),
    ];
    buttons.forEach((button, i) => {
      expect(button.querySelector('.hud-shop-label')!.textContent).toBe(`${rest[i]!.name} · `);
      expect(button.querySelector('.btn-cost')!.textContent).toBe(String(rest[i]!.cost));
      expect(button.querySelector('.btn-reason')!.textContent).toBe(LOCKED_NOTE);
    });
  });

  it('starts the horde-only skills in their tallest look: name and a key, no cost or lock (ID-100)', () => {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const noop = () => {};
    createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
    const skills = [...root.querySelectorAll<HTMLButtonElement>('.hud-skill')];
    expect(skills).toHaveLength(SKILL_IDS.length);
    skills.forEach((button, i) => {
      expect(button.querySelector('.hud-shop-label')!.textContent).toBe(
        ACTIVE_SKILL_NAME[SKILL_IDS[i]!],
      );
      expect(button.querySelector('.btn-cost')!.textContent).toBe('');
      expect(button.querySelector('.hud-skill-key')!.textContent).toBe('Q');
      expect(button.querySelector('.btn-reason')?.textContent ?? '').toBe('');
    });
    // The cash shop never shows in this build.
    const shop = [...root.querySelectorAll<HTMLButtonElement>('.hud-shop-item:not(.hud-skill)')];
    expect(shop.every((b) => b.hidden)).toBe(true);
  });
});
