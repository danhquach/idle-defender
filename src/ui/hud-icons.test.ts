// @vitest-environment jsdom
// Design §15, ID-041: every skill button shows its icon beside its label; the icon is
// decoration, so a screen reader reads only the label.
import { describe, expect, it } from 'vitest';
import { SKILL_IDS } from '../core/data.ts';
import { newHorde } from '../core/horde.ts';
import { setup } from '../core/testing.ts';
import { createHud } from './hud.ts';
import { skillButtons } from './hudstatus.ts';
import { ART_URLS, SKILL_ICON } from './sprites.ts';
import { ACTIVE_SKILL_NAME } from './text/index.ts';

const noop = (): void => {};

function mount() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  return { root, hud: createHud(root, noop, noop, noop, noop, noop) };
}

describe('skill icons (ID-041)', () => {
  it('puts each button’s bundled icon, with empty alt text, beside its label', () => {
    const { root, hud } = mount();
    const s = newHorde(1, setup());
    hud.update(s);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.hud-skill')];
    const labels = skillButtons(s, null).map((b) => b.label);
    expect(buttons).toHaveLength(SKILL_IDS.length);
    buttons.forEach((button, i) => {
      const img = button.querySelector('img')!;
      expect(img.getAttribute('src')).toBe(ART_URLS[SKILL_ICON[SKILL_IDS[i]!]]);
      expect(img.getAttribute('src')).toBeTruthy();
      expect(img.alt).toBe('');
      const shown = button.querySelector('.hud-skills-label')!.textContent;
      expect(shown).toBe(labels[i]);
      expect(button.querySelector('.btn-cost')).toBeNull();
    });
  });

  it('starts the skills in their tallest look: name and a key, no cost or lock (ID-100)', () => {
    const { root } = mount();
    const skills = [...root.querySelectorAll<HTMLButtonElement>('.hud-skill')];
    expect(skills).toHaveLength(SKILL_IDS.length);
    skills.forEach((button, i) => {
      expect(button.querySelector('.hud-skills-label')!.textContent).toBe(
        ACTIVE_SKILL_NAME[SKILL_IDS[i]!],
      );
      expect(button.querySelector('.btn-cost')).toBeNull();
      expect(button.querySelector('.hud-skill-key')!.textContent).toBe('Q');
    });
    // The row holds the skills and Field Repairs only.
    expect(
      root.querySelectorAll('.hud-skills-item:not(.hud-skill):not(.hud-repairs)'),
    ).toHaveLength(0);
  });
});
