// @vitest-environment jsdom
// ID-103: the level-up offer shows each upgrade card's icon on a plate in its rarity's
// frame; a pick plays a short confirm effect (or none when the system asks for less
// motion) and the panel takes no second pick meanwhile.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UPGRADE_IDS, UPGRADES } from '../core/cards.ts';
import { CARD_MAX_LEVEL } from '../core/data.ts';
import { TECH_IDS } from '../core/techdata.ts';
import { newHorde } from '../core/horde.ts';
import type { Card, HordeState } from '../core/hordetypes.ts';
import { setup } from '../core/testing.ts';
import { cardText } from './hudcards.ts';
import { createHud } from './hud.ts';
import { PICK_MS } from './hudbase.ts';
import { ART_URLS, avatarOf, CARD_ICON } from './sprites.ts';
import { CARD_NAME } from './text/index.ts';

const noop = () => {};

function mount(onChoose: (i: number) => void = noop, onReroll: () => void = noop) {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const hud = createHud(root, onChoose, noop, noop, noop, noop, noop, onReroll, noop, noop);
  const panel = root.querySelector<HTMLElement>('.hud-cards')!;
  const cards = () => [...panel.querySelectorAll<HTMLButtonElement>('.hud-card')];
  return { hud, panel, cards };
}

const offer = (...ids: (typeof UPGRADE_IDS)[number][]): Card[] =>
  ids.map((id) => ({ kind: 'upgrade', id }));
const withOffer = (o: Card[] | null): HordeState => ({
  ...newHorde(1, { ...setup(), harder: true }),
  offer: o,
});

/** The system's reduced-motion setting, as `matchMedia` reports it. */
function motion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('prefers-reduced-motion: reduce'),
  }));
}

const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key }));

describe('the offer keys under a window (ID-276)', () => {
  it('a card key does nothing while the hud is inert (a phone sheet leaves the field itself live)', () => {
    const chosen: number[] = [];
    const { hud, panel } = mount((i) => chosen.push(i));
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'frag-grenades')));
    const root = panel.closest('.hud')!.parentElement!;
    root.querySelector('.hud')!.setAttribute('inert', '');
    press('1');
    expect(chosen).toEqual([]);
    root.querySelector('.hud')!.removeAttribute('inert');
    press('1');
    expect(chosen).toEqual([0]);
  });

  it('nor while the whole field is inert (the title screen, a confirm)', () => {
    const chosen: number[] = [];
    const { hud, panel } = mount((i) => chosen.push(i));
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'frag-grenades')));
    const root = panel.closest('.hud')!.parentElement!;
    root.setAttribute('inert', '');
    press('2');
    expect(chosen).toEqual([]);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('offer card icons and frames (ID-103)', () => {
  it('maps every upgrade card in the pool to a bundled icon', () => {
    for (const id of UPGRADE_IDS) expect(ART_URLS[CARD_ICON[id]], id).toBeTruthy();
  });

  it('shows each upgrade card’s icon, as decoration, in its rarity’s frame', () => {
    const { hud, cards } = mount();
    const ids = ['sharpshooter', 'ricochet', 'frag-grenades'] as const;
    hud.update(withOffer(offer(...ids)));
    cards().forEach((card, i) => {
      const id = ids[i]!;
      const img = card.querySelector<HTMLImageElement>('.hud-card-art > img.hud-card-icon')!;
      expect(img.getAttribute('src')).toBe(ART_URLS[CARD_ICON[id]]);
      expect(img.alt).toBe('');
      expect(card.classList.contains(`hud-card-${UPGRADES[id].rarity}`)).toBe(true);
      // The rarity is in words too, not colour alone.
      expect(card.querySelector('.hud-card-kind')!.textContent).toMatch(
        new RegExp(`^${UPGRADES[id].rarity}`, 'i'),
      );
    });
    // The sample covers every rarity.
    expect(ids.map((id) => UPGRADES[id].rarity)).toEqual(['common', 'rare', 'epic']);
  });

  it('shows a recruit card with the survivor’s own avatar and a "Recruit" kind line', () => {
    // So it never reads as a rare card beside one (designer review).
    const { hud, cards } = mount();
    const s = withOffer(null);
    const defender = s.bench[0]!;
    hud.update({ ...s, offer: [{ kind: 'recruit', defender }, ...offer('ricochet')] });
    const card = cards()[0]!;
    expect(card.classList.contains('hud-card-recruit')).toBe(true);
    const img = card.querySelector<HTMLImageElement>('.hud-card-art > img.hud-card-icon')!;
    expect(img.getAttribute('src')).toBe(ART_URLS[avatarOf(defender)]);
    expect(img.alt).toBe('');
    expect(card.querySelector('.hud-card-kind')!.textContent).toBe('Recruit');
  });
});

