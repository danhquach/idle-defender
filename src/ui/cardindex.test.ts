// @vitest-environment jsdom
// ID-346: the Cards index in the Menu. Its heading count, the filter, the order (unlocked first in a
// group), what a locked and an unlocked card show, read-only, and the way in and out: the Cards entry
// opens it, Back and Esc return to the Menu, the Menu's own Esc closes the Menu.
import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../core/cards.ts';
import { cardIndex } from '../core/cardindex.ts';
import { TECH_IDS } from '../core/data.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createCardIndex } from './cardindex.ts';
import { createMenu } from './menu.ts';
import { CARD_NAME, cardIndexHeading, unlockLine } from './text/index.ts';

/** Cards a fresh save has locked: 2 boss, 6 mode, 3 Tier 4. */
const LOCKED_FRESH = 11;
const FRESH: GameState = newGame('horde');
const LATE: GameState = {
  ...newGame('horde'),
  hordeNumber: 61,
  modes: { nightmare: 51, hell: 31 },
  tech: [...TECH_IDS],
};

function index(game: GameState) {
  document.body.replaceChildren();
  let backs = 0;
  const ci = createCardIndex(document, { game: () => game, onBack: () => backs++ });
  document.body.append(ci.el);
  ci.open();
  const q = <T extends Element = HTMLElement>(s: string): T => ci.el.querySelector<T>(s)!;
  const all = <T extends Element = HTMLElement>(s: string): T[] => [
    ...ci.el.querySelectorAll<T>(s),
  ];
  const filter = (f: string) => q<HTMLButtonElement>(`[data-filter="${f}"]`);
  return { ci, q, all, filter, backs: () => backs };
}

describe('card index: the list', () => {
  it('a fresh save: the count, every card once, the locked ones with their condition', () => {
    const { q, all } = index(FRESH);
    const rows = cardIndex(FRESH);
    expect(q('.card-index-head').textContent).toBe(
      cardIndexHeading(rows.filter((r) => r.unlocked).length, rows.length),
    );
    expect(q('.card-index-head').textContent).toBe('Cards · 25/36 unlocked');
    expect(all('.card-index-card').length).toBe(36);
    expect(new Set(all('.card-index-card').map((c) => c.dataset.card)).size).toBe(36);
    const locked = all('.card-index-card[data-state="locked"]');
    expect(locked.length).toBe(LOCKED_FRESH);
    const cauterise = q('[data-card="cauterise"]');
    expect(cauterise.querySelector('.card-index-unlock')!.textContent).toBe(
      'Unlock Nightmare (beat Horde 50 on Normal), then beat Horde 20 on Nightmare',
    );
    expect(q('[data-card="hollow-points"] .card-index-unlock').textContent).toBe(
      'Beat Horde 10 to unlock',
    );
    expect(q('[data-card="wall-machine-gun"] .card-index-unlock').textContent).toBe(
      'Research Wall Machine Gun to unlock',
    );
    // An ammo card a fight can already offer is unlocked, with how to start with it as a muted line.
    const toxin = q('[data-card="toxin-rounds"]');
    expect(toxin.dataset.state).toBe('unlocked');
    expect(toxin.querySelector('.card-index-unlock')).toBeNull();
    expect(toxin.querySelector('.card-index-start')!.textContent).toBe(
      'Research Toxin Rounds to take it as a starting pick',
    );
    // A locked card has a lock mark and no effect text; its picture is there to grey.
    expect(cauterise.querySelector('.card-index-lock')).not.toBeNull();
    expect(cauterise.querySelector('.card-index-effect')).toBeNull();
    expect(cauterise.querySelector('img')).not.toBeNull();
  });

  it('the start line goes once the node is researched', () => {
    const { q } = index({ ...FRESH, tech: ['toxin-rounds'] });
    expect(q('[data-card="toxin-rounds"]').querySelector('.card-index-start')).toBeNull();
    expect(q('[data-card="flashbang"]').querySelector('.card-index-start')).not.toBeNull();
  });

  it('a late save: all unlocked, each with name, kind and effect; levelled cards show every level', () => {
    const { q, all } = index(LATE);
    expect(q('.card-index-head').textContent).toBe('Cards · 36/36 unlocked');
    expect(all('[data-state="locked"]').length).toBe(0);
    expect(all('.card-index-lock').length).toBe(0);
    const sharp = q('[data-card="sharpshooter"]');
    expect(sharp.querySelector('.card-index-name')!.textContent).toBe(CARD_NAME.sharpshooter);
    expect(sharp.querySelector('.card-index-kind')!.textContent).toBe('Common stat');
    expect(sharp.querySelectorAll('.card-index-effect').length).toBe(1);
    const pierce = q('[data-card="piercing-rounds"]');
    const lines = [...pierce.querySelectorAll('.card-index-effect')].map((e) => e.textContent);
    expect(lines.length).toBe(UPGRADES['piercing-rounds'].levels);
    expect(lines[0]!.startsWith('Lv 1: ')).toBe(true);
    expect(lines.at(-1)!.startsWith('Lv Max: ')).toBe(true);
    expect([...pierce.querySelectorAll('.card-index-lv')].map((e) => e.textContent)).toEqual([
      'Lv 1:',
      'Lv 2:',
      'Lv Max:',
    ]);
    expect(q('[data-card="oil-bomb"]').querySelectorAll('.card-index-effect').length).toBe(1);
  });

  it('groups by category and lists unlocked cards first inside a group', () => {
    const { all } = index(FRESH);
    const heads = all('.card-index-cat').map((h) => h.textContent);
    expect(heads).toEqual(['Stat', 'Behaviour', 'Barrier']);
    for (const group of all('.card-index-group')) {
      const states = [...group.querySelectorAll<HTMLElement>('.card-index-card')].map(
        (c) => c.dataset.state,
      );
      expect(states).toEqual(
        [...states].sort((a, b) => (a === 'unlocked' ? -1 : b === 'unlocked' ? 1 : 0)),
      );
    }
  });

  it('the filter shows All, Unlocked or Locked, the count unchanged, and says so when empty', () => {
    const { q, all, filter } = index(FRESH);
    expect(filter('all').getAttribute('aria-pressed')).toBe('true');
    filter('locked').click();
    expect(all('.card-index-card').length).toBe(LOCKED_FRESH);
    expect(all('[data-state="unlocked"]').length).toBe(0);
    expect(filter('locked').getAttribute('aria-pressed')).toBe('true');
    expect(filter('all').getAttribute('aria-pressed')).toBe('false');
    expect(q('.card-index-head').textContent).toBe('Cards · 25/36 unlocked');
    filter('unlocked').click();
    expect(all('.card-index-card').length).toBe(36 - LOCKED_FRESH);
    expect(all('[data-state="locked"]').length).toBe(0);
    filter('all').click();
    expect(all('.card-index-card').length).toBe(36);
    const late = index(LATE);
    late.filter('locked').click();
    expect(late.all('.card-index-card').length).toBe(0);
    expect(late.q('.card-index-empty').textContent).toBe('Every card is unlocked.');
  });

  it('is read-only: the only buttons are Back and the filter', () => {
    const { all } = index(FRESH);
    expect(all('button').map((b) => b.textContent)).toEqual(['Back', 'All', 'Unlocked', 'Locked']);
    expect(all('input, select, textarea, a').length).toBe(0);
  });

  it('every locked line is whole words, whatever the save', () => {
    for (const g of [FRESH, LATE, { ...FRESH, hordeNumber: 51, modes: { nightmare: 21 } }]) {
      for (const r of cardIndex(g)) {
        const line = unlockLine(r);
        expect(line.includes('{') || line.includes('undefined'), r.card).toBe(false);
        expect(line === '', r.card).toBe(r.unlock === null);
      }
    }
  });
});

