/// <reference types="node" />
// ID-334: Card Block's picker, in the Research window's Logistics tab. Layout goal at desktop 16:10, 16:9,
// 21:9, iPad and phone sizes, also under wider (Linux, CI) fonts, which a second pass forces (Verdana,
// 0.03em letter-spacing): the node sits on the Ban row's third column, the Choose cards button and the
// picker (heading with its count, Done, the rule lines and all 34 chips of the largest pool) are whole, inside
// the window and the screen, clear of each other; the grid scrolls inside the picker so every chip can be
// reached; a chip's words stay inside it; on a touch screen chips, Done and Choose cards are at least 44 px
// tall and chips at least 8 px apart. Real Chromium, muted, from a seeded save. No scrollHeight checks
// (Linux fonts differ, ID-285): boxes and Range rects only.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { UPGRADES } from '../src/core/cards.ts';
import { TECH_IDS } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { BLOCK_POOL, SQUAD_CARDS } from '../src/core/hordeonly.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, gap, inside, openIntro, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number, boolean][] = [
  ['desktop 16:10', 1440, 900, false],
  ['desktop 16:9', 1920, 1080, false],
  ['desktop 21:9', 2560, 1080, false],
  ['desktop short window', 1280, 480, false],
  ['iPad landscape', 1024, 768, true],
  ['iPad portrait', 768, 1024, true],
  ['phone landscape 862', 862, 303, true],
  ['phone landscape 915', 915, 412, true],
  ['phone landscape 667', 667, 375, true],
  ['phone landscape 568', 568, 320, true],
];

const NOW = 1_800_000_000_000;
/** The largest pool: Hell played with every mode and boss card open and all three Tier 4 cards researched. */
const LARGEST = 33;
/**
 * Six cards blocked (a repeatable one, the starting card and four more: the longest set of lines), the
 * largest pool, the node researched; every node researched so the three Tier 4 cards are in the pool.
 */
const BLOCKED = [
  SQUAD_CARDS.find((id) => UPGRADES[id].levels === null)!,
  'incendiary-rounds' as const,
  ...SQUAD_CARDS.filter((id) => UPGRADES[id].levels !== null && id !== 'incendiary-rounds').slice(
    0,
    4,
  ),
];

function camp(blocks: readonly string[]): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 51,
    modes: { nightmare: 51, hell: 31 },
    mode: 'hell',
    stock: { ...g.stock, scrap: 5000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    tech: [...TECH_IDS],
    kit: { ammo: 'incendiary-rounds' },
    ...(blocks.length > 0
      ? { cardBlock: [...BLOCK_POOL].filter((id) => blocks.includes(id)) }
      : {}),
  };
}
const SAVE = encodeSave(camp(BLOCKED), NOW);
/** Tier I only (ID-345): Card Block II and III not researched, the cap 2, two cards blocked. */
const TIER1 = encodeSave(
  {
    ...camp(BLOCKED.slice(0, 2)),
    tech: TECH_IDS.filter((id) => id !== 'card-block' && id !== 'card-block-2'),
  },
  NOW,
);
const back1 = decodeSave(TIER1);
if (!back1 || back1.game.cardBlock?.length !== 2 || back1.game.tech?.includes('card-block'))
  throw new Error('tier I save rejected');
// A save the reader rejects would make the page start a new game: fail here instead.
const back = decodeSave(SAVE);
if (!back || back.game.cardBlock?.length !== 6 || back.game.tech?.length !== TECH_IDS.length)
  throw new Error(`save rejected: ${back?.game.cardBlock} ${back?.game.tech?.length}`);

async function stress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** Opens Research on Logistics with Card Block selected, muted, from the seeded camp, pictures loaded. */
async function openNode(
  page: Page,
  width: number,
  height: number,
  save: string = SAVE,
  node = 'card-block',
): Promise<void> {
  await page.addInitScript((raw) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.save', raw);
  }, save);
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('button', { name: /^Start (Normal|Nightmare|Hell) \d+$/ }),
  ).toBeVisible();
  await page.locator('.research-button').click();
  await page.locator('#camp-tab-logistics').click();
  await expect(page.locator('#camp-panel-logistics')).toBeVisible();
  await page.locator(`#camp-panel-logistics [data-id="${node}"]`).click();
}

