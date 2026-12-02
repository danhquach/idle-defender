// The camp buttons' keys (ID-322). On a fine pointer each top bar button (Roster, Weapons,
// Research, World map) wears its key cap on its bottom-right corner, inside the screen and
// clear of every other top bar control and of the other caps, so nothing in the bar moves;
// Start Horde shows its key after its label, inside the button, the label not cut off. On a
// touch screen (iPad, the phone shell) no cap shows. A key press opens what a tap opens.
// Measured in real Chromium on the built game's first start screen.
import { expect, test, type Page } from '@playwright/test';
import { fmt, inside, intersect, openIntro, rectOf, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['desktop 1280', 1280, 720],
  ['iPad landscape size', 1024, 768],
  ['iPad portrait size', 768, 1024],
];
const TOUCH: readonly [string, number, number][] = [
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
  ['phone landscape 862', 862, 303],
  ['phone landscape 667', 667, 375],
];
const CAPS: readonly [string, string][] = [
  ['.roster-button', 'T'],
  ['.inv-button', 'I'],
  ['.research-button', 'L'],
  ['.map-button', 'M'],
];
/** Everything else in the top bar a cap must stay clear of. */
const BAR = [
  '.menu-button',
  '.roster-button',
  '.inv-button',
  '.research-button',
  '.map-button',
  '.scrap-chip',
  '.hud-speed',
  '.hud-corner',
];

async function startScreen(page: Page, width: number, height: number): Promise<void> {
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('button', { name: /^Start Normal 1$/ })).toBeVisible();
}

/** The boxes of the shown elements a selector matches, one each. */
async function shownBoxes(page: Page, selector: string): Promise<Box[]> {
  return page.locator(selector).evaluateAll((els) =>
    els
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  );
}

for (const [name, width, height] of SHAPES) {
  test(`camp keys: a cap on each top bar button, clear of the bar: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await startScreen(page, width, height);
    const screen: Box = { x: 0, y: 0, w: width, h: height };
    const caps: Box[] = [];
    for (const [sel, key] of CAPS) {
      const cap = page.locator(`${sel} kbd.camp-key`);
      await expect(cap).toBeVisible();
      expect(
        await cap.evaluate((e) => getComputedStyle(e, '::before').content),
        `${sel} cap reads ${key}`,
      ).toBe(`"${key}"`);
      const box = await rectOf(page, `${sel} kbd.camp-key`);
      const own = await rectOf(page, sel);
      expect(inside(box, screen), `${sel} cap ${fmt(box)} on screen`).toBe(true);
      const on = intersect(box, own);
      expect(on.w * on.h, `${sel} cap sits on its button`).toBeGreaterThan(0);
      for (const other of BAR.filter((s) => s !== sel))
        for (const o of await shownBoxes(page, other)) {
          const hit = intersect(box, o);
          expect(hit.w * hit.h, `${sel} cap ${fmt(box)} x ${other} ${fmt(o)}`).toBe(0);
        }
      for (const c of caps) {
        const hit = intersect(box, c);
        expect(hit.w * hit.h, `${sel} cap x another cap`).toBe(0);
      }
      caps.push(box);
    }
    // Start Horde: the cap after the label, inside the button, nothing cut off.
    const start = page.getByRole('button', { name: /^Start Normal 1$/ });
    const startCap = page.locator('.hud-start-row > .hud-button kbd.camp-key');
    await expect(startCap).toBeVisible();
    const sb = await rectOf(page, '.hud-start-row > .hud-button');
    expect(inside(await rectOf(page, '.hud-start-row > .hud-button kbd.camp-key'), sb)).toBe(true);
    expect(
      await start.evaluate((e) => e.scrollWidth <= e.clientWidth),
      'Start Horde not cut off',
    ).toBe(true);
    // A key opens what its button opens: T the Roster, I switches to Weapons.
    await page.keyboard.press('t');
    await expect(page.locator('#camp-tab-roster')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('i');
    await expect(page.locator('#camp-tab-weapons')).toHaveAttribute('aria-selected', 'true');
  });
}

test.describe('touch screens', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of TOUCH) {
    test(`camp keys: no key caps on a touch screen: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await startScreen(page, width, height);
      for (const [sel] of CAPS) await expect(page.locator(`${sel} kbd.camp-key`)).toBeHidden();
      await expect(page.locator('.hud-start-row > .hud-button kbd.camp-key')).toBeHidden();
    });
  }
});
