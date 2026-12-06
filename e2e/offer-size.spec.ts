/// <reference types="node" />
// ID-310: every level-up offer is one size. The cards keep room for the longest words any card
// can show (three lines of effect, a two-line synergy or a one-line swap warning), so two offers
// in one fight, one of one-line cards and one of longer, draw the same card size, and the longest
// words of every card fit that room without growing it or being cut off. Measured in real Chromium
// on the built game, muted, at desktop 16:10, 16:9, 21:9, iPad and the phone sizes.
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { AMMO_CARDS, THROWABLE_CARDS, UPGRADE_IDS } from '../src/core/cards.ts';
import { CARD_MAX_LEVEL } from '../src/core/data.ts';
import { TECH_IDS } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { newHorde } from '../src/core/horde.ts';
import type { HordeState } from '../src/core/hordetypes.ts';
import { setup } from '../src/core/testing.ts';
import {
  ADDON_TEXT,
  addOnHeld,
  addOnName,
  CARD_NAME,
  cardPitch,
  synergyText,
} from '../src/ui/text/cards.ts';
import { encodeSave } from '../src/storage/save.ts';
import { fmt, inside, openIntro, PAGE_STEP, pauseClock, playUntil, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
  // A short desktop window (the short-window rules, the panel may scroll) and a phone upright
  // (the stacked cards).
  ['short window', 1280, 500],
  ['phone portrait', 390, 844],
];
/** Phones in landscape run the phone shell (coarse pointer, at most 540 px tall). */
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 915', 915, 412],
  ['phone landscape 667', 667, 375],
];

/** The fixed clock: its first offer is three one-line cards, its second has two-line ones. */
const NOW = 1_800_000_000_000;
const g0 = newGame('horde');
const CAMP: GameState = {
  ...g0,
  hordeNumber: 3,
  stock: { ...g0.stock, scrap: 20_000 },
  roster: [recruit(1), recruit(2)],
  camp: { ...g0.camp, recruits: 2 },
};

/** A card's words as the offer draws them: the effect (its changing number bold), synergy, warning. */
interface Words {
  title: string;
  pre: string;
  change: string;
  post: string;
  synergy: string | null;
  warning: string | null;
  /** The rarity line when it is not the card's own (an add-on names the held card there, ID-350). */
  kind?: string;
}

/**
 * Every set of words a card can show (deduplicated): each level held, with every node researched or
 * none, with each other card held and with every card held (the synergies and swaps). Lines follow
 * word wrapping, not length, so all of them are tried, not only the longest.
 */
function allWords(): Words[] {
  const out = new Map<string, Words>();
  const bases: HordeState[] = [
    newHorde(1, setup()),
    { ...newHorde(1, setup()), tech: [...TECH_IDS] },
  ];
  const states: HordeState[] = [];
  for (const base of bases) {
    states.push(base);
    for (let lv = 1; lv <= CARD_MAX_LEVEL; lv++) {
      for (const other of UPGRADE_IDS)
        states.push({ ...base, taken: [other], cardLevels: { [other]: lv } });
      states.push({
        ...base,
        taken: [...UPGRADE_IDS],
        cardLevels: Object.fromEntries(UPGRADE_IDS.map((id) => [id, lv])),
      });
    }
  }
  for (const id of UPGRADE_IDS) {
    for (const s of states) {
      const p = cardPitch(s, id);
      const e = p.effect;
      const syn = synergyText(s, id);
      const w: Words = {
        title: CARD_NAME[id],
        pre: e ? e.pre : p.text,
        change: e ? (e.from === null ? e.to : `${e.from} → ${e.to}`) : '',
        post: e ? e.post : '',
        synergy: syn === null ? null : `Synergy — ${syn}`,
        warning: p.replace?.warning ?? null,
      };
      out.set(JSON.stringify(w), w);
    }
  }
  // ID-350: an add-on's words ("Add-on: Shock for your Incendiary"), with and without Oil Bomb held (its synergy).
  for (const slot of [AMMO_CARDS, THROWABLE_CARDS]) {
    for (const heldCard of slot) {
      for (const id of slot.filter((c) => c !== heldCard)) {
        for (const taken of [[heldCard], [heldCard, 'oil-bomb' as const]]) {
          const syn = synergyText({ ...newHorde(1, setup()), taken }, id);
          const w: Words = {
            title: addOnName(id),
            kind: addOnHeld(heldCard),
            pre: ADDON_TEXT[id]!,
            change: '',
            post: '',
            synergy: syn === null ? null : `Synergy — ${syn}`,
            warning: null,
          };
          out.set(JSON.stringify(w), w);
        }
      }
    }
  }
  return [...out.values()];
}

async function open(page: Page, width: number, height: number): Promise<void> {
  await pauseClock(page, NOW);
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(CAMP, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Start Normal 3$/ }).click();
  // 5x (key D), muted already: the level-ups come quickly.
  await page.keyboard.press('d');
}

const cardBoxes = (page: Page): Promise<Box[]> =>
  page.locator('.hud-cards .hud-card').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );

