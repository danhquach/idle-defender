// @vitest-environment jsdom
// ID-218 The mode switch on the start and result screens: shown once Nightmare is unlocked,
// locked modes say what unlocks them, the goal chip names the mode's best, and the picker
// lists the mode's own hordes. Text reaches the page only through textContent.
import { describe, expect, it, vi } from 'vitest';
import { recruit } from '../core/camp.ts';
import { newGame, type GameState } from '../core/game.ts';
import { startSquadHorde } from '../core/hordeonly.ts';
import { effHorde } from '../core/modes.ts';
import { recommendedPower } from '../core/squadpower.ts';
import { createHud } from './hud.ts';
import { goalChip } from './hudbase.ts';
import { hordePicker, modeChoices, phoneLabel } from './hudpickers.ts';
import { squadScreen, squadStart } from './hudsquad.ts';
import { squadStatus } from './hudstatus.ts';

const noop = (): void => {};

function camp(extra: Partial<GameState> = {}): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 51,
    roster: Array.from({ length: 2 }, (_, i) => recruit(i + 1)),
    camp: { ...g.camp, recruits: 2 },
    ...extra,
  };
}

function hud() {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const h = createHud(root, noop, noop, noop, noop, noop, noop, noop, noop, noop, true);
  return { root, h };
}

