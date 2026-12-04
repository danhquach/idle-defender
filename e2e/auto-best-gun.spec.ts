/// <reference types="node" />
// ID-319: Auto Best Gun's three places. The "Auto" switch beside "Best gun for everyone" on the start
// screen, the same switch in the Roster's header, and the result screen's line under the squad
// ("Auto Best gun · Equipped: ..."). Layout goal at desktop 16:10, 16:9, 21:9, iPad and phone sizes,
// also under wider (Linux, CI) fonts, which a second pass forces (Verdana, 0.03em letter-spacing):
// every control and line whole (not clipped, inside its holder or the screen), clear of its
// neighbours; on a touch screen a control is at least 44 px tall and at least 8 px from the next.
// Real Chromium, muted, from a seeded save; the win is the debug panel's.
import { expect, test, type Page } from '@playwright/test';
import { rollWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';

const SHAPES: readonly [string, number, number, boolean][] = [
  ['desktop 16:10', 1440, 900, false],
  ['desktop 16:9', 1920, 1080, false],
  ['desktop 21:9', 2560, 1080, false],
  ['iPad landscape', 1024, 768, true],
  ['iPad portrait', 768, 1024, true],
  ['phone landscape 862', 862, 303, true],
  ['phone landscape 667', 667, 375, true],
  ['phone landscape 568', 568, 320, true],
];

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
const HORDE = 8;

/** Horde 8, six survivors on the free pistol (four fight, two wait), a stash of better guns, the switch on. */
function camp(on: boolean): GameState {
  const g = newGame('horde');
  const survivors = [1, 2, 3, 4, 5, 6].map((no) => recruit(no));
  const stash = [
    ['h1', 'rifle', 'relic', 7],
    ['h2', 'shotgun', 'military', 7],
    ['h3', 'smg', 'military', 6],
    ['h4', 'assault', 'common', 6],
    ['h5', 'lmg', 'military', 5],
    ['h6', 'sniper', 'common', 5],
  ] as const;
  return {
    ...g,
    hordeNumber: HORDE,
    roster: survivors.slice(0, 4),
    reserve: survivors.slice(4),
    camp: { ...g.camp, recruits: 6 },
    armoury: stash.map(([uid, base, rarity, level], i) =>
      rollWeapon(createRng(i + 1), uid, base, rarity, level),
    ),
    tech: ['auto-best-gun'],
    ...(on ? { autoBestGun: true as const } : {}),
  };
}

const SAVE_ON = encodeSave(camp(true), T0);
const SAVE_OFF = encodeSave(camp(false), T0);
// A save the reader rejects would make the page start a new game: fail here instead.
for (const [raw, on] of [
  [SAVE_ON, true],
  [SAVE_OFF, false],
] as const) {
  const back = decodeSave(raw);
  if (!back || (back.game.autoBestGun === true) !== on || back.game.armoury.length !== 6)
    throw new Error(`save rejected: ${on} ${back?.game.tech} ${back?.game.armoury.length}`);
}

async function stress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** Opens the page muted from `raw`, to the camp. `key` is the save slot the build reads. */
async function boot(page: Page, raw: string, key: string, url: string, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(
    ([k, v]) => {
      localStorage.setItem('idle-defender.mute', '1');
      localStorage.setItem('idle-defender.how-to-seen', '1');
      localStorage.setItem('idle-defender.airstrike-hint-seen', '1');
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(k!, v!);
    },
    [key, raw],
  );
  await page.goto(url);
  await expect(page.locator('.intro-title-page')).toBeVisible();
  await page.waitForFunction(() => {
    const a = document.querySelector<HTMLImageElement>('.intro-art.intro-art-on');
    return !!a && a.complete && a.naturalWidth > 0;
  });
  await page.getByRole('button', { name: 'Continue' }).click();
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Report {
  /** The switch's own box, and each other control or line in the same row. */
  me: Box;
  others: { name: string; box: Box }[];
  /** The holder's box and the screen's. */
  holder: Box;
  screen: { w: number; h: number };
  clipped: boolean;
  text: string;
}

/**
 * Measures the element at `selector` against `holderSelector` and the other visible children (buttons,
 * labels, lines) of its parent `siblingsOf`.
 */
const measure = ([selector, holderSelector, siblingsOf]: string[]): Report => {
  const rect = (r: DOMRect): Box => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const e = document.querySelector<HTMLElement>(selector!)!;
  const holder = document.querySelector<HTMLElement>(holderSelector!)!;
  const row = document.querySelector<HTMLElement>(siblingsOf!)!;
  const others = [
    ...row.querySelectorAll<HTMLElement>(':scope > button, :scope > label, :scope > p'),
  ]
    .filter((s) => s !== e && !s.hidden && s.getBoundingClientRect().width > 0)
    .map((s) => ({ name: s.className, box: rect(s.getBoundingClientRect()) }));
  return {
    me: rect(e.getBoundingClientRect()),
    others,
    holder: rect(holder.getBoundingClientRect()),
    screen: { w: window.innerWidth, h: window.innerHeight },
    clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
    text: e.textContent ?? '',
  };
};

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** The gap between two boxes that do not overlap (the larger of the horizontal and vertical gaps). */
const gap = (a: Box, b: Box): number =>
  Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));