/** Every picture on show has loaded: an image with no size has nothing to measure. */
async function picturesLoaded(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const imgs = [
          ...document.querySelectorAll<HTMLImageElement>('.research-body:not([hidden]) img'),
        ];
        return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
      }),
    )
    .toBe(true);
}

interface Look {
  dialog: Box;
  screen: { w: number; h: number };
  head: Box;
  headText: string;
  done: Box;
  rules: Box;
  rulesText: string;
  /** The conditional warnings' line (none while no warning applies), its words and its colour. */
  warn: Box | null;
  warnText: string;
  warnColour: string;
  nameColour: string;
  /** Text lines the rules and the warnings take. */
  lines: number;
  /** How far the body (it must stay put) and the grid are scrolled. */
  bodyTop: number;
  gridTop: number;
  gridMax: number;
  grid: Box;
  chips: { card: string; box: Box; words: Box[]; pressed: string | null }[];
}

/** One pass over the open picker: boxes (screen rects) and each chip's word rects. */
const look = (): Look => {
  const box = (e: Element): Box => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const q = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
  const pane = q('#camp-panel-logistics');
  const warnEl = document.querySelector<HTMLElement>('.research-block-warn');
  const linesOf = (e: Element | null): number => {
    if (!e) return 0;
    const range = document.createRange();
    range.selectNodeContents(e);
    const ys = new Set(
      [...range.getClientRects()].filter((w) => w.width > 0).map((w) => Math.round(w.y / 3)),
    );
    return ys.size;
  };
  const gridEl = q('.research-block-grid');
  return {
    dialog: box(pane.closest('.camp-dialog')!),
    screen: { w: window.innerWidth, h: window.innerHeight },
    head: box(q('.research-block-head')),
    headText: q('.research-block-head').textContent!,
    done: box(q('.research-block-done')),
    rules: box(q('.research-block-rules')),
    rulesText: q('.research-block-rules').textContent!,
    warn: warnEl ? box(warnEl) : null,
    warnText: warnEl?.textContent ?? '',
    warnColour: warnEl ? getComputedStyle(warnEl).color : '',
    nameColour: getComputedStyle(q('.research-block-name')).color,
    lines: linesOf(q('.research-block-notes')),
    bodyTop: q('.research-body:not([hidden])').scrollTop,
    gridTop: gridEl.scrollTop,
    gridMax: gridEl.scrollHeight - gridEl.clientHeight,
    grid: box(gridEl),
    chips: [...document.querySelectorAll<HTMLElement>('.research-block-chip')].map((c) => {
      const range = document.createRange();
      range.selectNodeContents(c.querySelector('.research-block-words')!);
      return {
        card: c.dataset.card!,
        box: box(c),
        words: [...range.getClientRects()]
          .filter((w) => w.width > 0)
          .map((w) => ({ x: w.x, y: w.y, w: w.width, h: w.height })),
        pressed: c.getAttribute('aria-pressed'),
      };
    }),
  };
};

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** What the picker must be at rest (nothing scrolled): whole, on screen, clear. */
function checkTop(r: Look, touch: boolean, what: string): void {
  const screen: Box = { x: 0, y: 0, w: r.screen.w, h: r.screen.h };
  for (const [name, b] of [
    ['heading', r.head],
    ['Done', r.done],
    ['rules', r.rules],
  ] as const) {
    expect(b.w, `${what}: ${name} has a width`).toBeGreaterThan(0);
    expect(
      inside(b, r.dialog),
      `${what}: ${name} ${fmt(b)} inside the window ${fmt(r.dialog)}`,
    ).toBe(true);
    expect(inside(b, screen), `${what}: ${name} ${fmt(b)} on screen`).toBe(true);
  }
  expect(r.dialog.y + r.dialog.h, `${what}: the window fits the screen`).toBeLessThanOrEqual(
    r.screen.h + 0.5,
  );
  expect(overlap(r.head, r.done), `${what}: heading and Done overlap`).toBeLessThanOrEqual(0.5);
  expect(overlap(r.done, r.rules), `${what}: Done and rules overlap`).toBeLessThanOrEqual(0.5);
  expect(overlap(r.head, r.rules), `${what}: heading and rules overlap`).toBeLessThanOrEqual(0.5);
  expect(r.rules.y, `${what}: the rules are under the heading`).toBeGreaterThanOrEqual(
    r.head.y + r.head.h - 0.5,
  );
  expect(r.grid.y, `${what}: the grid is under the rules`).toBeGreaterThanOrEqual(
    r.rules.y + r.rules.h - 0.5,
  );
  if (r.warn) {
    expect(inside(r.warn, r.dialog), `${what}: the warnings inside the window`).toBe(true);
    // Not above the rules (on a phone they run on from the rule line's end, so they may share its last line).
    expect(r.warn.y, `${what}: the warnings are not above the rules`).toBeGreaterThanOrEqual(
      r.rules.y - 0.5,
    );
    expect(r.grid.y, `${what}: the grid is under the warnings`).toBeGreaterThanOrEqual(
      r.warn.y + r.warn.h - 0.5,
    );
  }
  expect(inside(r.grid, r.dialog), `${what}: the grid inside the window`).toBe(true);
  // One chip row at least is on show, so the list is usable.
  expect(r.grid.h, `${what}: the grid shows a chip row`).toBeGreaterThanOrEqual(touch ? 44 : 32);
  if (touch) expect(r.done.h, `${what}: Done is 44 px tall`).toBeGreaterThanOrEqual(43.5);
}

