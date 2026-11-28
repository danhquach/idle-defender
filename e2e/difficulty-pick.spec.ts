/// <reference types="node" />
// ID-299: the difficulty switch is one select at the head of the Skills / Start column, not three
// buttons in the next horde's card. At every size it sits above the skills and Start, inside the
// panel and clear of the card; the card starts with "Next horde"; no wide empty band is left over
// Start; on the phone shell the select is a 44 px box. Choosing a mode switches to it. Measured in
// real Chromium on the built game, muted, from seeded saves: Normal 51 (Hell locked) and the
// tallest card, Hell 15 (a themed horde with its traits and Fit hints).
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, inside, intersect, openIntro, rectOf, type Box } from './helpers.ts';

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
];

const NOW = 1_800_000_000_000;
/** Normal 51 next: Nightmare open, Hell locked. */
function camp(extra: Partial<GameState> = {}): GameState {
  const g = newGame('horde');
  const roster = Array.from({ length: 6 }, (_, i) => recruit(i + 1));
  return { ...g, hordeNumber: 51, roster, camp: { ...g.camp, recruits: 6 }, ...extra };
}
const CAMP = camp();
/** Hell 15 next: the Bloat Tide theme, traits and Fit hints, the next horde's tallest card. */
const HELL = camp({ mode: 'hell', modes: { nightmare: 60, hell: 15 } });

async function open(page: Page, width: number, height: number, game = HELL): Promise<void> {
  // Seeded once: the page saves over it on unload, so a reload must not seed it again.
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
  const start = game === HELL ? /^Start Hell 15$/ : /^Start Normal 51$/;
  await expect(page.getByRole('button', { name: start })).toBeVisible();
}

const area = (a: Box, b: Box): number => intersect(a, b).w * intersect(a, b).h;

test('the seeded camps are valid saves', () => {
  expect(decodeSave(encodeSave(CAMP, NOW))!.game.hordeNumber).toBe(51);
  expect(decodeSave(encodeSave(HELL, NOW))!.game.modes).toEqual({ nightmare: 60, hell: 15 });
});

/** The select's place in the foot; returns its box. */
async function laidOut(page: Page): Promise<Box> {
  const select = page.locator('#hud-mode-select');
  await expect(select).toBeVisible();
  await expect(page.locator('.hud-debrief .hud-mode')).toHaveCount(0);
  const box = await rectOf(page, '#hud-mode-select');
  const panel = await rectOf(page, '.hud-debrief');
  const row = await rectOf(page, '.hud-debrief .hud-start-row');
  const card = await rectOf(page, '.hud-debrief .hud-horde-pick');
  const skills = await rectOf(page, '.hud-debrief .hud-skill-pick');
  const start = await rectOf(page, '.hud-debrief .hud-start-row > .hud-button');
  expect(inside(box, panel), `${fmt(box)} in panel ${fmt(panel)}`).toBe(true);
  expect(inside(box, row), `${fmt(box)} in the start column ${fmt(row)}`).toBe(true);
  expect(inside(start, panel), `Start ${fmt(start)} in panel`).toBe(true);
  expect(area(box, card), `clear of the card ${fmt(card)}`).toBe(0);
  // Above the skills, which are above Start.
  expect(box.y + box.h).toBeLessThanOrEqual(skills.y + 0.5);
  expect(skills.y + skills.h).toBeLessThanOrEqual(start.y + 0.5);
  expect(box.w, 'wide enough to read "Nightmare"').toBeGreaterThanOrEqual(120);
  // The card starts with its own label, the switch gone from it.
  expect(await page.locator('.hud-debrief .hud-horde-pick > :first-child').textContent()).toBe(
    'Next horde',
  );
  // The column is not left with a wide empty band over Start (the ticket's complaint): beside
  // Hell 15's card it was 237 px with the switch in the card, about 126 px with it here.
  const band = start.y - (skills.y + skills.h);
  expect(band, `band over Start: ${band.toFixed(0)} px`).toBeLessThanOrEqual(140);
  return box;
}

for (const [name, width, height] of SHAPES) {
  test(`difficulty: a select over the skills and Start: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await open(page, width, height);
    await laidOut(page);
    await expect(page.locator('label[for="hud-mode-select"]')).toBeVisible();
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`difficulty: a 44 px select over the skills and Start: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await open(page, width, height);
      const box = await laidOut(page);
      expect(box.h).toBeGreaterThanOrEqual(44);
      // Its label is read out only here (like the Skills'), still there and tied to the select.
      const label = page.locator('label[for="hud-mode-select"]');
      await expect(label).toBeAttached();
      await expect(label).toHaveText('Difficulty');
      await expect(page.getByLabel('Difficulty')).toHaveId('hud-mode-select');
      // The phone's one-line note under the old buttons is gone.
      await expect(page.locator('.hud-mode-note')).toHaveCount(0);
    });
  }
});

test('choosing Nightmare switches to its start screen; Hell is locked', async ({ page }) => {
  await open(page, 1440, 900, CAMP);
  const select = page.locator('#hud-mode-select');
  await expect(select.locator('option[value="hell"]')).toBeDisabled();
  await select.selectOption('nightmare');
  await expect(page.getByRole('button', { name: /^Start Nightmare 1$/ })).toBeVisible();
  await expect(page.locator('#hud-mode-select')).toHaveValue('nightmare');
});