describe('the mode switch (ID-218)', () => {
  it('is absent until Nightmare is unlocked', () => {
    expect(modeChoices(camp({ hordeNumber: 50 }))).toBeNull();
    expect(hordePicker(camp({ hordeNumber: 50 })).modes).toBeUndefined();
    const { root, h } = hud();
    h.showResult(squadStart(camp({ hordeNumber: 50 })));
    expect(root.querySelector('#hud-mode-select')).toBeNull();
    expect(root.querySelector<HTMLElement>('.hud-mode-pick')!.hidden).toBe(true);
  });

  it('lists Normal, Nightmare and Hell, Hell locked with what unlocks it', () => {
    const choices = modeChoices(camp())!;
    expect(choices.map((c) => [c.mode, c.open, c.current])).toEqual([
      ['normal', true, true],
      ['nightmare', true, false],
      ['hell', false, false],
    ]);
    expect(choices[2]!.hint).toBe('Hold Nightmare 50 to unlock Hell');
    expect(
      modeChoices(camp({ mode: 'nightmare', modes: { nightmare: 51 } }))!.map((c) => c.open),
    ).toEqual([true, true, true]);
  });

  it('draws a Difficulty select over the skills and Start: the mode in play chosen, a locked one greyed and explained (ID-299)', () => {
    const { root, h } = hud();
    h.showResult(squadStart(camp()));
    const select = root.querySelector<HTMLSelectElement>('#hud-mode-select')!;
    const options = [...select.options];
    expect(options.map((o) => o.textContent)).toEqual([
      'Normal',
      'Nightmare',
      'Hell: hold Nightmare 50',
    ]);
    expect(options.map((o) => o.value)).toEqual(['normal', 'nightmare', 'hell']);
    expect(options.map((o) => o.disabled)).toEqual([false, false, true]);
    expect(select.value).toBe('normal');
    // The locked mode's name and title say what opens it in full.
    expect(options[2]!.getAttribute('aria-label')).toBe('Hold Nightmare 50 to unlock Hell');
    expect(options[2]!.title).toBe('Hold Nightmare 50 to unlock Hell');
    expect(options[0]!.hasAttribute('aria-label')).toBe(false);
    // A visible label names it.
    const label = root.querySelector<HTMLLabelElement>('label[for="hud-mode-select"]')!;
    expect(label.textContent).toBe('Difficulty');
    // In the skills' column, before the skills and Start; out of the next horde's card.
    const block = root.querySelector('.hud-mode-pick')!;
    const row = root.querySelector('.hud-start-row')!;
    expect(block.parentElement).toBe(row);
    expect(row.firstElementChild).toBe(block);
    expect(root.querySelector('.hud-horde-pick')!.contains(select)).toBe(false);
    expect(root.querySelector('.hud-horde-pick')!.firstElementChild!.textContent).toBe(
      'Next horde',
    );
    // The three buttons and their phone note are gone.
    expect(root.querySelectorAll('.hud-mode, .hud-mode-row, .hud-mode-note')).toHaveLength(0);
    for (const o of options) expect(o.children).toHaveLength(0);
  });

  it('the phone label drops "(new)" and shortens "best to farm"', () => {
    expect(phoneLabel('Normal 60 (new) · Boss')).toBe('Normal 60 · Boss');
    expect(phoneLabel('Nightmare 12 · best to farm')).toBe('Nightmare 12 · farm');
    expect(phoneLabel('Hell 5')).toBe('Hell 5');
  });

  it('a choice goes to the handler; a locked one, or one while hidden, does not and is put back', () => {
    const { root, h } = hud();
    const pick = vi.fn();
    h.onModePick(pick);
    h.showResult(squadStart(camp()));
    const select = root.querySelector<HTMLSelectElement>('#hud-mode-select')!;
    const choose = (mode: string): void => {
      select.value = mode;
      select.dispatchEvent(new Event('change'));
    };
    choose('hell');
    expect(pick).not.toHaveBeenCalled();
    expect(select.value).toBe('normal');
    choose('normal');
    expect(pick).not.toHaveBeenCalled();
    // The app refused it (no redraw): the select goes back to the mode in play.
    choose('nightmare');
    expect(pick).toHaveBeenCalledWith('nightmare');
    expect(select.value).toBe('normal');
    pick.mockClear();
    h.showResult(squadStart(camp()));
    const again = root.querySelector<HTMLSelectElement>('#hud-mode-select')!;
    root.querySelector<HTMLElement>('.hud-result')!.hidden = true;
    again.value = 'nightmare';
    again.dispatchEvent(new Event('change'));
    expect(pick).not.toHaveBeenCalled();
    expect(again.value).toBe('normal');
  });

  it('keeps focus on the select when the picker redraws', () => {
    const { root, h } = hud();
    h.showResult(squadStart(camp()));
    root.querySelector<HTMLSelectElement>('#hud-mode-select')!.focus();
    h.showPicker(hordePicker(camp({ mode: 'nightmare', modes: { nightmare: 51 } })));
    const select = root.querySelector<HTMLSelectElement>('#hud-mode-select')!;
    expect(document.activeElement).toBe(select);
    expect(select.value).toBe('nightmare');
    expect([...select.options].map((o) => o.disabled)).toEqual([false, false, false]);
  });

  it('also on a result screen', () => {
    const g = camp();
    const s = { ...startSquadHorde(g, 1, 0), outcome: 'lost' as const, wave: 2 };
    const { root, h } = hud();
    h.showResult(squadScreen(g, s));
    expect(root.querySelector<HTMLSelectElement>('#hud-mode-select')!.options).toHaveLength(3);
  });
});

