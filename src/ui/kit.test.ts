// @vitest-environment jsdom
// The UI kit's button variants (design §15, ID-056).
import { describe, expect, it } from 'vitest';
import { newHorde } from '../core/horde.ts';
import { setup } from '../core/testing.ts';
import { createHud } from './hud.ts';
import { BUTTON_VARIANTS, setVariant } from './kit.ts';

const button = (): HTMLButtonElement => {
  const b = document.createElement('button');
  const label = document.createElement('span');
  label.textContent = 'Build tower';
  b.append(label);
  return b;
};
const variantsOf = (b: HTMLElement) =>
  BUTTON_VARIANTS.filter((v) => b.classList.contains(`btn-${v}`));

describe('button variants (ID-056)', () => {
  it('wears one variant at a time', () => {
    const b = button();
    for (const v of ['primary', 'secondary', 'primary'] as const) {
      setVariant(b, v);
      expect(variantsOf(b)).toEqual([v]);
      expect(b.textContent).toBe('Build tower');
    }
  });

  it('keeps the skill row’s shape all fight: cooling adds nothing to a button (ID-056)', () => {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const noop = () => {};
    const hud = createHud(root, noop, noop, noop, noop, noop);
    const s = newHorde(1, setup());
    hud.update(s);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.hud-skill')];
    const [airstrike] = buttons;
    expect(airstrike!.title).toBe('Research Airstrike first');
    // Using a skill (cooling down) adds no element to any button.
    const shape = () => buttons.map((b) => b.querySelectorAll('*').length);
    const researched = { ...s, skills: ['airstrike' as const] };
    hud.update(researched);
    const before = shape();
    hud.update({ ...researched, cooldowns: { airstrike: s.time + 10 } });
    expect(airstrike!.disabled).toBe(true);
    expect(variantsOf(airstrike!)).toEqual(['secondary']);
    expect(shape()).toEqual(before);
  });
});
