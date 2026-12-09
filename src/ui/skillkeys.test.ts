// ID-232, ID-291: a skill key's tap and hold. A hold of W (Gunship Run) toggles its Auto once and never calls
// the helicopter; a tap calls it; a dialog or a lost window drops the press.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_MS } from './hudbase.ts';
import { createSkillKeys } from './skillkeys.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function mount(canToggle = true) {
  const log: string[] = [];
  const keys = createSkillKeys({
    ms: HOLD_MS,
    toggle: (s) => log.push(`toggle ${s}`),
    use: (s) => log.push(`use ${s}`),
    canToggle: () => canToggle,
    ring: (s, on) => log.push(`ring ${s} ${on}`),
  });
  return { keys, log };
}

describe('a skill key (ID-291)', () => {
  it('a tap uses the skill', () => {
    const { keys, log } = mount();
    keys.down('W', 'gunship');
    vi.advanceTimersByTime(HOLD_MS - 50);
    keys.up('W', true);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual(['use gunship']);
  });

  it("a hold of W toggles Gunship Run's Auto once, and the release uses nothing", () => {
    const { keys, log } = mount();
    keys.down('W', 'gunship');
    vi.advanceTimersByTime(HOLD_MS);
    keys.up('W', true);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual(['toggle gunship']);
    expect(log.at(-1)).toBe('ring gunship false');
  });

  it("a hold of Q toggles the Airstrike's Auto, not Gunship Run's", () => {
    const { keys, log } = mount();
    keys.down('Q', 'airstrike');
    vi.advanceTimersByTime(HOLD_MS);
    keys.up('Q', true);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual(['toggle airstrike']);
  });

  it('a hold with no fight or an open dialog toggles nothing and its release is no tap', () => {
    const { keys, log } = mount(false);
    keys.down('W', 'gunship');
    vi.advanceTimersByTime(HOLD_MS);
    keys.up('W', true);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual([]);
  });

  it("a tap whose fight has gone uses nothing; another key's release does nothing", () => {
    const { keys, log } = mount();
    keys.down('W', 'gunship');
    keys.up('Q', true);
    keys.up('W', false);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual([]);
  });

  it('a lost window drops the press: the timer never toggles', () => {
    const { keys, log } = mount();
    keys.down('W', 'gunship');
    keys.cancel();
    vi.advanceTimersByTime(HOLD_MS * 2);
    keys.up('W', true);
    expect(log.filter((l) => !l.startsWith('ring'))).toEqual([]);
  });
});