/** The next offer's cards, once dealt and still (two equal readings in a row, the deal done). */
async function offerCards(page: Page): Promise<Box[]> {
  const card = page.locator('.hud-cards .hud-card').first();
  await playUntil(page, () => card.isVisible(), 'the level-up offer');
  let last = '';
  await expect
    .poll(
      async () => {
        await page.clock.runFor(PAGE_STEP);
        const now = JSON.stringify(await cardBoxes(page));
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [250], timeout: 10_000 },
    )
    .toBe(true);
  return cardBoxes(page);
}

/** Every card of an offer one size, inside the offer and the screen; the phone's offer 200 px or less. */
async function laidOut(page: Page, cards: Box[], phone: boolean): Promise<void> {
  const vp = page.viewportSize()!;
  const panel = await page.locator('.hud-cards').boundingBox();
  const p: Box = { x: panel!.x, y: panel!.y, w: panel!.width, h: panel!.height };
  expect(inside(p, { x: 0, y: 0, w: vp.width, h: vp.height }), `offer ${fmt(p)} on screen`).toBe(
    true,
  );
  if (phone) expect(p.h, 'the offer stays 200 px tall or less').toBeLessThanOrEqual(200);
  expect(cards.length).toBe(3);
  for (const c of cards) {
    expect(inside(c, p), `card ${fmt(c)} in the offer ${fmt(p)}`).toBe(true);
    expect(Math.abs(c.w - cards[0]!.w), 'same width').toBeLessThanOrEqual(1);
    expect(Math.abs(c.h - cards[0]!.h), 'same height').toBeLessThanOrEqual(1);
  }
}

/**
 * Each card's longest words written into the offer's first card, one card at a time: the card
 * keeps its size, and no part of it is cut off or spills out. (The game draws these words the
 * same way: text nodes, the changing number in bold.)
 */
async function longestFit(page: Page, size: Box): Promise<void> {
  const misfits = await page
    .locator('.hud-cards .hud-card')
    .first()
    .evaluate(
      (card, { all, h }) => {
        const out: string[] = [];
        const make = (tag: string, cls: string, text: string): HTMLElement => {
          const e = document.createElement(tag);
          e.className = cls;
          e.textContent = text;
          return e;
        };
        const kindLine = card.querySelector('.hud-card-kind')!;
        const kind0 = kindLine.textContent;
        for (const w of all) {
          card.querySelector('.hud-card-title')!.textContent = w.title;
          kindLine.textContent = w.kind ?? kind0;
          const body = card.querySelector('.hud-card-body')!;
          body.replaceChildren(
            w.pre,
            ...(w.change ? [make('strong', 'hud-card-change', w.change)] : []),
            w.post,
          );
          const foot = card.querySelector('.hud-card-foot')!;
          foot.replaceChildren(
            ...(w.synergy ? [make('span', 'hud-card-synergy', w.synergy)] : []),
            ...(w.warning ? [make('span', 'hud-card-warning', w.warning)] : []),
          );
          const r = card.getBoundingClientRect();
          // Cut off: a box that clips holding more than it shows; spilling: a part past the card.
          const clips = (k: Element): boolean => getComputedStyle(k).overflow !== 'visible';
          const bad = [...card.querySelectorAll<HTMLElement>('*')].filter((k) => {
            const kr = k.getBoundingClientRect();
            return (
              kr.width > 0 &&
              ((clips(k) &&
                (k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)) ||
                kr.right > r.right + 1 ||
                kr.bottom > r.bottom + 1)
            );
          });
          if (bad.length > 0)
            out.push(`${w.title}: ${bad.map((k) => k.className).join(', ')} cut off`);
          if (Math.abs(r.height - h) > 1)
            out.push(`${w.title}: card ${r.height.toFixed(1)} px tall, not ${h.toFixed(1)}`);
        }
        return out;
      },
      { all: allWords(), h: size.h },
    );
  expect(misfits, 'the longest words fit the card’s room').toEqual([]);
}

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  test.setTimeout(240_000);
  await open(page, width, height);
  const first = await offerCards(page);
  await laidOut(page, first, phone);
  // Pick the first card; the next offer is dealt (another set of names).
  const titles = (): Promise<string[]> =>
    page.locator('.hud-cards .hud-card-title').allTextContents();
  const before = (await titles()).join('|');
  await page.locator('.hud-cards .hud-card').first().click();
  await playUntil(
    page,
    async () => {
      const now = await titles();
      return now.length === 3 && now.join('|') !== before;
    },
    'the second offer',
  );
  const second = await offerCards(page);
  await laidOut(page, second, phone);
  expect(
    Math.abs(second[0]!.w - first[0]!.w),
    'the second offer’s cards as wide as the first’s',
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(second[0]!.h - first[0]!.h),
    'the second offer’s cards as tall as the first’s',
  ).toBeLessThanOrEqual(1);
  await longestFit(page, second[0]!);
}

for (const [name, width, height] of SHAPES) {
  test(`Level-up offer: every offer one size: ${name} (${width}x${height})`, async ({ page }) => {
    await check(page, width, height, false);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Level-up offer: every offer one size: ${name} (${width}x${height})`, async ({ page }) => {
      await check(page, width, height, true);
    });
  }
});
