/// <reference types="node" />
// ID-318: Auto Salvage's two player-visible results. A win's result screen greys a salvaged gun's
// tile and says "Salvaged · +25 Scrap" where its Power was; a patrol report lists the same words in
// a greyed line. Layout goal: the words whole (not clipped, one box each), inside the panel that holds
// them and clear of every other tile or line, at desktop 16:10, 16:9, 21:9, iPad and phone sizes,
// also under wider (Linux, CI) fonts, which a second pass forces (Verdana, 0.03em letter-spacing).
// Real Chromium, muted, from a seeded save; the win is the debug panel's, on a seed found by the
// game's own drop roll.
import { expect, test, type Page } from '@playwright/test';
import { rollWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState, type RosterDefender } from '../src/core/game.ts';
import { squadDrop, startSquadHorde } from '../src/core/hordeonly.ts';
import { createRng } from '../src/core/rng.ts';
import { patrolReport, sendMapPatrol, withMap } from '../src/core/scout.ts';
import { xpForLevel } from '../src/core/stats.ts';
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

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
const HORDE = 20;
const WORDS = /Salvaged · \+25 Scrap/;

/** A survivor holding a strong gun, so the low-grade guns a horde drops are no upgrade for them. */
const veteran = (no: number): RosterDefender => ({
  ...recruit(no),
  xp: xpForLevel(30),
  loadout: {
    primary: rollWeapon(createRng(no), `h${no}`, 'rifle', 'relic', 19),
    secondary: null,
    item: null,
  },
});

/** Horde 20 with Auto Salvage at Military and lower, a strong squad of four and a bench of four. */
function camp(): GameState {
  const g = newGame('horde');
  const squad = [1, 2, 3, 4].map(veteran);
  const bench = [11, 12, 13, 14].map((n) => recruit(n));
  return {
    ...g,
    hordeNumber: HORDE,
    roster: squad,
    reserve: bench,
    camp: { ...g.camp, recruits: 14 },
    tech: ['auto-salvage'],
    autoSalvage: 'military',
  };
}

/** The first seed whose win drops a Military gun Auto Salvage takes (the tile says +25 Scrap). */
const WIN_SEED = (() => {
  const g = camp();
  for (let s = 1; s < 5000; s++) {
    const h = { ...startSquadHorde(g, s, T0, HORDE), outcome: 'won' as const };
    const d = squadDrop(g, h);
    if (d?.salvaged?.some((w) => w.rarity === 'military')) return s;
  }
  throw new Error('no seed salvages a Military gun');
})();

/** The map seed and patrol seed whose report brings a Military gun that Auto Salvage takes. */
function patrolled(): GameState {
  const base = camp();
  for (let mapSeed = 1; mapSeed < 40; mapSeed++) {
    const g0 = withMap(base, mapSeed);
    const map = g0.map!;
    const areas = [{ kind: 'police' as const, danger: 'safe' as const }, ...map.areas.slice(1)];
    for (let seed = 1; seed < 400; seed++) {
      const r = sendMapPatrol(
        { ...g0, map: { ...map, areas } },
        'police',
        g0.reserve.map((d) => d.id),
        seed,
        T0,
      );
      if (!r.ok) throw new Error(r.code);
      const rep = patrolReport(r.game, r.game.map!.patrols[0]!);
      if (rep.salvaged?.some((w) => w.rarity === 'military')) return r.game;
    }
  }
  throw new Error('no patrol salvages a Military gun');
}

