// @vitest-environment jsdom
// ID-291: Gunship Run's button and its own Auto pill in the fight HUD. Two skills on the bar, each with
// its pill; a tap calls the helicopter (no aim); a hold toggles Auto and never calls it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../core/game.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import type { HordeState } from '../core/hordetypes.ts';
import {
  AUTO_KEY,
  fightKeyName,
  GUNSHIP_AUTO_KEY,
  HOLD_MS,
  SKILL_KEYS,
  SPEED_KEYS,
} from './hudbase.ts';
import { REPAIRS_KEY } from './hudstatus.ts';
import { createHud } from './hud.ts';

const NOW = 1_700_000_000_000;
const noop = (): void => {};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function mount() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const arms: string[] = [];
  const hud = createHud(
    root,
    noop,
    noop,
    noop,
    noop,
    noop,
    (s) => arms.push(s),
    noop,
    noop,
    noop,
    true,
  );
  let strikeAuto = 0;
  let gunAuto = 0;
  hud.onAutoStrike(() => strikeAuto++);
  hud.onAutoGunship(() => gunAuto++);
  const pills = [...root.querySelectorAll<HTMLButtonElement>('.hud-auto-pill')];
  const wraps = [...root.querySelectorAll<HTMLElement>('.hud-strike')];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.hud-skill')];
  const pointer = (target: HTMLElement, type: string): void => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0 }));
  };
  const click = (target: HTMLElement): void => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  };
  return {
    root,
    hud,
    pills,
    wraps,
    buttons,
    pointer,
    click,
    arms,
    autos: () => [strikeAuto, gunAuto],
  };
}

/** Both skills picked and researched, in the horde-only build. */
const both = (): HordeState =>
  startSquadHorde({ ...newGame(), tech: ['gunship'], skillPick: ['airstrike', 'gunship'] }, 1, NOW);

describe('Gunship Run in the fight HUD (ID-291)', () => {
  it("has a pill of its own beside the Airstrike's, each in its own wrapper, keyed E and C", () => {
    const { pills, wraps, buttons } = mount();
    expect(pills).toHaveLength(2);
    expect(wraps).toHaveLength(2);
    expect(buttons[0]!.parentElement).toBe(wraps[0]);
    expect(buttons[1]!.parentElement).toBe(wraps[1]);
    expect(pills.map((p) => p.getAttribute('aria-keyshortcuts'))).toEqual([
      AUTO_KEY,
      GUNSHIP_AUTO_KEY,
    ]);
    expect(GUNSHIP_AUTO_KEY).toBe('C');
  });

  it("shows both pills and both skills' keys, Q and W, with the hint naming each key", () => {
    const { hud, pills, wraps } = mount();
    hud.update(both());
    expect(wraps.every((w) => !w.hidden)).toBe(true);
    expect(pills.every((p) => !p.hidden)).toBe(true);
    const hints = pills.map((p) => p.querySelector('.hud-auto-desk')!.textContent);
    expect(hints).toEqual(['Hold Q', 'Hold W']);
  });

  it('with Gunship Run not researched there is no second button or pill', () => {
    const { hud, pills, wraps } = mount();
    hud.update(startSquadHorde({ ...newGame(), skillPick: ['airstrike'] }, 1, NOW));
    expect(wraps[1]!.hidden).toBe(true);
    expect(pills[1]!.hidden).toBe(true);
    expect(pills[0]!.hidden).toBe(false);
  });

  it('each pill shows on or off by itself', () => {
    const { hud, pills, wraps } = mount();
    hud.showAutoGunship(true);
    expect(pills[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(wraps[1]!.dataset.auto).toBe('on');
    expect(pills[1]!.title).toContain(`hold Gunship Run or press ${GUNSHIP_AUTO_KEY} to turn off`);
    expect(pills[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(wraps[0]!.dataset.auto).toBe('off');
  });

  it("a click on its pill goes to its own toggle, and never to the Airstrike's or a call", () => {
    const { pills, click, autos, arms } = mount();
    click(pills[1]!);
    expect(autos()).toEqual([0, 1]);
    expect(arms).toEqual([]);
  });

  it('a tap on its button calls it (the app does the rest); no Auto change', () => {
    const { hud, buttons, click, autos, arms } = mount();
    hud.update(both());
    click(buttons[1]!);
    expect(arms).toEqual(['gunship']);
    expect(autos()).toEqual([0, 0]);
  });

  it('a hold of its button toggles its Auto once, and the click after it is no call', () => {
    const { hud, buttons, wraps, pointer, click, autos, arms } = mount();
    hud.update(both());
    pointer(wraps[1]!, 'pointerdown');
    vi.advanceTimersByTime(HOLD_MS);
    expect(autos()).toEqual([0, 1]);
    pointer(wraps[1]!, 'pointerup');
    click(buttons[1]!);
    expect(arms).toEqual([]);
    expect(autos()).toEqual([0, 1]);
  });

  it("a hold on the Airstrike does not touch Gunship Run's Auto", () => {
    const { hud, wraps, pointer, autos } = mount();
    hud.update(both());
    pointer(wraps[0]!, 'pointerdown');
    vi.advanceTimersByTime(HOLD_MS);
    expect(autos()).toEqual([1, 0]);
  });

  it('the Auto note names the skill while two are on the bar, and not with one', () => {
    const { hud, root } = mount();
    hud.update(both());
    hud.autoNote(true, 'gunship');
    const note = root.querySelector('.hud-auto-note')!;
    expect(note.textContent).toBe('Gunship Run: Auto on');
    hud.autoNote(false, 'airstrike');
    expect(note.textContent).toBe('Airstrike: Auto off');
    hud.update(startSquadHorde({ ...newGame(), skillPick: ['airstrike'] }, 1, NOW));
    hud.autoNote(true, 'airstrike');
    expect(note.textContent).toBe('Auto on');
  });

  it('C is read by its place and clashes with no other fight key', () => {
    expect(fightKeyName({ code: 'KeyC', key: 'ç' })).toBe(GUNSHIP_AUTO_KEY);
    expect([
      ...SKILL_KEYS,
      ...Object.values(SPEED_KEYS),
      AUTO_KEY,
      REPAIRS_KEY,
      '1',
      '2',
      '3',
      ' ',
    ]).not.toContain(GUNSHIP_AUTO_KEY);
  });
});
