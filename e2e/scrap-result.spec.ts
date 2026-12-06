/// <reference types="node" />
// ID-313: the result screen's Scrap chip with its longest text (Scrap Haul III, a Scrap Find hit, and
// a full stash so a gun is thrown away for salvage) stays whole, unclipped and inside the result
// panel, at desktop 16:10, 16:9 and 21:9, iPad and phone sizes. A real win from the debug panel, on a
// horde seed found by scanning the game's own winPay. Muted. Linux fonts are wider than the Mac's, so
// every size is measured with Verdana and 0.03em letter-spacing forced on (as #630 did), and the text
// has to leave slack of its own width.
import { expect, test } from '@playwright/test';
import { rollWeapon, type OwnedWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import type { TechId } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { stashCap, winPay } from '../src/core/hordeonly.ts';
import { createRng } from '../src/core/rng.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';

const SHAPES: readonly [string, number, number, boolean][] = [
  ['desktop 16:10', 1440, 900, false],
  ['desktop 16:9', 1920, 1080, false],
  ['desktop 21:9', 2560, 1080, false],
  ['iPad landscape', 1024, 768, false],
  ['iPad portrait', 768, 1024, false],
  ['phone landscape 862', 862, 303, true],
  ['phone landscape 667', 667, 375, true],
  ['phone landscape 568', 568, 320, true],
];

const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);
const HORDE = 55;
const TECH: TechId[] = [
  'scrap-find-1',
  'scrap-find-2',
  'scrap-find-3',
  'scrap-haul-1',
  'scrap-haul-2',
  'scrap-haul-3',
];
/** The first horde seed whose win hits Scrap Find III (the game's own roll). */
const SEED = (() => {
  for (let s = 1; ; s++) if (winPay({ seed: s, hordeNumber: HORDE, tech: TECH }).find > 0) return s;
})();

function game(): GameState {
  const g = newGame('horde');
  const full: GameState = {
    ...g,
    hordeNumber: HORDE,
    tech: TECH,
    stock: { ...g.stock, scrap: 3000 },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
  };
  const guns: OwnedWeapon[] = Array.from({ length: stashCap(full) }, (_, i) =>
    rollWeapon(createRng(i + 1), 'h' + (i + 1), 'smg', 'rusty'),
  );
  return { ...full, armoury: guns };
}

const SAVE = encodeSave(game(), T0);
// A save the reader rejects would make the page start a new game: fail here instead.
const back = decodeSave(SAVE);
if (!back || back.game.armoury.length !== stashCap(game()))
  throw new Error(`save rejected: ${back?.game.armoury.length} guns of ${stashCap(game())}`);

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test(`Scrap chip with Haul, a Find hit and salvage fits the result panel: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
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
      await page.locator('.debug-badge').click();
      await page.getByLabel('Horde', { exact: true }).fill(String(HORDE));
      await page.getByLabel('Seed', { exact: true }).fill(String(SEED));
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const win = page.getByRole('button', { name: 'Win', exact: true });
      await expect(win).toBeEnabled();
      await win.click();
      const pay = winPay({ seed: SEED, hordeNumber: HORDE, tech: TECH });
      const chip = page.locator('.hud-result .debrief-stats > *', { hasText: 'Scrap Find' });
      await expect(chip).toHaveCount(1, { timeout: 15_000 });
      await page
        .locator('.debug-panel')
        .evaluate((e) => ((e as HTMLElement).hidden = true))
        .catch(() => 0);
      // Wider letters than the Mac's: the chip must still fit.
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(
          '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
        );
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      });
      const r = await chip.evaluate((e) => {
        const box = e.getBoundingClientRect();
        const panel = e.closest('.hud-result')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(e);
        const words = [...range.getClientRects()].filter((w) => w.width > 0);
        return {
          text: e.textContent,
          title: e.getAttribute('title'),
          box: { x: box.x, y: box.y, r: box.right, b: box.bottom },
          panel: { x: panel.x, y: panel.y, r: panel.right, b: panel.bottom },
          clipped: e.scrollWidth > e.clientWidth + 1,
          wordsInside: words.every(
            (w) =>
              w.left >= box.left - 0.5 &&
              w.right <= box.right + 0.5 &&
              w.top >= box.top - 0.5 &&
              w.bottom <= box.bottom + 0.5,
          ),
          lines: new Set(words.map((w) => Math.round(w.top))).size,
        };
      });
      // The first figure is the win with its salvage in it, as before; the note is in the hover line.
      const salvage = Number(/\((\d+) from salvage\)/.exec(r.title ?? '')?.[1]);
      expect(salvage).toBeGreaterThan(0);
      expect(r.text).toBe(
        `+${(pay.win + salvage).toLocaleString('en-US')} Scrap · Haul +${pay.haul} · Scrap Find +${pay.find}`,
      );
      expect(r.title).toContain('from salvage');
      expect(r.title).toContain(`Haul +${pay.haul} · Scrap Find +${pay.find}`);
      expect(r.clipped, 'the chip text is not clipped').toBe(false);
      expect(r.wordsInside, 'its words are inside the chip').toBe(true);
      // Inside the result panel, with slack on the right and bottom for the wider Linux fonts.
      expect(r.box.x).toBeGreaterThanOrEqual(r.panel.x - 0.5);
      expect(r.box.y).toBeGreaterThanOrEqual(r.panel.y - 0.5);
      expect(r.box.r, 'chip right edge inside the panel').toBeLessThanOrEqual(r.panel.r - 2);
      expect(r.box.b, 'chip bottom inside the panel').toBeLessThanOrEqual(r.panel.b - 2);
    });
  });
}
