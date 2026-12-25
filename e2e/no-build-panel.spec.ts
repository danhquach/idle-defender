/// <reference types="node" />
// ID-375: the full game's build panel, build scene and old world map are gone, and nothing is left
// holding their room. Layout goal, on the start screen and in a fight: the field's canvas fills the
// whole window, the page does not scroll sideways, the Start button is whole on screen, and there is
// no .build-panel, .build-bar or .worldmap element. Real Chromium, muted, the built game from a seeded
// save, at desktop 16:10, 16:9, 21:9, iPad and phone sizes.
import { expect, test, type Page } from '@playwright/test';
import { newGame } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, inside, openIntro, rectOf } from './helpers.ts';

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
  ['phone landscape 667', 667, 375],
];

const RAW = encodeSave(newGame('horde'), 1_800_000_000_000);
// A save the reader rejects would start a new game and test nothing: fail here instead.
if (!decodeSave(RAW)) throw new Error('save rejected');

const START = '.hud-result .hud-start-row > .hud-button';

/** The field fills the window, nothing scrolls sideways and no removed screen is on the page. */
async function fieldOnly(page: Page, width: number, height: number, when: string): Promise<void> {
  const canvas = await rectOf(page, 'canvas.view:not(.view-under)');
  expect(canvas, `${when}: canvas ${fmt(canvas)}`).toEqual({ x: 0, y: 0, w: width, h: height });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth, `${when}: page width`).toBeLessThanOrEqual(width);
  await expect(page.locator('.build-panel, .build-bar, .worldmap'), when).toHaveCount(0);
}

async function check(page: Page, width: number, height: number): Promise<void> {
  await page.addInitScript((raw) => localStorage.setItem('idle-defender.save', raw), RAW);
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator(START)).toBeVisible();
  await fieldOnly(page, width, height, 'start screen');
  const start = await rectOf(page, START);
  expect(inside(start, { x: 0, y: 0, w: width, h: height }), `Start ${fmt(start)}`).toBe(true);
  await page.locator(START).click();
  await expect(page.locator('.hud-result')).toBeHidden();
  await fieldOnly(page, width, height, 'fight');
}

for (const [name, width, height] of SHAPES) {
  test(`no build panel: ${name} ${width}x${height}`, async ({ page }) => {
    await check(page, width, height);
  });
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`no build panel: ${name} ${width}x${height}`, async ({ page }) => {
      await check(page, width, height);
    });
  }
});