describe('picking a card (ID-103)', () => {
  it('with motion: picks once at once, flashes the card, takes no second pick, then closes', () => {
    vi.useFakeTimers();
    motion(false);
    const onChoose = vi.fn();
    const { hud, panel, cards } = mount(onChoose);
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'bulwark')));
    cards()[1]!.click();
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(1);
    expect(panel.hidden).toBe(false);
    expect(panel.classList.contains('hud-cards-picking')).toBe(true);
    expect(cards()[1]!.classList.contains('hud-card-picked')).toBe(true);
    // The fight resumes with no offer; the panel waits for the effect.
    hud.update(withOffer(null));
    expect(panel.hidden).toBe(false);
    cards()[0]!.click();
    press('3');
    expect(onChoose).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PICK_MS);
    expect(panel.hidden).toBe(true);
    expect(panel.classList.contains('hud-cards-picking')).toBe(false);
    expect(cards()).toHaveLength(0);
  });

  it('keeps the whole pick under half a second', () => {
    expect(PICK_MS).toBeLessThan(500);
  });

  it('with less motion asked for: closes at once, with nothing left to play', () => {
    motion(true);
    const onChoose = vi.fn();
    const { hud, panel } = mount(onChoose);
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'bulwark')));
    press('2');
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(1);
    expect(panel.hidden).toBe(true);
    expect(panel.classList.contains('hud-cards-picking')).toBe(false);
  });

  it('a new offer during the effect is shown at once and can be picked', () => {
    vi.useFakeTimers();
    motion(false);
    const onChoose = vi.fn();
    const { hud, panel, cards } = mount(onChoose);
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'bulwark')));
    press('1');
    const next = ['long-sight', 'rapid-fire', 'repair-crew'] as const;
    hud.update(withOffer(offer(...next)));
    expect(panel.hidden).toBe(false);
    expect(panel.classList.contains('hud-cards-picking')).toBe(false);
    expect(cards().map((c) => c.querySelector('.hud-card-title')!.textContent)).toEqual(
      next.map((id) => CARD_NAME[id]),
    );
    // The old effect's timer must not close the new offer.
    vi.advanceTimersByTime(PICK_MS);
    expect(panel.hidden).toBe(false);
    press('2');
    expect(onChoose.mock.calls).toEqual([[0], [1]]);
  });

  it('a new offer of the very same cards during the effect is still shown and pickable', () => {
    vi.useFakeTimers();
    motion(false);
    const onChoose = vi.fn();
    const { hud, panel } = mount(onChoose);
    const same = offer('sharpshooter', 'ricochet', 'bulwark');
    hud.update(withOffer(same));
    press('1');
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'bulwark')));
    vi.advanceTimersByTime(PICK_MS);
    expect(panel.hidden).toBe(false);
    press('3');
    expect(onChoose.mock.calls).toEqual([[0], [2]]);
  });

  it('takes no reroll while a pick’s effect plays', () => {
    vi.useFakeTimers();
    motion(false);
    const onReroll = vi.fn();
    const { hud, panel } = mount(noop, onReroll);
    // Second Look gives the offer a reroll button.
    const s = {
      ...withOffer(offer('sharpshooter', 'ricochet', 'bulwark')),
      perks: ['second-look'],
    };
    hud.update(s as HordeState);
    const reroll = panel.querySelector<HTMLButtonElement>('.hud-offer-reroll')!;
    expect(reroll.disabled).toBe(false);
    press('1');
    reroll.click();
    expect(onReroll).not.toHaveBeenCalled();
  });

  it('keeps the cards plain buttons in the tab order, so Tab reaches them and Enter picks', () => {
    // jsdom has no real Tab or :focus-visible: the ring, the lift and Tab then Enter were
    // checked in a real browser (ID-103 PR). This pins what makes them work.
    motion(true);
    const onChoose = vi.fn();
    const { hud, cards } = mount(onChoose);
    hud.update(withOffer(offer('sharpshooter', 'ricochet', 'bulwark')));
    for (const c of cards()) {
      expect(c.tagName).toBe('BUTTON');
      expect(c.type).toBe('button');
      expect(c.tabIndex).toBe(0);
      expect(c.disabled).toBe(false);
    }
    cards()[2]!.focus();
    expect(document.activeElement).toBe(cards()[2]);
    cards()[2]!.click(); // what Enter does on a focused button
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(2);
  });
});

