/// <reference types="node" />
// ID-372: the debug panel with its Balance section (the spawn amount and Save snapshot) fits wherever
// it opens: at desktop 16:10, 16:9 and 21:9, iPad (landscape and portrait) and the phone shell
// (568, 667 and 862 px wide), at camp and in a fight. Nothing sticks out of the panel sideways, the
// controls of a row never overlap, the Balance rows can be scrolled into the panel's view, and the
// panel stays clear of the DEBUG badge, whose text names the multiplier (the longest, 0.25x, is
// picked). The page is muted and measured with Verdana and 0.03em letter-spacing forced on (the
// Linux fonts of CI are wider), on a paused page clock the test runs by hand.
import { expect, test, type Page } from '@playwright/test';
import { newGame } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, intersect, inside, pauseClock, type Box } from './helpers.ts';

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
const PHONES: readonly [string, number, number][] = [
  ['phone landscape 862', 862, 303],
  ['phone landscape 667', 667, 375],
  ['phone landscape 568', 568, 320],
];

const T0 = Date.UTC(2026, 11, 10, 12, 0, 0);
const SAVE = encodeSave(newGame('horde'), T0);
if (decodeSave(SAVE) === null) throw new Error('save rejected');

async function boot(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await pauseClock(page, T0);
  await page.addInitScript((raw) => {
    localStorage.setItem('idle-defender.mute', '1');
    localStorage.setItem('idle-defender.how-to-seen', '1');
    localStorage.setItem('idle-defender.airstrike-hint-seen', '1');
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.debug.save', raw);
  }, SAVE);
  await page.goto('/?debug=1');
  await expect(page.locator('.intro-title-page')).toBeVisible();
  await page.waitForFunction(() => {
    const a = document.querySelector<HTMLImageElement>('.intro-art.intro-art-on');
    return !!a && a.complete && a.naturalWidth > 0;
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('.research-button').waitFor();
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await page.locator('.debug-badge').click();
  await page.clock.runFor(500);
  // The longest badge text: the smallest multiplier.
  await page.evaluate(() => {
    const s = document.querySelector<HTMLSelectElement>(
      '.debug-panel select[aria-label="Spawn amount"]',
    )!;
    s.value = '0.25';
    s.dispatchEvent(new Event('change'));
  });
  await page.clock.runFor(300);
}

/** Presses a debug panel button by its first words. */
const press = async (page: Page, text: string): Promise<void> => {
  await page.clock.runFor(300);
  await page.evaluate((t) => {
    const b = [...document.querySelectorAll<HTMLButtonElement>('.debug-panel button')].find((x) =>
      x.textContent?.startsWith(t),
    );
    if (!b) throw new Error(`no debug button "${t}"`);
    if (b.disabled) throw new Error(`debug button "${t}" is disabled`);
    b.click();
  }, text);
  await page.clock.runFor(300);
};

/** Measures the open panel: where it is, and whether it sticks out or its controls collide. */
async function measure(page: Page, what: string, viewport: Box): Promise<void> {
  const m = await page.evaluate(() => {
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const panel = document.querySelector<HTMLElement>('.debug-panel')!;
    const badge = document.querySelector<HTMLElement>('.debug-badge')!;
    const balance = [...panel.querySelectorAll('.debug-section')].find((s) =>
      s.querySelector('.debug-heading')?.textContent?.startsWith('Balance'),
    )!;
    const rows = [...panel.querySelectorAll('.debug-row')].map((r) =>
      [...r.children].map((c) => ({ box: box(c), text: c.textContent ?? '' })),
    );
    // Brought into the panel's view, as a tester scrolling to it would.
    balance.scrollIntoView({ block: 'end' });
    const panelBox = box(panel);
    const reach = [...balance.querySelectorAll('.debug-row')].map(box);
    const controls = [
      ...panel.querySelectorAll('button, select, input, .debug-label, .debug-heading'),
    ].map((c) => ({ box: box(c), text: c.textContent || c.getAttribute('aria-label') || '' }));
    return {
      panel: panelBox,
      badge: box(badge),
      badgeText: badge.textContent,
      badgeCut: badge.scrollWidth > badge.clientWidth,
      sideways: panel.scrollWidth > panel.clientWidth,
      rows,
      reach,
      controls,
    };
  });
  const area = (b: Box): number => b.w * b.h;
  expect(m.badgeText, what).toBe('DEBUG · spawns 0.25×');
  expect(m.badgeCut, `${what}: badge text cut`).toBe(false);
  expect(inside(m.badge, viewport), `${what}: badge ${fmt(m.badge)} on screen`).toBe(true);
  expect(inside(m.panel, viewport), `${what}: panel ${fmt(m.panel)} on screen`).toBe(true);
  expect(area(intersect(m.panel, m.badge)), `${what}: panel over the badge`).toBe(0);
  expect(m.sideways, `${what}: panel scrolls sideways`).toBe(false);
  for (const c of m.controls) {
    expect(
      c.box.x >= m.panel.x - 0.5 && c.box.x + c.box.w <= m.panel.x + m.panel.w + 0.5,
      `${what}: "${c.text}" ${fmt(c.box)} inside the panel ${fmt(m.panel)} sideways`,
    ).toBe(true);
  }
  for (const row of m.rows) {
    for (let i = 0; i < row.length; i++) {
      for (let j = i + 1; j < row.length; j++) {
        expect(
          area(intersect(row[i]!.box, row[j]!.box)),
          `${what}: "${row[i]!.text}" over "${row[j]!.text}"`,
        ).toBeLessThanOrEqual(1);
      }
    }
  }
  for (const r of m.reach) {
    expect(
      r.y >= m.panel.y - 0.5 && r.y + r.h <= m.panel.y + m.panel.h + 0.5,
      `${what}: Balance row ${fmt(r)} reachable in the panel ${fmt(m.panel)}`,
    ).toBe(true);
  }
  expect(m.reach.length, what).toBe(2);
}

for (const [name, width, height] of SHAPES) {
  test(`debug panel Balance section fits at ${name}`, async ({ page }) => {
    await boot(page, width, height);
    const view = { x: 0, y: 0, w: width, h: height };
    await measure(page, `${name} camp`, view);
    await press(page, 'Start');
    await page.clock.runFor(500);
    await measure(page, `${name} fight`, view);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`debug panel Balance section fits at ${name}`, async ({ page }) => {
      await boot(page, width, height);
      const view = { x: 0, y: 0, w: width, h: height };
      await measure(page, `${name} camp`, view);
      await press(page, 'Start');
      await page.clock.runFor(500);
      await measure(page, `${name} fight`, view);
    });
  }
});
