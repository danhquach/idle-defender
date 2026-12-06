// @vitest-environment jsdom
// ID-346: the Cards index in the Menu; ID-348: same-size tiles on the left, the picked card's details on the
// right; ID-349: each tile shows its card's icon. Its heading count, the filter, the order (unlocked first in a
// group), what a tile and the details show for a locked and an unlocked card, the pick, read-only, and the way
// in and out: the Cards entry opens it, Back and Esc return to the Menu, the Menu's own Esc closes the Menu.
import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../core/cards.ts';
import { cardIndex } from '../core/cardindex.ts';
import { TECH_IDS } from '../core/techdata.ts';
import { newGame, type GameState } from '../core/game.ts';
import { createCardIndex } from './cardindex.ts';
import { createMenu } from './menu.ts';
import { ART_URLS, CARD_ICON } from './sprites.ts';
import type { UpgradeId } from '../core/hordetypes.ts';
import { ADDON_TEXT, CARD_NAME, cardIndexHeading, unlockedLine, unlockLine } from './text/index.ts';

/** Cards a fresh save has locked: 1 boss, 6 mode, 3 Tier 4. */
const LOCKED_FRESH = 10;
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
  const pick = (card: string) =>
    q<HTMLButtonElement>(`.card-index-card[data-card="${card}"]`).click();
  return { ci, q, all, filter, pick, backs: () => backs };
}

