/// <reference types="node" />
// ID-346: the Menu's Cards index. Layout goal at desktop 16:10, 16:9, 21:9, 1024x768, iPad and phone sizes,
// also under wider (Linux, CI) fonts, which a second pass forces (Verdana, 0.03em letter-spacing), on a fresh
// save (most cards locked) and a late save (all unlocked): the Cards entry sits whole in the tab strip; the
// heading with its count, Back and the filter are whole, inside the Menu and the screen and clear of each
// other; every card is whole, its words inside it, none over another; only the list scrolls (Back, the heading
// and the filter stay where they were); on a touch screen Cards, Back and the filter are at least 44 px tall
// and 8 px apart. Back and Esc return to the Menu. Real Chromium, muted, from a seeded save. No scrollHeight
// checks on text (Linux fonts differ, ID-285): boxes and Range rects only.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { cardIndex } from '../src/core/cardindex.ts';
import { TECH_IDS } from '../src/core/data.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, gap, inside, openIntro, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number, boolean][] = [
  ['desktop 16:10', 1440, 900, false],
  ['desktop 16:9', 1920, 1080, false],
  ['desktop 21:9', 2560, 1080, false],
  ['desktop 1024x768', 1024, 768, false],
  ['desktop short window', 1280, 480, false],
  ['iPad landscape', 1024, 768, true],
  ['iPad portrait', 768, 1024, true],
  ['phone landscape 862', 862, 303, true],
  ['phone landscape 915', 915, 412, true],
  ['phone landscape 667', 667, 375, true],
  ['phone landscape 568', 568, 320, true],
];

const NOW = 1_800_000_000_000;
const TOTAL = 36;
/** Cards a fresh save has locked: the boss, mode and Tier 4 cards (the ammo cards and throwables are in every pool). */
const FRESH_LOCKED = 11;
if (cardIndex(newGame('horde')).filter((r) => !r.unlocked).length !== FRESH_LOCKED)
  throw new Error('fresh save: the locked count changed');

function camp(late: boolean): GameState {
  const g = newGame('horde');
  return {
    ...g,
    stock: { ...g.stock, scrap: 5000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    ...(late
      ? { hordeNumber: 61, modes: { nightmare: 51, hell: 31 }, tech: [...TECH_IDS] }
      : { hordeNumber: 1 }),
  };
}
const SAVES = { fresh: encodeSave(camp(false), NOW), late: encodeSave(camp(true), NOW) } as const;
// A save the reader rejects would make the page start a new game: fail here instead.
for (const raw of Object.values(SAVES)) if (!decodeSave(raw)) throw new Error('save rejected');

async function stress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** Opens the Menu in a fight (the Paused chip shows), muted, from the seeded camp. */
async function openMenuInFight(
  page: Page,
  raw: string,
  width: number,
  height: number,
): Promise<void> {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.save', save);
  }, raw);
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Start (Normal|Nightmare|Hell) \d+$/ }).click();
  await page.locator('.menu-button').click();
  await expect(page.locator('.menu-scrim .menu')).toBeVisible();
  await expect(page.locator('.menu-scrim .menu-chip')).toBeVisible();
}

/** Opens the Menu (not the index), muted, from the seeded camp. */
async function openMenu(page: Page, raw: string, width: number, height: number): Promise<void> {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.save', save);
  }, raw);
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('button', { name: /^Start (Normal|Nightmare|Hell) \d+$/ }),
  ).toBeVisible();
  await page.locator('.menu-button').click();
  await expect(page.locator('.menu-scrim .menu')).toBeVisible();
}

async function openIndex(page: Page, raw: string, width: number, height: number): Promise<void> {
  await openMenu(page, raw, width, height);
  await page.locator('.menu-cards-open').click();
  await expect(page.locator('.card-index')).toBeVisible();
  await expect(page.locator('.card-index-card')).toHaveCount(TOTAL);
  await picturesLoaded(page);
}

/** Every picture on show has loaded: an image with no size has nothing to measure. */
async function picturesLoaded(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const imgs = [...document.querySelectorAll<HTMLImageElement>('.card-index img')];
        return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
      }),
    )
    .toBe(true);
}

interface Look {
  dialog: Box;
  screen: { w: number; h: number };
  top: Box;
  back: Box;
  head: Box;
  headText: string;
  filter: Box;
  buttons: { name: string; box: Box; pressed: string | null }[];
  list: Box;
  listTop: number;
  listMax: number;
  dialogTop: number;
  cards: { card: string; state: string; box: Box; words: Box[]; art: Box }[];
}

