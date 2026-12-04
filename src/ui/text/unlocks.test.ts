// ID-346: the Cards index's words. Each gated card's template names what its row's condition carries, one
// punctuation rule for every line (no closing full stop), and the chained line for a shut mode.
import { describe, expect, it } from 'vitest';
import { cardIndex, GATED_CARDS } from '../../core/cardindex.ts';
import { newGame, type GameState } from '../../core/game.ts';
import { startLine, UNLOCK_TEXT, unlockLine } from './unlocks.ts';

const FRESH: GameState = newGame('horde');
const OPEN: GameState = { ...FRESH, hordeNumber: 51, modes: { nightmare: 21 } };
const row = (g: GameState, id: string) => cardIndex(g).find((r) => r.card === id)!;

describe('unlock words (ID-346)', () => {
  it('has a template for every gated card and for no other', () => {
    expect(Object.keys(UNLOCK_TEXT).sort()).toEqual([...GATED_CARDS].sort());
  });

  it("each card's template matches the kind of its row's condition", () => {
    for (const r of cardIndex(FRESH)) {
      if (r.unlock === null) continue;
      const t = UNLOCK_TEXT[r.card];
      const has = (p: string): boolean => t.includes(p);
      switch (r.unlock.kind) {
        case 'boss':
          expect([has('{horde}'), has('{mode}'), has('{node}')], r.card).toEqual([
            true,
            false,
            false,
          ]);
          break;
        case 'mode':
          expect([has('{horde}'), has('{mode}'), has('{node}')], r.card).toEqual([
            true,
            true,
            false,
          ]);
          break;
        case 'research':
          expect([has('{horde}'), has('{mode}'), has('{node}')], r.card).toEqual([
            false,
            false,
            true,
          ]);
          expect(t, r.card).toContain('to unlock');
          break;
        case 'start':
          expect([has('{horde}'), has('{mode}'), has('{node}')], r.card).toEqual([
            false,
            false,
            true,
          ]);
          expect(t, r.card).toContain('starting pick');
          break;
      }
    }
  });

  it('the lines, with real numbers and names, and no closing full stop', () => {
    expect(unlockLine(row(FRESH, 'hollow-points'))).toBe('Beat Horde 10 to unlock');
    expect(unlockLine(row(FRESH, 'field-repairs'))).toBe('Beat Horde 20 to unlock');
    expect(unlockLine(row(OPEN, 'cauterise'))).toBe('Beat Horde 20 on Nightmare to unlock');
    expect(unlockLine(row(FRESH, 'wall-machine-gun'))).toBe('Research Wall Machine Gun to unlock');
    expect(startLine(row(FRESH, 'toxin-rounds'))).toBe(
      'Research Toxin Rounds to take it as a starting pick',
    );
    for (const g of [FRESH, OPEN]) {
      for (const r of cardIndex(g)) {
        for (const line of [unlockLine(r), startLine(r) ?? ''])
          expect(line.endsWith('.'), r.card).toBe(false);
      }
    }
  });

  it('a mode card whose mode is shut says what to do, in order', () => {
    expect(unlockLine(row(FRESH, 'cauterise'))).toBe(
      'Unlock Nightmare (beat Horde 50 on Normal), then beat Horde 20 on Nightmare',
    );
    expect(unlockLine(row(OPEN, 'gas-masks'))).toBe(
      'Unlock Hell (beat Horde 50 on Nightmare), then beat Horde 10 on Hell',
    );
  });

  it('startLine is only for an ammo card or throwable whose node is not researched', () => {
    expect(startLine(row(FRESH, 'sharpshooter'))).toBeNull();
    expect(startLine(row(FRESH, 'cauterise'))).toBeNull();
    expect(startLine(row({ ...FRESH, tech: ['toxin-rounds'] }, 'toxin-rounds'))).toBeNull();
    expect(startLine(row({ ...FRESH, tech: ['toxin-rounds'] }, 'flashbang'))).not.toBeNull();
  });
});
