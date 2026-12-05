// @vitest-environment jsdom
// The debug panel's "Timed hordes" switch and "Jump to 0:00" (ID-336): the switch is a button that
// calls the action and shows the view's state; nothing is read or written from storage.
import { describe, expect, it, vi } from 'vitest';
import { createDebugPanel, type DebugActions, type DebugView } from './debug.ts';

const view = (over: Partial<DebugView> = {}): DebugView => ({
  fighting: false,
  between: true,
  hordeNumber: 1,
  campLevel: 1,
  scrap: 0,
  squad: 1,
  stash: 0,
  seed: null,
  survivors: [],
  line: [],
  cards: [],
  speed: null,
  held: false,
  timed: true,
  ...over,
});

function panel() {
  const act = new Proxy({} as DebugActions, {
    get: (t, k) => (t as unknown as Record<string | symbol, unknown>)[k] ?? vi.fn(() => null),
  });
  const timed = vi.fn();
  const jump = vi.fn(() => null);
  Object.assign(act, { timed, jump });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const p = createDebugPanel(root, act);
  const button = (text: string): HTMLButtonElement =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  return { p, timed, jump, button };
}

describe('the Timed hordes switch (ID-336)', () => {
  it('starts on (ID-343), calls the action with the opposite state, and shows the view', () => {
    const { p, timed, button } = panel();
    expect(button('Timed hordes').textContent).toBe('Timed hordes: on');
    expect(button('Timed hordes').getAttribute('aria-pressed')).toBe('true');
    p.show(view());
    expect(button('Timed hordes').textContent).toBe('Timed hordes: on');
    button('Timed hordes').click();
    expect(timed).toHaveBeenLastCalledWith(false);
    p.show(view({ timed: false }));
    expect(button('Timed hordes').textContent).toBe('Timed hordes: off');
    expect(button('Timed hordes').getAttribute('aria-pressed')).toBe('false');
    button('Timed hordes').click();
    expect(timed).toHaveBeenLastCalledWith(true);
  });

  it('works between hordes and in a fight, and Jump to 0:00 only in a fight', () => {
    const { p, jump, button } = panel();
    p.show(view());
    expect(button('Timed hordes').disabled).toBe(false);
    expect(button('Jump to 0:00').disabled).toBe(true);
    p.show(view({ fighting: true, between: false }));
    expect(button('Timed hordes').disabled).toBe(false);
    expect(button('Jump to 0:00').disabled).toBe(false);
    button('Jump to 0:00').click();
    expect(jump).toHaveBeenCalledOnce();
  });
});