describe('an offer on the tick the fight ends (ID-196)', () => {
  it('is never shown: a won or lost fight keeps the cards panel hidden', () => {
    for (const outcome of ['won', 'lost'] as const) {
      const { hud, panel, cards } = mount();
      hud.update({ ...withOffer(offer('hollow-points', 'frag-grenades')), outcome });
      expect(panel.hidden).toBe(true);
      expect(cards()).toHaveLength(0);
    }
  });

  it('an open offer goes away when the fight ends under it, and shows while it is on', () => {
    const { hud, panel, cards } = mount();
    const on = withOffer(offer('hollow-points', 'frag-grenades'));
    hud.update(on);
    expect(panel.hidden).toBe(false);
    expect(cards()).toHaveLength(2);
    hud.update({ ...on, outcome: 'won' });
    expect(panel.hidden).toBe(true);
  });
});

describe('every offer card one size (ID-195)', () => {
  // Every card keeps room for the longest words (ID-310): three lines of effect and a foot of a
  // two-line synergy or a two-line boxed warning, measured in a browser at desktop, iPad (the
  // narrowest card, 212 px) and the phone sizes, so every offer is one size. Characters only stand
  // in for rendered lines (jsdom has no layout): words longer than these could outgrow that room,
  // so shorten them, or re-measure in a browser (e2e/offer-size.spec.ts).
  const NAME_MAX = 18; // one line: "Recruit B — Gunner"
  const BODY_MAX = 76; // Toxin Canister at Mk III, a level up: "8 s → 10 s"
  const SYNERGY_MAX = 39; // "Synergy — Incendiary, Molotov: light it"
  const WARNING_MAX = 37; // "Replaces Toxin Canister (levels lost)": two lines in its box
  const LOWER_MAX = 103; // under the name: effect, synergy and swap warning together

  /** Every state a card's words depend on: nothing held, each card held at each level,
   * and every other card held (synergies and swaps), at each level; each with nothing
   * researched and with every node researched (the Mk III words, ID-310). */
  function states(): HordeState[] {
    const out: HordeState[] = [];
    for (const base of [withOffer(null), { ...withOffer(null), tech: [...TECH_IDS] }]) {
      out.push(base);
      for (let lv = 1; lv <= CARD_MAX_LEVEL; lv++) {
        for (const id of UPGRADE_IDS) out.push({ ...base, taken: [id], cardLevels: { [id]: lv } });
        out.push({
          ...base,
          taken: [...UPGRADE_IDS],
          cardLevels: Object.fromEntries(UPGRADE_IDS.map((id) => [id, lv])),
        });
      }
    }
    return out;
  }

  it('keeps every card’s words within the size the card was measured for', () => {
    for (const s of states()) {
      const recruits = s.bench.map((defender): Card => ({ kind: 'recruit', defender }));
      for (const card of [...offer(...UPGRADE_IDS), ...recruits]) {
        const t = cardText(card, s);
        const where = `${t.title} (${s.taken.length} held)`;
        expect(t.title.length, where).toBeLessThanOrEqual(NAME_MAX);
        expect(t.body.length, where).toBeLessThanOrEqual(BODY_MAX);
        expect(t.synergy?.length ?? 0, where).toBeLessThanOrEqual(SYNERGY_MAX);
        expect(t.pitch?.replace?.warning.length ?? 0, where).toBeLessThanOrEqual(WARNING_MAX);
        const lower =
          t.body.length + (t.synergy?.length ?? 0) + (t.pitch?.replace?.warning.length ?? 0);
        expect(lower, where).toBeLessThanOrEqual(LOWER_MAX);
      }
    }
  });

  it('builds every card with its parts in one order, the swap warning always last', () => {
    const { hud, cards } = mount();
    const s = withOffer(null);
    hud.update({
      ...s,
      taken: ['frag-grenades', 'oil-bomb'],
      offer: [...offer('molotov', 'sharpshooter'), { kind: 'recruit', defender: s.bench[0]! }],
    });
    const [molotov, sharp, recruit] = cards();
    const parts = [
      'hud-card-key',
      'hud-card-art',
      'hud-card-title',
      'hud-card-kind',
      'hud-card-body',
    ];
    expect([...molotov!.children].map((c) => c.className)).toEqual([...parts, 'hud-card-foot']);
    // Every card has its foot, empty or not, so each keeps the foot's room (ID-310).
    expect([...sharp!.children].map((c) => c.className)).toEqual([...parts, 'hud-card-foot']);
    expect([...recruit!.children].map((c) => c.className)).toEqual([...parts, 'hud-card-foot']);
    expect(sharp!.querySelector('.hud-card-foot')!.childElementCount).toBe(0);
    // Synergy first, the red warning at the very bottom.
    expect([...molotov!.querySelector('.hud-card-foot')!.children].map((c) => c.className)).toEqual(
      ['hud-card-synergy', 'hud-card-warning'],
    );
    // The tag rides on the plate; a recruit card has none.
    expect(sharp!.querySelector('.hud-card-art > .hud-card-tag')!.textContent).toBe('New');
    expect(recruit!.querySelector('.hud-card-tag')).toBeNull();
  });
});