describe('card index: the list', () => {
  it('a fresh save: the count, every card once as a tile, the locked ones dashed with a padlock', () => {
    const { q, all } = index(FRESH);
    const rows = cardIndex(FRESH);
    expect(q('.card-index-head').textContent).toBe(
      cardIndexHeading(rows.filter((r) => r.unlocked).length, rows.length),
    );
    expect(q('.card-index-head').textContent).toBe('Cards · 23/33 unlocked');
    expect(all('.card-index-card').length).toBe(33);
    expect(new Set(all('.card-index-card').map((c) => c.dataset.card)).size).toBe(33);
    const locked = all('.card-index-card[data-state="locked"]');
    expect(locked.length).toBe(LOCKED_FRESH);
    for (const t of locked)
      expect(t.querySelector('.card-index-lock'), t.dataset.card).not.toBeNull();
    for (const t of all('.card-index-card[data-state="unlocked"]'))
      expect(t.querySelector('.card-index-lock'), t.dataset.card).toBeNull();
  });

  it('a tile is its icon and its name (its rarity a data attribute for the border colour): no kind or effect', () => {
    for (const save of [FRESH, LATE]) {
      const { all } = index(save);
      for (const t of all('.card-index-card')) {
        const id = t.dataset.card as keyof typeof UPGRADES;
        expect(t.dataset.rarity).toBe(UPGRADES[id].rarity);
        const art = t.querySelector<HTMLElement>('.card-index-tile-art')!;
        expect(art.dataset.art, id).toBe(CARD_ICON[id]);
        // A locked icon carries the padlock (the tile's "Locked"); an unlocked one is decoration.
        if (t.dataset.state === 'locked') {
          const lock = art.querySelector('.card-index-lock')!;
          expect(lock, id).not.toBeNull();
          expect(lock.getAttribute('role')).toBe('img');
          expect(lock.getAttribute('aria-label')).toBe('Locked');
          expect(art.hasAttribute('aria-hidden')).toBe(false);
        } else expect(art.getAttribute('aria-hidden')).toBe('true');
        const img = art.querySelector('img')!;
        expect(img.getAttribute('src')).toBe(ART_URLS[CARD_ICON[id]]);
        expect(img.alt).toBe('');
        expect(t.querySelectorAll('img').length).toBe(1);
        expect(t.querySelector('.card-index-name')!.textContent).toBe(CARD_NAME[id]);
        expect(t.textContent).toBe(CARD_NAME[id]);
        expect(t.querySelector('.card-index-kind, .card-index-effect')).toBeNull();
        expect([...t.children].map((c) => c.className)).toEqual([
          'card-index-tile-art',
          'card-index-name',
        ]);
      }
    }
  });

  it('opens with the first card shown picked, its details on the right', () => {
    const { q, all } = index(FRESH);
    const first = all('.card-index-card')[0]!;
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(all('.card-index-card[aria-pressed="true"]').length).toBe(1);
    expect(q('.card-index-detail-head').dataset.card).toBe(first.dataset.card);
    expect(q('.card-index-detail-name').textContent).toBe(CARD_NAME.sharpshooter);
  });

  it('picking a tile shows its details: picture, name, kind, Description and Unlock blocks', () => {
    const { q, all, pick } = index(LATE);
    pick('piercing-rounds');
    expect(q('[data-card="piercing-rounds"]').getAttribute('aria-pressed')).toBe('true');
    expect(all('.card-index-card[aria-pressed="true"]').length).toBe(1);
    expect(q('.card-index-detail-name').textContent).toBe(CARD_NAME['piercing-rounds']);
    expect(q('.card-index-detail .card-index-kind').textContent).toBe('Rare behaviour');
    expect(q('.card-index-detail img')).not.toBeNull();
    expect(all('.card-index-block-head').map((h) => h.textContent)).toEqual([
      'Description',
      'Unlock',
    ]);
    const lines = all('.card-index-effect').map((e) => e.textContent);
    expect(lines.length).toBe(UPGRADES['piercing-rounds'].levels);
    expect(lines[0]!.startsWith('Lv 1: ')).toBe(true);
    expect(lines.at(-1)!.startsWith('Lv Max: ')).toBe(true);
    expect(all('.card-index-lv').map((e) => e.textContent)).toEqual(['Lv 1:', 'Lv 2:', 'Lv Max:']);
    pick('sharpshooter');
    expect(all('.card-index-effect').length).toBe(1);
    expect(q('.card-index-detail .card-index-kind').textContent).toBe('Common stat');
    pick('oil-bomb');
    expect(all('.card-index-effect').length).toBe(1);
  });

  it('an ammo or throwable card lists its add-on under its Description; no other card does (ID-350)', () => {
    const { q, all, pick } = index(FRESH);
    for (const card of [
      'incendiary-rounds',
      'shock-rounds',
      'toxin-rounds',
      'frag-grenades',
      'flashbang',
      'molotov',
      'toxin-canister',
    ]) {
      pick(card);
      const add = all('.card-index-about .card-index-addon');
      expect(add.length, card).toBe(1);
      expect(add[0]!.textContent, card).toBe(`Add-on: ${ADDON_TEXT[card as UpgradeId]}`);
      expect(all('.card-index-detail > *').length, card).toBe(3);
    }
    pick('sharpshooter');
    expect(all('.card-index-addon')).toHaveLength(0);
    expect(q('.card-index-about')).not.toBeNull();
  });

  it('the Unlock block: locked cards say how, unlocked ones how they were unlocked', () => {
    const fresh = index(FRESH);
    const unlockOf = (t: ReturnType<typeof index>) => ({
      status: t.q('.card-index-status').textContent,
      line: t.q('.card-index-unlock, .card-index-how').textContent,
    });
    fresh.pick('cauterise');
    expect(unlockOf(fresh)).toEqual({
      status: 'Locked',
      line: 'Unlock Nightmare (beat Horde 50 on Normal), then beat Horde 20 on Nightmare',
    });
    // A locked card shows its effect too, and a padlock on its grey picture.
    expect(fresh.all('.card-index-effect').length).toBeGreaterThan(0);
    expect(fresh.q('.card-index-detail .card-index-art .card-index-lock')).not.toBeNull();
    fresh.pick('hollow-points');
    expect(unlockOf(fresh)).toEqual({ status: 'Locked', line: 'Beat Horde 10 to unlock' });
    fresh.pick('wall-machine-gun');
    expect(unlockOf(fresh).line).toBe('Research Wall Machine Gun to unlock');
    fresh.pick('sharpshooter');
    expect(unlockOf(fresh)).toEqual({
      status: 'Unlocked',
      line: 'In every card pool from the start',
    });
    expect(fresh.q('.card-index-detail .card-index-lock')).toBeNull();
    // An ammo card a fight can already offer is unlocked, with how to start with it as a muted line.
    fresh.pick('toxin-rounds');
    expect(unlockOf(fresh)).toEqual({
      status: 'Unlocked',
      line: 'In every card pool from the start',
    });
    expect(fresh.q('.card-index-start').textContent).toBe(
      'Research Toxin Rounds to take it as a starting pick',
    );
    const late = index(LATE);
    late.pick('hollow-points');
    expect(unlockOf(late)).toEqual({ status: 'Unlocked', line: 'Unlocked by beating Horde 10' });
    late.pick('cauterise');
    expect(unlockOf(late).line).toBe('Unlocked by beating Horde 20 on Nightmare');
    late.pick('wall-machine-gun');
    expect(unlockOf(late).line).toBe('Unlocked by researching Wall Machine Gun');
    late.pick('toxin-rounds');
    expect(late.q('.card-index-detail .card-index-start')).toBeNull();
  });

  it('the start line goes once the node is researched', () => {
    const { q, pick } = index({ ...FRESH, tech: ['toxin-rounds'] });
    pick('toxin-rounds');
    expect(q('.card-index-detail .card-index-start')).toBeNull();
    pick('flashbang');
    expect(q('.card-index-detail .card-index-start')).not.toBeNull();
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
    expect(all('.card-index-card[data-state="unlocked"]').length).toBe(0);
    expect(filter('locked').getAttribute('aria-pressed')).toBe('true');
    expect(filter('all').getAttribute('aria-pressed')).toBe('false');
    expect(q('.card-index-head').textContent).toBe('Cards · 23/33 unlocked');
    filter('unlocked').click();
    expect(all('.card-index-card').length).toBe(33 - LOCKED_FRESH);
    expect(all('.card-index-card[data-state="locked"]').length).toBe(0);
    filter('all').click();
    expect(all('.card-index-card').length).toBe(33);
    const late = index(LATE);
    late.filter('locked').click();
    expect(late.all('.card-index-card').length).toBe(0);
    expect(late.q('.card-index-empty').textContent).toBe('Every card is unlocked.');
    // Nothing shown: no details either.
    expect(late.q('.card-index-detail').hidden).toBe(true);
  });

  it('a picked tile keeps the focus; a new pick starts the details at their top; a filter click keeps them', () => {
    const { q, pick, filter } = index(FRESH);
    pick('extended-mags');
    expect(document.activeElement).toBe(q('[data-card="extended-mags"]'));
    const info = q('.card-index-detail');
    info.scrollTop = 30;
    const head = q('.card-index-detail-head');
    filter('all').click();
    expect(q('.card-index-detail-head')).toBe(head);
    pick('cauterise');
    expect(info.scrollTop).toBe(0);
    expect(q('.card-index-detail-head')).not.toBe(head);
  });

  it('the pick follows the filter: kept while shown, else the first card shown', () => {
    const { q, filter, pick } = index(FRESH);
    pick('cauterise');
    filter('locked').click();
    expect(q('.card-index-detail-head').dataset.card).toBe('cauterise');
    expect(q('[data-card="cauterise"]').getAttribute('aria-pressed')).toBe('true');
    filter('unlocked').click();
    const first = q('.card-index-card');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(q('.card-index-detail-head').dataset.card).toBe(first.dataset.card);
    expect(q('.card-index-detail').hidden).toBe(false);
  });

  it('is read-only: the only buttons are Back, the filter and the tiles', () => {
    const { all } = index(FRESH);
    const buttons = all('button');
    expect(buttons.slice(0, 4).map((b) => b.textContent)).toEqual([
      'Back',
      'All',
      'Unlocked',
      'Locked',
    ]);
    expect(buttons.slice(4).every((b) => b.classList.contains('card-index-card'))).toBe(true);
    expect(buttons.length).toBe(4 + 33);
    expect(all('input, select, textarea, a').length).toBe(0);
  });

  it('every unlock line is whole words, whatever the save', () => {
    for (const g of [FRESH, LATE, { ...FRESH, hordeNumber: 51, modes: { nightmare: 21 } }]) {
      for (const r of cardIndex(g)) {
        const line = unlockLine(r);
        expect(line.includes('{') || line.includes('undefined'), r.card).toBe(false);
        expect(line === '', r.card).toBe(r.unlock === null);
        const done = unlockedLine(r);
        expect(done.includes('{') || done.includes('undefined') || done === '', r.card).toBe(false);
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
