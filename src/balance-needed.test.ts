import { describe, expect, it } from 'vitest';
import { balanceNeeded, parseLabels, SKIP_LABEL } from '../tools/balance-needed.mjs';

const pr = (files: string[], labels: string[] = []) =>
  balanceNeeded({ event: 'pull_request', files, labels });

describe('balanceNeeded (ID-268, ID-344)', () => {
  it('a push to main always runs balance, label or not', () => {
    expect(balanceNeeded({ event: 'push', files: [], labels: [SKIP_LABEL] }).balance).toBe(true);
  });

  it('no label + a src/core change runs balance', () => {
    expect(pr(['src/core/horde.ts']).balance).toBe(true);
  });

  it('the label + a src/core change skips balance', () => {
    const r = pr(['src/core/horde.ts', 'src/core/timedhorde.ts', 'docs/design.md'], [SKIP_LABEL]);
    expect(r.balance).toBe(false);
    expect(r.why).toContain(SKIP_LABEL);
  });

  it('the label + a balance test change still runs balance', () => {
    const r = pr(['src/core/horde.ts', 'src/core/balance/horde-only.test.ts'], [SKIP_LABEL]);
    expect(r.balance).toBe(true);
    expect(r.why).toContain('ignored');
  });

  it.each([
    '.github/workflows/ci.yml',
    'vite.config.ts',
    'vitest.config.ts',
    'tools/balance-needed.mjs',
    'src/core/balance/shared.ts',
  ])('the label never hides a change to %s', (f) => {
    expect(pr([f], [SKIP_LABEL]).balance).toBe(true);
  });

  it('the label + a UI-only change skips balance, as without it', () => {
    expect(pr(['src/ui/hud.ts'], [SKIP_LABEL]).balance).toBe(false);
    expect(pr(['src/ui/hud.ts']).balance).toBe(false);
  });

  it('a src/core test file alone runs no balance', () => {
    expect(pr(['src/core/horde.test.ts']).balance).toBe(false);
  });

  it('only the exact label counts', () => {
    expect(pr(['src/core/horde.ts'], ['Skip-Balance', 'skip-balance ', 'balance']).balance).toBe(
      true,
    );
  });

  it('look-alike paths are not the guarded files', () => {
    expect(
      pr(['src/core/horde.ts', 'x/.github/workflows/ci.yml', 'vite.config.ts.bak'], [SKIP_LABEL])
        .balance,
    ).toBe(false);
  });
});

describe('parseLabels', () => {
  it('reads the workflow JSON array', () => {
    expect(parseLabels('["enhancement","skip-balance"]')).toEqual(['enhancement', 'skip-balance']);
  });

  it.each([
    undefined,
    '',
    'null',
    '{"skip-balance":1}',
    'not json',
    '[1,null,{}]',
    '"skip-balance"',
  ])('treats %j as no labels', (t) => {
    expect(parseLabels(t)).toEqual([]);
  });

  it('keeps only the strings of a mixed array', () => {
    expect(parseLabels('[1,"skip-balance",null]')).toEqual(['skip-balance']);
  });

  it('a hostile __proto__ key is not a label and changes no prototype', () => {
    expect(parseLabels('{"__proto__":{"polluted":true}}')).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
