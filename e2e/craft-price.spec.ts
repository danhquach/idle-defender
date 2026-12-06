/// <reference types="node" />
// ID-315: Bargain Crafting on the Craft tab. The Craft button shows the Scrap a craft takes with the
// full price struck through beside it, the salvage button shows what a blueprint pays, and nothing
// is cut off or overlapping, at desktop 16:10, 16:9, 21:9, iPad (landscape and portrait) and phone
// sizes. Real Chromium measures the built game, muted, from a seeded save. Rect checks only
// (Linux fonts differ from macOS, see ID-285).
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { BLUEPRINT_GUNS, withBlueprint } from '../src/core/craft.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { encodeSave } from '../src/storage/save.ts';
import { fmt, inside, intersect, openIntro, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
/** Phones in landscape run the phone shell (coarse pointer, at most 540 px tall). */
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 915', 915, 412],
  ['phone landscape 667', 667, 375],
  ['phone landscape 640', 640, 360],
  ['phone landscape 568', 568, 320],
];

const NOW = 1_800_000_000_000;
/** A camp between hordes with two blueprints, 1,000 Scrap and `tech`. */
function camp(tech: TechId[]): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    stock: { ...g.stock, scrap: 1000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    craft: withBlueprint(withBlueprint(undefined, BLUEPRINT_GUNS[0]!), BLUEPRINT_GUNS[0]!),
    ...(tech.length > 0 ? { tech } : {}),
  };
}

/** What each case pays: the cheapest and dearest craft, and a salvaged blueprint (the design's numbers). */
interface Case {
  name: string;
  tech: TechId[];
  low: number;
  high: number;
  salvage: number;
}
const CASES: readonly Case[] = [
  { name: 'none', tech: [], low: 20, high: 220, salvage: 5 },
  { name: 'Bargain Crafting I', tech: ['bargain-crafting-1'], low: 17, high: 187, salvage: 7 },
  {
    name: 'Bargain Crafting II',
    tech: ['bargain-crafting-1', 'bargain-crafting-2'],
    low: 14,
    high: 154,
    salvage: 10,
  },
];

async function openCraft(
  page: Page,
  game: GameState,
  width: number,
  height: number,
): Promise<void> {
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(game, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
  await page.locator('.inv-button').click();
  await page.locator('#camp-tab-craft').click();
  await expect(page.locator('#camp-panel-craft .craft-go')).toBeVisible();
}

const box = async (page: Page, selector: string): Promise<Box> => {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

/** The Craft button reads "Craft · <cost> Scrap" with <full> struck through, clear of the words and inside the dialog. */
async function checkButton(page: Page, cost: number, full: number | null): Promise<void> {
  const go = page.locator('#camp-panel-craft .craft-go');
  const label = `Craft · ${cost} Scrap`;
  if (full === null) {
    await expect(go).toHaveText(label);
    await expect(go.locator('.craft-was')).toHaveCount(0);
  } else {
    await expect(go).toHaveText(`${label} ${full}`);
    await expect(go.locator('.craft-was')).toHaveText(String(full));
    await expect(go.locator('.craft-was')).toHaveCSS('text-decoration-line', 'line-through');
  }
  // The body scrolls on a short screen (the phone): the buttons are measured where they are scrolled to.
  await go.scrollIntoViewIfNeeded();
  await page.locator('#camp-panel-craft .craft-salvage').scrollIntoViewIfNeeded();
  const dialog = await box(page, '#camp-panel-craft');
  const button = await box(page, '#camp-panel-craft .craft-go');
  const salvage = await box(page, '#camp-panel-craft .craft-salvage');
  expect(inside(button, dialog), `Craft ${fmt(button)} in ${fmt(dialog)}`).toBe(true);
  expect(inside(salvage, dialog), `Salvage ${fmt(salvage)} in ${fmt(dialog)}`).toBe(true);
  const i = intersect(button, salvage);
  expect(i.w * i.h, 'Craft and Salvage do not overlap').toBe(0);
  if (full !== null) {
    const parts = await page.evaluate(() => {
      const b = document.querySelector('#camp-panel-craft .craft-go')!;
      const s = b.querySelector('.craft-was')!.getBoundingClientRect();
      const r = document.createRange();
      r.selectNodeContents(b.firstChild!);
      const t = [...r.getClientRects()].map((x) => ({
        x: x.x,
        right: x.right,
        y: x.y,
        bottom: x.bottom,
      }));
      const bb = b.getBoundingClientRect();
      return {
        strike: { x: s.x, right: s.right, y: s.y, bottom: s.bottom },
        words: t,
        button: { x: bb.x, right: bb.right, y: bb.y, bottom: bb.bottom },
      };
    });
    expect(parts.strike.x, 'the price struck through is inside the button').toBeGreaterThanOrEqual(
      parts.button.x - 0.5,
    );
    expect(parts.strike.right).toBeLessThanOrEqual(parts.button.right + 0.5);
    expect(parts.strike.bottom).toBeLessThanOrEqual(parts.button.bottom + 0.5);
    for (const w of parts.words) {
      expect(w.x).toBeGreaterThanOrEqual(parts.button.x - 0.5);
      expect(w.right).toBeLessThanOrEqual(parts.button.right + 0.5);
      // Beside the words (same line, to their right) or on the line below them: never on top.
      const beside = parts.strike.x >= w.right - 0.5;
      const below = parts.strike.y >= w.bottom - 0.5;
      expect(beside || below, 'the struck price does not cover the words').toBe(true);
    }
  }
}

async function check(page: Page, width: number, height: number, c: Case): Promise<void> {
  await openCraft(page, camp(c.tech), width, height);
  const struck = c.tech.length > 0;
  // The slider's ends are the amounts, whatever the research (the odds read the amount).
  await expect(page.locator('#camp-panel-craft .craft-ends')).toHaveText('20220');
  await checkButton(page, c.low, struck ? 20 : null);
  await page.locator('#camp-panel-craft .craft-range').fill('220');
  await expect(page.locator('#camp-panel-craft .craft-amount')).toHaveText(
    struck ? `220 Scrap · pays ${c.high}` : '220 Scrap',
  );
  await checkButton(page, c.high, struck ? 220 : null);
  await expect(page.locator('#camp-panel-craft .craft-salvage')).toHaveText(
    `Salvage for ${c.salvage} Scrap`,
  );
}

for (const [name, width, height] of SHAPES) {
  test(`Bargain Crafting price on the Craft button, ${name} ${width}x${height}`, async ({
    page,
  }) => {
    await check(page, width, height, CASES[2]!);
  });
}

for (const c of CASES) {
  test(`Bargain Crafting price, ${c.name}, desktop 16:10`, async ({ page }) => {
    await check(page, 1440, 900, c);
  });
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Bargain Crafting price on the Craft button, ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await check(page, width, height, CASES[2]!);
    });
  }
});