/** Every chip: its words inside it, none over another, the touch sizes and gaps. */
function checkChips(r: Look, touch: boolean, what: string): void {
  expect(r.chips.length, `${what}: every card of the largest pool`).toBe(LARGEST);
  for (const c of r.chips) {
    expect(c.box.w, `${what}: ${c.card} has a width`).toBeGreaterThan(0);
    // Across: inside the grid (the grid never scrolls sideways).
    expect(c.box.x, `${what}: ${c.card} inside the grid (left)`).toBeGreaterThanOrEqual(
      r.grid.x - 0.5,
    );
    expect(c.box.x + c.box.w, `${what}: ${c.card} inside the grid (right)`).toBeLessThanOrEqual(
      r.grid.x + r.grid.w + 0.5,
    );
    for (const w of c.words) {
      expect(
        inside(w, c.box),
        `${what}: ${c.card} words ${fmt(w)} inside the chip ${fmt(c.box)}`,
      ).toBe(true);
    }
    if (touch) expect(c.box.h, `${what}: ${c.card} is 44 px tall`).toBeGreaterThanOrEqual(43.5);
  }
  // Pairs: none overlaps; on touch, 8 px apart (the neighbours: pairs closer than a chip's size).
  for (let i = 0; i < r.chips.length; i++)
    for (let j = i + 1; j < r.chips.length; j++) {
      const a = r.chips[i]!;
      const b = r.chips[j]!;
      expect(overlap(a.box, b.box), `${what}: ${a.card} and ${b.card} overlap`).toBeLessThanOrEqual(
        0.5,
      );
      if (touch && gap(a.box, b.box) < 20)
        expect(
          gap(a.box, b.box),
          `${what}: ${a.card} and ${b.card} are 8 px apart`,
        ).toBeGreaterThanOrEqual(7.5);
    }
}

