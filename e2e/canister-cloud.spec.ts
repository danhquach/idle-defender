/// <reference types="node" />
// Toxin Canister's cloud at every screen shape (ID-300): the cloud on the ground is only its soft
// violet puffs, with no ring round its edge, and it still shows on the field. Measured in real
// Chromium on the built game, in a real fight from a seeded save whose starting throwable is the
// Toxin Canister, by reading the fight canvas's pixels (the ground is on the backdrop canvas under it,
// so a pixel here is the cloud's own colour and alpha).
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { openIntro } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
/** Phones in landscape run the phone shell (coarse pointer, at most 540 px tall). */
const PHONES: readonly [string, number, number][] = [['phone landscape 862', 862, 303]];

const NOW = 1_800_000_000_000;
/** A Horde 3 camp with the Toxin Canister researched and picked as the starting throwable. */
const CAMP: GameState = (() => {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    tech: ['toxin-canister'],
    kit: { throwable: 'toxin-canister' },
  };
})();

test('the seeded camp is a valid save holding the Toxin Canister', () => {
  const loaded = decodeSave(encodeSave(CAMP, NOW))!;
  expect(loaded.game.kit).toEqual(CAMP.kit);
});

interface Count {
  /** Faint violet pixels of the cloud's puffs. */
  puff: number;
  /** Strong pixels in the old ring's colours: its light line and its dark under-line. */
  ring: number;
}

/** Counts the fight canvas's cloud-coloured pixels. */
const count = (page: Page): Promise<Count> =>
  page.locator('canvas[data-fight-camera]').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let puff = 0;
    let ring = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b, a] = [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!];
      const max = Math.max(r, g, b);
      const span = max - Math.min(r, g, b);
      if (a === 0 || span < 40) continue;
      const hue =
        max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
      const deg = (hue * 60 + 360) % 360;
      if (deg < 255 || deg > 305) continue;
      // The puffs are faint; the old ring was a near-solid line (the thrown can, fully solid, is skipped).
      if (a < 120) puff++;
      else if (a >= 190 && a < 252) ring++;
    }
    return { puff, ring };
  });

/** Plays the seeded camp's fight until a cloud lies on the field; returns its pixel counts. */
async function cloud(page: Page, width: number, height: number): Promise<Count> {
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
  const start = page.getByRole('button', { name: /^Start Normal 3$/ });
  await start.click();
  await expect(page.locator('.hud-fight-bar')).toBeVisible();
  let seen: Count = { puff: 0, ring: 0 };
  for (let i = 0; i < 240 && seen.puff < 200; i++) {
    const pick = page.getByText('Level up: pick one');
    if (await pick.isVisible()) await page.keyboard.press('1');
    seen = await count(page);
    if (seen.puff < 200) await page.waitForTimeout(250);
  }
  // A cloud is down: watch it past its fade-in (a cloud stays 8 s) and keep the most of each.
  const best = { ...seen };
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(250);
    const c = await count(page);
    best.puff = Math.max(best.puff, c.puff);
    best.ring = Math.max(best.ring, c.ring);
  }
  return best;
}

async function noRing(page: Page, width: number, height: number): Promise<void> {
  const c = await cloud(page, width, height);
  expect(c.puff, 'a cloud shows on the field').toBeGreaterThanOrEqual(200);
  // The old ring gave 300 to 6,900 such pixels; the thrown can's soft rim can give a handful.
  expect(c.ring, 'no ring round the cloud').toBeLessThan(40);
}

for (const [name, width, height] of SHAPES) {
  test(`Toxin Canister's cloud shows with no ring: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await noRing(page, width, height);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Toxin Canister's cloud shows with no ring: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await noRing(page, width, height);
    });
  }
});
