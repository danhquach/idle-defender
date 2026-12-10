// @vitest-environment jsdom
// The debug panel's "Jump to 0:00" (ID-336, ID-342 removed the "Timed hordes" switch) and "Set clock"
// (ID-366, jump to a clock time): they work in a fight only; nothing is read or written from storage.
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
  spawnScale: 1,
  ...over,
});

function panel() {
  const act = new Proxy({} as DebugActions, {
    get: (t, k) => (t as unknown as Record<string | symbol, unknown>)[k] ?? vi.fn(() => null),
  });
  const jump = vi.fn(() => null);
  const jumpTo = vi.fn<(t: number) => string | null>(() => null);
  Object.assign(act, { jump, jumpTo });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const p = createDebugPanel(root, act);
  const button = (text: string): HTMLButtonElement =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  const field = (label: string): HTMLInputElement =>
    document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const status = (): string => document.querySelector('.debug-status')!.textContent ?? '';
  return { p, jump, jumpTo, button, field, status };
}

describe('Jump to 0:00 (ID-336)', () => {
  it('works in a fight only', () => {
    const { p, jump, button } = panel();
    p.show(view());
    expect(button('Jump to 0:00').disabled).toBe(true);
    p.show(view({ fighting: true, between: false }));
    expect(button('Jump to 0:00').disabled).toBe(false);
    button('Jump to 0:00').click();
    expect(jump).toHaveBeenCalledOnce();
  });
});

describe('Set clock (ID-366)', () => {
  it('works in a fight only, and hands the typed seconds to the move', () => {
    const { p, jumpTo, button, field, status } = panel();
    p.show(view());
    expect(button('Set clock').disabled).toBe(true);
    p.show(view({ fighting: true, between: false }));
    expect(button('Set clock').disabled).toBe(false);
    field('Clock time').value = '117';
    button('Set clock').click();
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith(117);
    expect(status()).toBe('Clock moved');
  });

  it('refuses text that is not whole seconds in range, and says what the move said when it refuses', () => {
    const { p, jumpTo, button, field, status } = panel();
    p.show(view({ fighting: true, between: false }));
    for (const bad of ['', '-5', '1.5', 'abc', '1e3', '1000', '12345678901']) {
      field('Clock time').value = bad;
      button('Set clock').click();
    }
    expect(jumpTo).not.toHaveBeenCalled();
    expect(status()).toMatch(/^Clock time: type 0 to 999$/);
    jumpTo.mockReturnValueOnce('Timed fights only');
    field('Clock time').value = '30';
    button('Set clock').click();
    expect(jumpTo).toHaveBeenCalledExactlyOnceWith(30);
    expect(status()).toBe('Timed fights only');
  });
});