describe('a mode’s screens (ID-218)', () => {
  const nm = (n: number): GameState => camp({ mode: 'nightmare', modes: { nightmare: n } });

  it('the goal chip names the mode and its best horde', () => {
    // No best before the mode's first win: the mode alone, and no "new best" note.
    expect(goalChip(nm(1))).toEqual({ chip: { text: 'Nightmare', tone: 'warn' }, note: null });
    expect(goalChip(nm(13))!.chip.text).toBe('Nightmare · best 12');
    expect(goalChip(nm(13))!.note).toBe('Hold Nightmare 13 for a new best.');
    expect(goalChip(camp({ mode: 'hell', modes: { nightmare: 60, hell: 4 } }))!.chip.text).toBe(
      'Hell · best 3',
    );
    // Normal keeps its own Endless chip, and none before it.
    expect(goalChip(camp())!.chip.text).toBe('Endless · best 50');
    expect(goalChip(camp({ hordeNumber: 12 }))).toBeNull();
  });

  it('the start screen reads the mode’s horde, with the chip first', () => {
    const s = squadStart(nm(7));
    expect(s.title).toBe('Nightmare 7');
    expect(s.debrief!.chips[0]!.text).toBe('Nightmare · best 6');
    expect(s.picker!.value).toBe(7);
    expect(s.button).toBe('Start Nightmare 7');
  });

  it('the picker lists the mode’s own hordes, with the power of their strength', () => {
    const p = hordePicker(nm(4));
    expect(p.options.map((o) => o.horde)).toEqual([4, 3, 2, 1]);
    const first = p.options.at(-1)!;
    expect(first.power.rec).toBe(recommendedPower(effHorde('nightmare', 1), 'nightmare'));
    expect(first.power.rec).toBeGreaterThan(recommendedPower(1));
    // ID-223: Nightmare 1 is as strong as Normal 51, so it asks at least the power Normal 49 does. ID-342: not
    // Normal 50's: that boss horde's spike sits above the horde after it on the clock (81,633 against 75,304).
    expect(first.power.rec).toBe(recommendedPower(51, 'nightmare'));
    expect(first.power.rec).toBeGreaterThanOrEqual(recommendedPower(49));
    // The boss horde of the mode is its own 10th.
    expect(hordePicker(nm(10)).options[0]!.label).toContain('Boss');
    expect(hordePicker(nm(9)).options[0]!.label).not.toContain('Boss');
  });

  it('Hell’s picker reads the Hell offset: Hell 1 asks about what Nightmare 50 did (ID-225)', () => {
    const p = hordePicker(camp({ mode: 'hell', modes: { nightmare: 51, hell: 2 } }));
    const first = p.options.at(-1)!;
    expect(first.horde).toBe(1);
    // ID-267: the mode names the horde in the label, the title and the buttons.
    expect(p.options[0]!.label).toMatch(/^Hell 2 \(new\)/);
    expect(p.options[0]!.button).toBe('Start Hell 2');
    expect(first.start.title).toBe('Hell 1');
    expect(first.button).toBe('Replay Hell 1');
    expect(
      hordePicker(camp({ mode: 'hell', modes: { nightmare: 51, hell: 2 } }), 1, 1).options.at(-1)!
        .button,
    ).toBe('Retry Hell 1');
    expect(first.power.rec).toBe(recommendedPower(effHorde('hell', 1), 'hell'));
    const ratio = first.power.rec / recommendedPower(effHorde('nightmare', 50), 'nightmare');
    // ID-360 (#726): 0.939 with `TIMED.recPlain`; ID-365 (#735): 1.216 with `modeHp.hell` 0.97, see modes.test.ts.
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.3);
  });

  it('the fight corner, its tooltip and a loss name the mode with the horde (ID-267)', () => {
    const g = camp({ mode: 'hell', modes: { nightmare: 51, hell: 10 } });
    const s = startSquadHorde(g, 1, 0);
    expect(squadStatus(s)).toMatch(/^Hell 10 \(boss\)/);
    const { root, h } = hud();
    h.update(s);
    expect(root.querySelector('.hud-badge-label')!.textContent).toBe('Hell');
    expect(root.querySelector('.hud-badge-num')!.textContent).toBe('10');
    expect(root.querySelector('.hud-badge')!.getAttribute('aria-label')).toBe(
      'Hell 10, boss horde',
    );
    const lost = squadScreen(g, { ...s, outcome: 'lost' as const, wave: 2 });
    expect(lost.title).toBe('Hell 10 - Camp has fallen');
    expect(lost.button).toBe('Retry Hell 10');
    expect(lost.lines.join(' ')).toContain('Retry Hell 10, or farm an easier horde');
  });

  it('a first clear’s result moves on to the mode’s next horde', () => {
    const g = nm(3);
    const s = { ...startSquadHorde(g, 1, 0), outcome: 'won' as const, wave: 5 };
    const screen = squadScreen(g, s);
    expect(screen.title).toBe('Nightmare 3 - You hold the line');
    expect(screen.picker!.value).toBe(4);
    expect(screen.button).toBe('Start Nightmare 4');
  });
});
