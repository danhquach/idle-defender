// @vitest-environment jsdom
// The debug panel's "Jump to 0:00" (ID-336, ID-342 removed the "Timed hordes" switch): it works in a
// fight only; nothing is read or written from storage.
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
  ...over,
});

function panel() {
  const act = new Proxy({} as DebugActions, {
    get: (t, k) => (t as unknown as Record<string | symbol, unknown>)[k] ?? vi.fn(() => null),
  });
  const jump = vi.fn(() => null);
  Object.assign(act, { jump });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const p = createDebugPanel(root, act);
  const button = (text: string): HTMLButtonElement =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  return { p, jump, button };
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