const WIN_SAVE = encodeSave(camp(), T0);
const PATROL_SAVE = encodeSave(patrolled(), T0);
// A save the reader rejects would make the page start a new game: fail here instead.
for (const raw of [WIN_SAVE, PATROL_SAVE]) {
  const back = decodeSave(raw);
  if (!back || back.game.autoSalvage !== 'military')
    throw new Error(
      `save rejected: ${raw === WIN_SAVE ? 'win' : 'patrol'} ${back?.game.tech} ${back?.game.autoSalvage} ${back?.game.reserve?.length}`,
    );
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

/** What a line of text measures in the page: whole, inside its holder, and the rects of its words. */
const measure = ([selector, holder]: string[]): {
  text: string;
  clipped: boolean;
  words: boolean;
  inHolder: boolean;
  overlaps: number;
} => {
  const e = document.querySelector<HTMLElement>(selector!)!;
  const box = e.getBoundingClientRect();
  const outer = e.closest(holder!)!.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(e);
  const words = [...range.getClientRects()].filter((r) => r.width > 0);
  const siblings = [...e.parentElement!.children].filter((s) => s !== e);
  const touches = siblings.filter((s) => {
    const b = s.getBoundingClientRect();
    return (
      Math.min(b.right, box.right) - Math.max(b.left, box.left) > 0.5 &&
      Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top) > 0.5
    );
  });
  return {
    text: e.textContent!,
    clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
    words: words.every(
      (w) =>
        w.left >= box.left - 0.5 &&
        w.right <= box.right + 0.5 &&
        w.top >= box.top - 0.5 &&
        w.bottom <= box.bottom + 0.5,
    ),
    inHolder:
      box.left >= outer.left - 0.5 &&
      box.top >= outer.top - 0.5 &&
      box.right <= outer.right + 0.5 &&
      box.bottom <= outer.bottom + 0.5,
    overlaps: touches.length,
  };
};

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });

    test(`a salvaged gun's tile on the result screen: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      await boot(page, WIN_SAVE, 'idle-defender.debug.save', '/?debug=1', width, height);
      await page.locator('.research-button').waitFor();
      await page.locator('.debug-badge').click();
      await page.getByLabel('Horde', { exact: true }).fill(String(HORDE));
      await page.getByLabel('Seed', { exact: true }).fill(String(WIN_SEED));
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const win = page.getByRole('button', { name: 'Win', exact: true });
      await expect(win).toBeEnabled();
      await win.click();
      const tile = page.locator('.hud-result .debrief-guns .gun-chip-lost').first();
      await expect(tile).toHaveCount(1, { timeout: 15_000 });
      await page
        .locator('.debug-panel')
        .evaluate((e) => ((e as HTMLElement).hidden = true))
        .catch(() => 0);
      // The result sheet scrolls on a phone: the tile is read where the player scrolls to it.
      await tile.scrollIntoViewIfNeeded();
      for (const forced of [false, true]) {
        if (forced) {
          await stress(page);
          // The wider fonts make the sheet taller (the timed result has the most lines): read the tile where it scrolls to.
          await tile.scrollIntoViewIfNeeded();
        }
        const sel = '.hud-result .debrief-guns .gun-chip-lost';
        const chip = await page.evaluate(measure, [sel, '.hud-result']);
        expect(chip.text, 'the tile says what it paid').toMatch(WORDS);
        expect(chip.inHolder, 'the tile is inside the result panel').toBe(true);
        expect(chip.overlaps, 'the tile touches no other tile').toBe(0);
        expect(chip.clipped, 'the tile is not clipped').toBe(false);
        expect(chip.words, 'its words are inside the tile').toBe(true);
        const power = await page.evaluate(measure, [`${sel} .gun-chip-power`, '.gun-chip']);
        expect(power.text).toMatch(WORDS);
        expect(power.inHolder, 'the words are inside their chip').toBe(true);
        expect(power.clipped, 'the words are not clipped').toBe(false);
        expect(power.words, 'the words are whole').toBe(true);
      }
    });

    test(`a salvaged line in a patrol report: ${name} ${width}x${height}`, async ({ page }) => {
      await boot(page, PATROL_SAVE, 'idle-defender.save', '/', width, height);
      await expect(page.getByRole('button', { name: /^Start Normal \d+$/ })).toBeVisible();
      await page.locator('.map-button').click();
      const line = page.locator('.map-report .map-found-salvaged').first();
      await expect(line).toBeVisible();
      for (const forced of [false, true]) {
        if (forced) await stress(page);
        const sel = '.map-report .map-found-salvaged';
        const r = await page.evaluate(measure, [sel, '.map-report']);
        expect(r.text, 'the line says what it paid').toMatch(WORDS);
        expect(r.inHolder, 'the line is inside the report').toBe(true);
        expect(r.overlaps, 'the line touches no other line').toBe(0);
        expect(r.clipped, 'the line is not clipped').toBe(false);
        expect(r.words, 'its words are inside the line').toBe(true);
      }
    });
  });
}