/** One pass over the open index: boxes (screen rects) and each card's word rects. */
const look = (): Look => {
  const box = (e: Element): Box => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const q = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
  const list = q('.card-index-list');
  return {
    dialog: box(q('.menu-scrim .menu')),
    screen: { w: window.innerWidth, h: window.innerHeight },
    top: box(q('.card-index-top')),
    back: box(q('.card-index-back')),
    head: box(q('.card-index-head')),
    headText: q('.card-index-head').textContent!,
    filter: box(q('.card-index-filter')),
    buttons: [...document.querySelectorAll<HTMLElement>('.card-index-filter-button')].map((b) => ({
      name: b.textContent!,
      box: box(b),
      pressed: b.getAttribute('aria-pressed'),
    })),
    list: box(list),
    listTop: list.scrollTop,
    listMax: list.scrollHeight - list.clientHeight,
    dialogTop: q('.menu-scrim .menu').scrollTop,
    cards: [...document.querySelectorAll<HTMLElement>('.card-index-card')].map((c) => {
      const range = document.createRange();
      range.selectNodeContents(c.querySelector('.card-index-words')!);
      return {
        card: c.dataset.card!,
        state: c.dataset.state!,
        box: box(c),
        art: box(c.querySelector('.card-index-art')!),
        words: [...range.getClientRects()]
          .filter((w) => w.width > 0)
          .map((w) => ({ x: w.x, y: w.y, w: w.width, h: w.height })),
      };
    }),
  };
};

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The index at rest: heading, Back and the filter whole, on screen, in order, clear; the list under them. */
function checkTop(r: Look, touch: boolean, what: string): void {
  const screen: Box = { x: 0, y: 0, w: r.screen.w, h: r.screen.h };
  for (const [name, b] of [
    ['heading', r.head],
    ['Back', r.back],
    ['filter', r.filter],
    ['list', r.list],
    ...r.buttons.map((x) => [`${x.name} button`, x.box] as const),
  ] as const) {
    expect(b.w, `${what}: ${name} has a width`).toBeGreaterThan(0);
    expect(inside(b, r.dialog), `${what}: ${name} ${fmt(b)} inside the Menu ${fmt(r.dialog)}`).toBe(
      true,
    );
    expect(inside(b, screen), `${what}: ${name} ${fmt(b)} on screen`).toBe(true);
  }
  expect(overlap(r.head, r.back), `${what}: heading and Back overlap`).toBeLessThanOrEqual(0.5);
  // Back, the heading and the filter share the top row, which wraps when narrow: all inside it, none over another.
  for (const [name, b] of [
    ['Back', r.back],
    ['heading', r.head],
    ['filter', r.filter],
  ] as const)
    expect(inside(b, r.top), `${what}: ${name} ${fmt(b)} inside the top row ${fmt(r.top)}`).toBe(
      true,
    );
  expect(overlap(r.head, r.filter), `${what}: heading and filter overlap`).toBeLessThanOrEqual(0.5);
  expect(overlap(r.back, r.filter), `${what}: Back and filter overlap`).toBeLessThanOrEqual(0.5);
  expect(r.list.y, `${what}: the list is under the top row`).toBeGreaterThanOrEqual(
    r.top.y + r.top.h - 0.5,
  );
  for (let i = 0; i < r.buttons.length; i++)
    for (let j = i + 1; j < r.buttons.length; j++)
      expect(overlap(r.buttons[i]!.box, r.buttons[j]!.box), `${what}: filter buttons overlap`).toBe(
        0,
      );
  // One card row at least shows, so the list is usable.
  expect(r.list.h, `${what}: the list shows a card row`).toBeGreaterThanOrEqual(touch ? 44 : 40);
  expect(r.dialogTop, `${what}: the Menu itself does not scroll`).toBe(0);
  if (touch) {
    for (const [name, b] of [
      ['Back', r.back],
      ...r.buttons.map((x) => [x.name, x.box] as const),
    ] as const)
      expect(b.h, `${what}: ${name} is 44 px tall`).toBeGreaterThanOrEqual(43.5);
    for (let i = 0; i + 1 < r.buttons.length; i++)
      expect(
        gap(r.buttons[i]!.box, r.buttons[i + 1]!.box),
        `${what}: filter buttons are 8 px apart`,
      ).toBeGreaterThanOrEqual(7.5);
    expect(
      gap(r.back, r.buttons[0]!.box),
      `${what}: Back and the filter are 8 px apart`,
    ).toBeGreaterThanOrEqual(7.5);
  }
}