describe('card index: in the Menu', () => {
  function menu(game: GameState = FRESH, fighting = false) {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const m = createMenu(root, {
      state: () => ({ game, fighting, held: false }),
      onLoad: () => {},
      onNewCamp: () => {},
      reduceMotion: false,
      onReduceMotion: () => {},
      showFps: false,
      onShowFps: () => {},
      sound: { volumes: { master: 80, music: 60, effects: 80 }, muted: false },
      onVolume: () => {},
      onVolumeSet: () => {},
      onMute: () => {},
      chatter: 'full',
      onChatter: () => {},
    });
    const dialog = document.querySelector<HTMLElement>('.menu-scrim [role="dialog"]')!;
    const entry = dialog.querySelector<HTMLButtonElement>('.menu-cards-open')!;
    const idx = dialog.querySelector<HTMLElement>('.card-index')!;
    const esc = () =>
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    return { m, dialog, entry, idx, esc };
  }

  it('Cards opens the index in place of the tabs; Back returns to the Menu', () => {
    const { m, dialog, entry, idx } = menu();
    m.open();
    expect(idx.hidden).toBe(true);
    expect(entry.textContent).toBe('Cards ›');
    entry.click();
    expect(idx.hidden).toBe(false);
    expect(dialog.querySelector<HTMLElement>('.menu-tabs')!.hidden).toBe(true);
    expect([...dialog.querySelectorAll<HTMLElement>('.menu-body')].every((p) => p.hidden)).toBe(
      true,
    );
    expect(dialog.querySelector('.menu-hint')!.textContent).toContain('goes back');
    expect(document.activeElement!.textContent).toBe('Back');
    idx.querySelector<HTMLButtonElement>('.card-index-back')!.click();
    expect(idx.hidden).toBe(true);
    expect(m.isOpen()).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.menu-tabs')!.hidden).toBe(false);
    expect(dialog.querySelector<HTMLElement>('#menu-panel-settings')!.hidden).toBe(false);
    expect(document.activeElement).toBe(entry);
  });

  it('Esc leaves the index for the Menu; a second Esc closes the Menu; reopening starts on the tabs', () => {
    const { m, dialog, entry, idx, esc } = menu();
    m.open();
    entry.click();
    esc();
    expect(idx.hidden).toBe(true);
    expect(m.isOpen()).toBe(true);
    esc();
    expect(m.isOpen()).toBe(false);
    m.open();
    entry.click();
    m.close();
    m.open();
    expect(idx.hidden).toBe(true);
    expect(dialog.querySelector<HTMLElement>('.menu-tabs')!.hidden).toBe(false);
  });

  it('opens in a fight too (the Menu holds the fight; the index follows it)', () => {
    const { m, entry, idx } = menu(FRESH, true);
    m.open();
    entry.click();
    expect(idx.hidden).toBe(false);
    expect(m.isOpen()).toBe(true);
  });

  it('the tabs are still the tablist: arrows move between them, Cards is not one', () => {
    const { m, dialog, entry } = menu();
    m.open();
    const tabs = [...dialog.querySelectorAll('[role="tablist"] [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Settings', 'Save', 'Help']);
    expect(entry.closest('[role="tablist"]')).toBeNull();
  });
});