function check(r: Report, touch: boolean, what: string): void {
  expect(r.me.w, `${what} has a width`).toBeGreaterThan(0);
  expect(r.clipped, `${what} is not clipped`).toBe(false);
  expect(r.me.x, `${what} is on the screen (left)`).toBeGreaterThanOrEqual(-0.5);
  expect(r.me.x + r.me.w, `${what} is on the screen (right)`).toBeLessThanOrEqual(r.screen.w + 0.5);
  expect(r.me.y + r.me.h, `${what} is on the screen (bottom)`).toBeLessThanOrEqual(
    r.screen.h + 0.5,
  );
  expect(r.me.x, `${what} is inside its holder (left)`).toBeGreaterThanOrEqual(r.holder.x - 0.5);
  expect(r.me.x + r.me.w, `${what} is inside its holder (right)`).toBeLessThanOrEqual(
    r.holder.x + r.holder.w + 0.5,
  );
  for (const o of r.others) {
    expect(overlap(r.me, o.box), `${what} overlaps ${o.name}`).toBeLessThanOrEqual(0.5);
    if (touch)
      expect(gap(r.me, o.box), `${what} is 8 px from ${o.name}`).toBeGreaterThanOrEqual(7.5);
  }
  if (touch) expect(r.me.h, `${what} is 44 px tall`).toBeGreaterThanOrEqual(43.5);
}

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });

    test(`the switch beside Best gun on the start screen: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await boot(page, SAVE_OFF, 'idle-defender.save', '/', width, height);
      const sw = page.locator('.hud-result .debrief-auto-guns');
      await expect(sw).toBeVisible();
      await expect(sw.locator('input')).not.toBeChecked();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const r = await page.evaluate(measure, [
          '.hud-result .debrief-auto-guns',
          '.hud-result',
          '.hud-result .debrief-squad-head',
        ]);
        expect(r.text).toBe('Auto');
        check(r, touch, 'the switch');
        // It sits right after Best gun for everyone, in the same heading.
        const best = r.others.find((o) => o.name.includes('debrief-best-guns'))!;
        expect(best, 'Best gun is in the heading').toBeDefined();
      }
      // Ticking it ticks it; the whole label is the target.
      await sw.click();
      await expect(sw.locator('input')).toBeChecked();
    });

    test(`the switch in the Roster's header: ${name} ${width}x${height}`, async ({ page }) => {
      await boot(page, SAVE_ON, 'idle-defender.save', '/', width, height);
      await page.locator('.roster-button').click();
      const sw = page.locator('.camp-scrim .camp-tools:not([hidden]) .rv-auto-guns');
      await expect(sw).toBeVisible();
      await expect(sw.locator('input')).toBeChecked();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const r = await page.evaluate(measure, [
          '.camp-scrim .camp-tools:not([hidden]) .rv-auto-guns',
          '.camp-scrim .camp-tools:not([hidden])',
          '.camp-scrim .camp-tools:not([hidden])',
        ]);
        expect(r.text).toBe('Auto');
        check(r, touch, 'the Roster switch');
        // On the phone shell the button gives up "for everyone" for room; elsewhere it keeps it.
        const longShown = await page
          .locator('.camp-scrim .camp-tools:not([hidden]) .rv-best .camp-long')
          .isVisible();
        expect(longShown, 'Best gun reads in full only off the phone shell').toBe(
          !(touch && height <= 540),
        );
        const names = r.others.map((o) => o.name);
        expect(
          names.some((n) => n.includes('rv-best')),
          'Best gun is in the header',
        ).toBe(true);
      }
      await sw.click();
      await expect(sw.locator('input')).not.toBeChecked();
    });

    test(`the Auto Best gun line on the result screen: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await boot(page, SAVE_ON, 'idle-defender.debug.save', '/?debug=1', width, height);
      await page.locator('.research-button').waitFor();
      await page.locator('.debug-badge').click();
      await page.getByLabel('Horde', { exact: true }).fill(String(HORDE));
      await page.getByLabel('Seed', { exact: true }).fill('3');
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const win = page.getByRole('button', { name: 'Win', exact: true });
      await expect(win).toBeEnabled();
      await win.click();
      const line = page.locator('.hud-result .debrief-auto-guns-line');
      await expect(line).toHaveCount(1, { timeout: 15_000 });
      await page
        .locator('.debug-panel')
        .evaluate((e) => ((e as HTMLElement).hidden = true))
        .catch(() => 0);
      await line.scrollIntoViewIfNeeded();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        // The result sheet scrolls on a phone: the line is read where the player scrolls to it.
        await line.scrollIntoViewIfNeeded();
        const r = await page.evaluate(measure, [
          '.hud-result .debrief-auto-guns-line',
          '.hud-result',
          '.hud-result .hud-picker',
        ]);
        expect(r.text).toMatch(/^Auto Best gun · Equipped: .+ → /);
        check({ ...r, others: [] }, false, 'the line');
        // Under the squad, clear of the Squad section and every other block of the body.
        const under = await page.evaluate(() => {
          const l = document.querySelector('.hud-result .debrief-auto-guns-line')!;
          const squad = document.querySelector('.hud-result .debrief-squad')!;
          return {
            below: l.getBoundingClientRect().top >= squad.getBoundingClientRect().bottom - 0.5,
            squadFirst: !!(squad.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING),
          };
        });
        expect(under.squadFirst, 'the line follows the squad').toBe(true);
        expect(under.below, 'the line is under the squad').toBe(true);
      }
      // On the result screen the switch has the same room: 44 px on touch, 8 px from the button.
      const sw = await page.evaluate(measure, [
        '.hud-result .debrief-auto-guns',
        '.hud-result',
        '.hud-result .debrief-squad-head',
      ]);
      check(sw, touch, 'the result switch');
      // The switch on the result screen shows on.
      await expect(page.locator('.hud-result .debrief-auto-guns input')).toBeChecked();
    });
  });
}