/** Every card: whole inside the list across, its words and picture inside it, none over another. */
function checkCards(r: Look, what: string): void {
  expect(r.cards.length, `${what}: every card`).toBe(TOTAL);
  for (const c of r.cards) {
    expect(c.box.w, `${what}: ${c.card} has a width`).toBeGreaterThan(0);
    expect(c.box.x, `${what}: ${c.card} inside the list (left)`).toBeGreaterThanOrEqual(
      r.list.x - 0.5,
    );
    expect(c.box.x + c.box.w, `${what}: ${c.card} inside the list (right)`).toBeLessThanOrEqual(
      r.list.x + r.list.w + 0.5,
    );
    expect(inside(c.art, c.box), `${what}: ${c.card} picture inside the card`).toBe(true);
    for (const w of c.words)
      expect(
        inside(w, c.box),
        `${what}: ${c.card} words ${fmt(w)} inside the card ${fmt(c.box)}`,
      ).toBe(true);
    expect(c.words.length, `${what}: ${c.card} has words`).toBeGreaterThan(0);
  }
  for (let i = 0; i < r.cards.length; i++)
    for (let j = i + 1; j < r.cards.length; j++) {
      const a = r.cards[i]!;
      const b = r.cards[j]!;
      expect(overlap(a.box, b.box), `${what}: ${a.card} and ${b.card} overlap`).toBeLessThanOrEqual(
        0.5,
      );
    }
}

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });

    test(`the Cards entry in the tab strip: ${name} ${width}x${height}`, async ({ page }) => {
      await openMenu(page, SAVES.fresh, width, height);
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const r = await page.evaluate(() => {
          const box = (e: Element) => {
            const b = e.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
          };
          const entry = document.querySelector('.menu-cards-open')!;
          return {
            entry: box(entry),
            text: entry.textContent,
            tabs: [...document.querySelectorAll('.menu-scrim .menu-tab[role="tab"]')].map(box),
            dialog: box(document.querySelector('.menu-scrim .menu')!),
            screen: { w: window.innerWidth, h: window.innerHeight },
          };
        });
        const what = `${name}${forced ? ' (wide fonts)' : ''}`;
        expect(r.text).toBe('Cards ›');
        expect(inside(r.entry, r.dialog), `${what}: Cards ${fmt(r.entry)} inside the Menu`).toBe(
          true,
        );
        expect(
          inside(r.entry, { x: 0, y: 0, w: r.screen.w, h: r.screen.h }),
          `${what}: Cards on screen`,
        ).toBe(true);
        expect(r.tabs.length).toBe(3);
        // Cards is last in the strip, right of every tab.
        for (const t of r.tabs)
          expect(r.entry.x, `${what}: Cards after the tabs`).toBeGreaterThanOrEqual(
            t.x + t.w - 0.5,
          );
        for (const t of r.tabs) {
          expect(overlap(t, r.entry), `${what}: Cards over a tab`).toBe(0);
          if (touch)
            expect(gap(t, r.entry), `${what}: Cards 8 px from a tab`).toBeGreaterThanOrEqual(7.5);
        }
        if (touch) expect(r.entry.h, `${what}: Cards is 44 px tall`).toBeGreaterThanOrEqual(43.5);
      }
    });

    test(`the Paused chip clears Cards, the tabs and the index's top row, in a fight: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await openMenuInFight(page, SAVES.fresh, width, height);
      const chipVsRow = async (what: string, rows: string[]): Promise<void> => {
        const r = await page.evaluate((sels) => {
          const box = (e: Element) => {
            const b = e.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
          };
          return {
            chip: box(document.querySelector('.menu-scrim .menu-chip')!),
            dialog: box(document.querySelector('.menu-scrim .menu')!),
            rows: sels.flatMap((s) =>
              [...document.querySelectorAll(s)]
                .filter((e) => e.getClientRects().length > 0)
                .map((e) => ({ s, b: box(e) })),
            ),
          };
        }, rows);
        expect(r.rows.length, `${what}: something to clear`).toBeGreaterThan(0);
        expect(inside(r.chip, r.dialog), `${what}: the chip ${fmt(r.chip)} inside the Menu`).toBe(
          true,
        );
        for (const x of r.rows)
          expect(
            overlap(r.chip, x.b),
            `${what}: the chip ${fmt(r.chip)} over ${x.s} ${fmt(x.b)}`,
          ).toBeLessThanOrEqual(0.5);
      };
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        await chipVsRow(`${name}${forced ? ' (wide fonts)' : ''} tabs`, ['.menu-scrim .menu-tab']);
      }
      await page.locator('.menu-cards-open').click();
      await expect(page.locator('.card-index')).toBeVisible();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        await chipVsRow(`${name}${forced ? ' (wide fonts)' : ''} index`, [
          '.card-index-back',
          '.card-index-head',
          '.card-index-filter-button',
        ]);
      }
    });

    for (const save of ['fresh', 'late'] as const) {
      test(`the index at rest and scrolled, ${save} save: ${name} ${width}x${height}`, async ({
        page,
      }) => {
        await openIndex(page, SAVES[save], width, height);
        for (const forced of [false, true]) {
          if (forced) await stress(page);
          const what = `${name} ${save}${forced ? ' (wide fonts)' : ''}`;
          await page.locator('.card-index-list').evaluate((l) => (l.scrollTop = 0));
          const r = await page.evaluate(look);
          expect(r.headText).toBe(
            save === 'fresh'
              ? `Cards · ${TOTAL - FRESH_LOCKED}/${TOTAL} unlocked`
              : `Cards · ${TOTAL}/${TOTAL} unlocked`,
          );
          expect(r.cards.filter((c) => c.state === 'locked').length).toBe(
            save === 'fresh' ? FRESH_LOCKED : 0,
          );
          checkTop(r, touch, what);
          checkCards(r, what);
          // Desktop and iPad: the Menu grows while the index shows, to three columns; the phone shell keeps its sheet.
          const phoneShell = touch && height <= 540;
          if (!phoneShell)
            expect(
              new Set(r.cards.map((c) => Math.round(c.box.x))).size,
              `${what}: three columns`,
            ).toBe(3);
          // Only the list scrolls: to its end, Back, the heading and the filter stay put, the Menu has
          // not moved, and the last card is whole inside the list.
          await page.locator('.card-index-list').evaluate((l) => (l.scrollTop = l.scrollHeight));
          const end = await page.evaluate(look);
          expect(end.listMax, `${what}: the list has more than it shows`).toBeGreaterThan(0);
          expect(end.listTop, `${what}: the list is at its end`).toBeGreaterThanOrEqual(
            end.listMax - 1,
          );
          for (const k of ['back', 'head', 'filter', 'list'] as const)
            expect(end[k].y, `${what}: ${k} stays in place at the end`).toBeCloseTo(r[k].y, 0);
          const last = end.cards.at(-1)!;
          expect(
            inside(last.box, end.list),
            `${what}: the last card ${fmt(last.box)} is whole inside the list ${fmt(end.list)}`,
          ).toBe(true);
          checkTop(end, touch, `${what} scrolled to the end`);
        }
      });
    }

    test(`the filter, Back and Esc: ${name} ${width}x${height}`, async ({ page }) => {
      await openIndex(page, SAVES.fresh, width, height);
      const cards = page.locator('.card-index-card');
      const button = (f: string) => page.locator(`.card-index-filter-button[data-filter="${f}"]`);
      await button('locked').click();
      await expect(cards).toHaveCount(FRESH_LOCKED);
      await expect(page.locator('.card-index-card[data-state="unlocked"]')).toHaveCount(0);
      await expect(button('locked')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.card-index-head')).toHaveText(
        `Cards · ${TOTAL - FRESH_LOCKED}/${TOTAL} unlocked`,
      );
      // A locked card says how to unlock it, in words, whole in its card.
      await expect(page.locator('[data-card="cauterise"] .card-index-unlock')).toHaveText(
        'Unlock Nightmare (beat Horde 50 on Normal), then beat Horde 20 on Nightmare',
      );
      await expect(page.locator('[data-card="hollow-points"] .card-index-unlock')).toHaveText(
        'Beat Horde 10 to unlock',
      );
      // An ammo card a fight can already offer is unlocked, the way to start with it a muted line.
      await button('unlocked').click();
      await expect(page.locator('[data-card="toxin-rounds"] .card-index-start')).toHaveText(
        'Research Toxin Rounds to take it as a starting pick',
      );
      await expect(cards).toHaveCount(TOTAL - FRESH_LOCKED);
      await expect(page.locator('.card-index-card[data-state="locked"]')).toHaveCount(0);
      await button('all').click();
      await expect(cards).toHaveCount(TOTAL);
      // Back: the Menu's tabs return, the Cards entry holds focus.
      await page.locator('.card-index-back').click();
      await expect(page.locator('.card-index')).toBeHidden();
      await expect(page.locator('.menu-scrim .menu')).toBeVisible();
      await expect(page.locator('.menu-cards-open')).toBeFocused();
      // Esc: in the index it goes back; in the Menu it closes the Menu.
      await page.locator('.menu-cards-open').click();
      await expect(page.locator('.card-index')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.card-index')).toBeHidden();
      await expect(page.locator('.menu-scrim .menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.menu-scrim .menu')).toBeHidden();
    });

    test(`the Locked filter on a late save says so: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await openIndex(page, SAVES.late, width, height);
      await page.locator('.card-index-filter-button[data-filter="locked"]').click();
      await expect(page.locator('.card-index-card')).toHaveCount(0);
      await expect(page.locator('.card-index-empty')).toHaveText('Every card is unlocked.');
    });
  });
}
