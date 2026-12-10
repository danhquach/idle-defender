// @vitest-environment jsdom
// The debug panel's Balance section (ID-372): the spawn amount is a fixed pick list (anything else
// is refused, never read), the badge names a multiplier other than 1x, and the snapshot button asks
// for the file.
import { describe, expect, it, vi } from 'vitest';
import { SPAWN_SCALES } from '../core/debug.ts';
import {
  badgeText,
  createDebugPanel,
  parseSpawnScale,
  type DebugActions,
  type DebugView,
} from './debug.ts';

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
  const spawns = vi.fn<(x: number) => string | null>(() => null);
  const snapshot = vi.fn<() => string | null>(() => null);
  const act = new Proxy({} as DebugActions, {
    get: (t, k) => (t as unknown as Record<string | symbol, unknown>)[k] ?? vi.fn(() => null),
  });
  Object.assign(act, { spawns, snapshot });
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const p = createDebugPanel(root, act);
  const select = document.querySelector<HTMLSelectElement>('select[aria-label="Spawn amount"]')!;
  const badge = document.querySelector<HTMLButtonElement>('.debug-badge')!;
  const status = (): string => document.querySelector('.debug-status')!.textContent ?? '';
  const save = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Save snapshot',
  )!;
  const pick = (value: string): void => {
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  return { p, spawns, snapshot, select, badge, status, save, pick };
}

describe('Balance section (ID-372)', () => {
  it('has the Balance heading, which says it works any time', () => {
    panel();
    const h = [...document.querySelectorAll('.debug-heading')].find((x) =>
      x.textContent!.startsWith('Balance'),
    )!;
    expect(h.textContent).toContain('any time');
  });

  it('lists the seven multipliers, 1x picked', () => {
    const { select } = panel();
    expect([...select.options].map((o) => o.textContent)).toEqual([
      '0.25×',
      '0.5×',
      '1×',
      '1.5×',
      '2×',
      '3×',
      '4×',
    ]);
    expect([...select.options].map((o) => o.value)).toEqual(SPAWN_SCALES.map(String));
    expect(select.value).toBe('1');
  });

  it('applies a pick on change, says so, and names it on the badge', () => {
    const { spawns, status, badge, pick } = panel();
    pick('2');
    expect(spawns).toHaveBeenCalledWith(2);
    expect(status()).toBe('Spawns set to 2×');
    expect(badge.textContent).toBe('DEBUG · spawns 2×');
    pick('1');
    expect(badge.textContent).toBe('DEBUG');
  });

  it('shows the multiplier the game holds, in the select and on the badge, when updated', () => {
    const { p, select, badge } = panel();
    p.show(view({ spawnScale: 0.25 }));
    expect(select.value).toBe('0.25');
    expect(badge.textContent).toBe('DEBUG · spawns 0.25×');
  });

  it('reports a refusal and leaves the badge alone', () => {
    const { spawns, status, badge, pick } = panel();
    spawns.mockReturnValueOnce('Timed fights only');
    pick('3');
    expect(status()).toBe('Timed fights only');
    expect(badge.textContent).toBe('DEBUG');
  });

  it('works between hordes and in a fight alike', () => {
    const { p, select, save } = panel();
    for (const v of [view(), view({ fighting: true, between: false })]) {
      p.show(v);
      expect(select.disabled).toBe(false);
      expect(save.disabled).toBe(false);
    }
  });

  it('Save snapshot asks for the file and says how it went', () => {
    const { snapshot, save, status } = panel();
    save.click();
    expect(snapshot).toHaveBeenCalledOnce();
    expect(status()).toBe('Snapshot saved');
    snapshot.mockReturnValueOnce('The snapshot could not be saved');
    save.click();
    expect(status()).toBe('The snapshot could not be saved');
  });
});

describe('the spawn pick, read back (ID-372)', () => {
  it.each(SPAWN_SCALES)('takes %s', (x) => {
    expect(parseSpawnScale(String(x))).toBe(x);
    expect(badgeText(x)).toBe(x === 1 ? 'DEBUG' : `DEBUG · spawns ${x}×`);
  });

  it.each([
    '',
    '0',
    '5',
    '1.0',
    '01',
    '2.00',
    ' 2',
    '2 ',
    '-1',
    '1e0',
    'NaN',
    'Infinity',
    '__proto__',
    'constructor',
    '<img src=x onerror=alert(1)>',
    '2'.repeat(10_000),
  ])('refuses %j', (raw) => {
    expect(parseSpawnScale(raw)).toBeNull();
  });

  it('a hostile value set on the select never reaches the game', () => {
    const { spawns, status, select } = panel();
    const o = document.createElement('option');
    o.value = '9999';
    select.append(o);
    select.value = '9999';
    select.dispatchEvent(new Event('change'));
    expect(spawns).not.toHaveBeenCalled();
    expect(status()).toBe('Spawns: pick one from the list');
  });
});