for (const [name, width, height, touch] of SHAPES) {
  // A phone landscape (also in the short desktop window) cannot show the whole pool: the grid must scroll.
  const phone = touch && height <= 412;
  const small = phone || height <= 480;
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });

    test(`the node and its Choose cards button: ${name} ${width}x${height}`, async ({ page }) => {
      await openNode(page, width, height);
      await picturesLoaded(page);
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const r = await page.evaluate(() => {
          const box = (e: Element) => {
            const b = e.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
          };
          const pane = document.querySelector('#camp-panel-logistics')!;
          const id = (s: string) => pane.querySelector(`[data-id="${s}"]`)!;
          const choose = pane.querySelector('.research-choose')!;
          return {
            node: box(id('card-block')),
            ban2: box(id('extra-ban-2')),
            ban1: box(id('extra-ban-1')),
            block1: box(id('card-block-1')),
            block2: box(id('card-block-2')),
            reroll3: box(id('extra-reroll-3')),
            face: id('card-block').querySelector('.research-node-face')!.textContent,
            meta: pane.querySelector('.research-meta')!.textContent,
            needs: pane.querySelector('.research-needs')!.textContent,
            choose: box(choose),
            chooseText: choose.textContent,
            detail: box(pane.querySelector('.research-detail')!),
            dialog: box(pane.closest('.camp-dialog')!),
            screen: { w: window.innerWidth, h: window.innerHeight },
          };
        });
        // The Block row (ID-345), under the Ban row: I, II and III in its three columns, III under Extra Reroll III.
        expect(r.face).toBe('6/6 blocked');
        expect(r.meta).toBe('Tier 3 · Block');
        expect(r.needs).toBe('Needs: ✓ Card Block II');
        expect(r.node.x).toBeCloseTo(r.reroll3.x, 0);
        expect(r.node.y).toBeCloseTo(r.block1.y, 0);
        expect(r.node.y).toBeCloseTo(r.block2.y, 0);
        expect(r.block1.x).toBeLessThan(r.block2.x);
        expect(r.block2.x).toBeLessThan(r.node.x);
        expect(r.node.y, 'the Block row is under the Ban row').toBeGreaterThanOrEqual(
          r.ban1.y + r.ban1.h - 0.5,
        );
        expect(
          r.node.x - (r.block2.x + r.block2.w),
          'Card Block III clear of Card Block II',
        ).toBeGreaterThanOrEqual(0);
        expect(r.chooseText).toBe('Choose cards');
        expect(
          inside(r.choose, r.detail),
          `Choose cards ${fmt(r.choose)} inside the panel ${fmt(r.detail)}`,
        ).toBe(true);
        if (touch) expect(r.choose.h, 'Choose cards is 44 px tall').toBeGreaterThanOrEqual(43.5);
        // On a phone the panel sits under the chart in the scrolling body: the button is reached by a scroll.
        await page.locator('#camp-panel-logistics .research-choose').scrollIntoViewIfNeeded();
        const at = await page.evaluate(() => {
          const b = document
            .querySelector('#camp-panel-logistics .research-choose')!
            .getBoundingClientRect();
          return { top: b.top, bottom: b.bottom };
        });
        expect(at.top, 'Choose cards on screen (top)').toBeGreaterThanOrEqual(-0.5);
        expect(at.bottom, 'Choose cards on screen (bottom)').toBeLessThanOrEqual(r.screen.h + 0.5);
      }
    });

    test(`the picker, every chip and the scroll: ${name} ${width}x${height}`, async ({ page }) => {
      await openNode(page, width, height);
      await page.locator('#camp-panel-logistics .research-choose').scrollIntoViewIfNeeded();
      await page.locator('#camp-panel-logistics .research-choose').click();
      await expect(page.locator('.research-block-chip')).toHaveCount(LARGEST);
      await picturesLoaded(page);
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const what = `${name}${forced ? ' (wide fonts)' : ''}`;
        await page.locator('.research-block-grid').evaluate((g) => (g.scrollTop = 0));
        const r = await page.evaluate(look);
        expect(r.headText).toBe('Blocked cards · 6/6');
        expect(r.rulesText).toContain('Blocked cards are never offered.');
        expect(r.rulesText).toContain('Survivors joining can’t be blocked.');
        expect(r.warnText).toContain(
          'With repeatable cards blocked, late picks can come up empty.',
        );
        expect(r.warnText).toContain('A card you start with stays at Lv 1.');
        // The warnings read in the full text colour, as the chips' names do, not the muted rule line.
        expect(r.warnColour, `${what}: warnings in the text colour`).toBe(r.nameColour);
        expect(
          r.chips
            .filter((c) => c.pressed === 'true')
            .map((c) => c.card)
            .sort(),
        ).toEqual([...BLOCKED].sort());
        checkTop(r, touch, what);
        // A phone gives the chips the room: the rules and the warnings together take two lines at most.
        if (phone)
          expect(r.lines, `${what}: rules and warnings take two lines`).toBeLessThanOrEqual(2);
        const first = r.chips[0]!;
        expect(inside(first.box, r.grid), 'the first chip is on show').toBe(true);
        // Only the grid scrolls: to its end, the heading, rules and Done stay where they were, the body
        // has not moved, and the last chip is whole inside the grid.
        await page.locator('.research-block-grid').evaluate((g) => (g.scrollTop = g.scrollHeight));
        const end = await page.evaluate(look);
        if (small) expect(end.gridTop, `${what}: the grid scrolled`).toBeGreaterThan(0);
        expect(end.gridTop, `${what}: the grid is at its end`).toBeGreaterThanOrEqual(
          end.gridMax - 1,
        );
        expect(end.bodyTop, `${what}: the body did not scroll`).toBe(0);
        for (const k of ['head', 'done', 'rules'] as const)
          expect(end[k].y, `${what}: ${k} stays in place at the end`).toBeCloseTo(r[k].y, 0);
        const lastChip = end.chips.at(-1)!;
        expect(lastChip.box.y, 'the last chip is below the grid top').toBeGreaterThanOrEqual(
          end.grid.y - 0.5,
        );
        expect(
          lastChip.box.y + lastChip.box.h,
          `the last chip ${fmt(lastChip.box)} is whole inside the grid ${fmt(end.grid)}`,
        ).toBeLessThanOrEqual(end.grid.y + end.grid.h + 0.5);
        expect(end.grid.y + end.grid.h).toBeLessThanOrEqual(end.screen.h + 0.5);
        checkTop(end, touch, `${what} scrolled to the end`);
        // The chips are checked at rest (the grid at its top), whole.
        await page.locator('.research-block-grid').evaluate((g) => (g.scrollTop = 0));
        checkChips(await page.evaluate(look), touch, what);
      }
    });

    test(`a tap blocks and unblocks, the seventh is refused in words, Done goes back: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await openNode(page, width, height);
      await page.locator('#camp-panel-logistics .research-choose').click();
      await expect(page.locator('.research-block-chip')).toHaveCount(LARGEST);
      const head = page.locator('.research-block-head');
      const blockedCard = BLOCKED[2]!;
      // Unblock one: 5/6, the chip is not pressed, and the order does not move.
      const before = await page
        .locator('.research-block-chip')
        .evaluateAll((cs) => cs.map((c) => (c as HTMLElement).dataset.card));
      const chip = page.locator(`.research-block-chip[data-card="${blockedCard}"]`);
      await chip.scrollIntoViewIfNeeded();
      await chip.click();
      await expect(head).toHaveText('Blocked cards · 5/6');
      await expect(chip).toHaveAttribute('aria-pressed', 'false');
      const after = await page
        .locator('.research-block-chip')
        .evaluateAll((cs) => cs.map((c) => (c as HTMLElement).dataset.card));
      expect(after).toEqual(before);
      // Block it again, then a seventh: refused, with the sentence on show and the list unchanged.
      await chip.click();
      await expect(head).toHaveText('Blocked cards · 6/6');
      const other = page.locator('.research-block-chip[aria-pressed="false"]').first();
      await other.scrollIntoViewIfNeeded();
      await other.click();
      await expect(head).toHaveText('Blocked cards · 6/6');
      const status = page.locator('.camp-dialog .research-status:visible');
      await expect(status).toHaveText('6 cards blocked. Unblock one first.');
      const s = await status.evaluate((e) => {
        const b = e.getBoundingClientRect();
        const d = e.closest('.camp-dialog')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(e);
        const words = [...range.getClientRects()].filter((w) => w.width > 0);
        return {
          inDialog:
            b.left >= d.left - 0.5 && b.right <= d.right + 0.5 && b.bottom <= d.bottom + 0.5,
          wordsIn: words.every((w) => w.left >= b.left - 0.5 && w.right <= b.right + 0.5),
          onScreen: b.bottom <= window.innerHeight + 0.5 && b.top >= -0.5,
        };
      });
      expect(s.inDialog, 'the refusal is inside the window').toBe(true);
      expect(s.wordsIn, 'the refusal is whole, not clipped').toBe(true);
      expect(s.onScreen, 'the refusal is on screen').toBe(true);
      // Done: back to the chart, the face counting the list.
      await page.locator('.research-block-done').click();
      await expect(page.locator('#camp-panel-logistics .research-block-pane')).toBeHidden();
      await expect(
        page.locator('#camp-panel-logistics [data-id="card-block"] .research-node-face'),
      ).toHaveText('6/6 blocked');
      await expect(page.locator('#camp-panel-logistics .research-choose')).toBeFocused();
    });

    test(`tier I: the cap is 2, the third is refused in words naming Card Block II: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await openNode(page, width, height, TIER1, 'card-block-1');
      await expect(
        page.locator('#camp-panel-logistics [data-id="card-block-1"] .research-node-face'),
      ).toHaveText('2/2 blocked');
      await page.locator('#camp-panel-logistics .research-choose').scrollIntoViewIfNeeded();
      await page.locator('#camp-panel-logistics .research-choose').click();
      await expect(page.locator('.research-block-chip')).toHaveCount(LARGEST);
      await expect(page.locator('.research-block-head')).toHaveText('Blocked cards · 2/2');
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        checkTop(
          await page.evaluate(look),
          touch,
          `tier I ${name}${forced ? ' (wide fonts)' : ''}`,
        );
      }
      const other = page.locator('.research-block-chip[aria-pressed="false"]').first();
      await other.scrollIntoViewIfNeeded();
      await other.click();
      await expect(page.locator('.research-block-head')).toHaveText('Blocked cards · 2/2');
      const status = page.locator('.camp-dialog .research-status:visible');
      await expect(status).toHaveText('2 cards blocked. Research Card Block II to block more.');
      const s = await status.evaluate((e) => {
        const b = e.getBoundingClientRect();
        const d = e.closest('.camp-dialog')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(e);
        const words = [...range.getClientRects()].filter((w) => w.width > 0);
        return {
          inDialog:
            b.left >= d.left - 0.5 && b.right <= d.right + 0.5 && b.bottom <= d.bottom + 0.5,
          wordsIn: words.every((w) => w.left >= b.left - 0.5 && w.right <= b.right + 0.5),
          onScreen: b.bottom <= window.innerHeight + 0.5 && b.top >= -0.5,
        };
      });
      expect(s.inDialog, 'the refusal is inside the window').toBe(true);
      expect(s.wordsIn, 'the refusal is whole, not clipped').toBe(true);
      expect(s.onScreen, 'the refusal is on screen').toBe(true);
    });

    test(`a folded Card pick group hides the Block row, the group row is whole: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await openNode(page, width, height);
      const group = page.locator('#camp-panel-logistics .research-group[data-group="card-pick"]');
      await group.scrollIntoViewIfNeeded();
      await group.click();
      await expect(group).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#camp-panel-logistics [data-id="card-block"]')).toBeHidden();
      await expect(group).toBeFocused();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const r = await group.evaluate((e) => {
          const b = e.getBoundingClientRect();
          const d = e.closest('.camp-dialog')!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(e);
          const words = [...range.getClientRects()].filter((w) => w.width > 0);
          return {
            inDialog: b.left >= d.left - 0.5 && b.right <= d.right + 0.5,
            wordsIn: words.every(
              (w) =>
                w.left >= b.left - 0.5 &&
                w.right <= b.right + 0.5 &&
                w.top >= b.top - 0.5 &&
                w.bottom <= b.bottom + 0.5,
            ),
            h: b.height,
            text: e.textContent,
          };
        });
        expect(r.inDialog, 'the folded row is inside the window').toBe(true);
        expect(r.wordsIn, 'the folded row words are inside it').toBe(true);
        expect(r.text).toMatch(/Card pick · \d+\/\d+/);
        if (phone) expect(r.h, 'the folded row is 44 px tall').toBeGreaterThanOrEqual(43.5);
      }
    });
  });
}
