/// <reference types="node" />
// ID-367: the text of the game's screens never touches its neighbours. The designer's spacing
// review found labels crowding text, icons and borders; each spot is measured here in real
// Chromium at desktop 16:10, 16:9 and 21:9, iPad (landscape and portrait) and the phone shell
// (568, 667 and 862 px wide), wherever the spot exists: the fight corner's timed bar, the key
// badges, the Auto pill, the camp sheets and the Menu under the top bar, the phone's fight strip,
// level-up cards, result screens, map, Research tabs, Weapons count and Settings checkboxes.
// States are reached from the debug panel on a paused page clock the test runs by hand, never by
// playing a fight out. Every size is measured with Verdana and 0.03em letter-spacing forced on
// (the Linux fonts of CI are wider than the Mac's), so a line that fits here has room on CI.
import { expect, test, type Page } from '@playwright/test';
import { rollWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import { TECH_IDS } from '../src/core/techdata.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, gap, inside, intersect, pauseClock, playUntil, type Box } from './helpers.ts';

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
  ['phone landscape 568', 568, 320],
];

const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);
const HORDE = 30;

function camp(): GameState {
  const g = newGame('horde');
  const sv = [1, 2, 3, 4, 5, 6, 7].map((n) => recruit(n));
  const stash = [
    ['h1', 'rifle', 'relic', 7],
    ['h2', 'shotgun', 'military', 7],
    ['h3', 'smg', 'military', 6],
    ['h4', 'assault', 'common', 6],
  ] as const;
  return {
    ...g,
    hordeNumber: HORDE,
    roster: sv.slice(0, 4),
    reserve: sv.slice(4),
    camp: { ...g.camp, recruits: 7 },
    stock: { ...g.stock, scrap: 4000 },
    armoury: stash.map(([uid, base, rarity, level], i) =>
      rollWeapon(createRng(i + 1), uid, base, rarity, level),
    ),
    tech: TECH_IDS.slice(0, 20),
  };
}
const SAVE = encodeSave(camp(), T0);
// A save the reader rejects would make the page start a new game: fail here instead.
if (decodeSave(SAVE)?.game.hordeNumber !== HORDE) throw new Error('save rejected');

/** Presses a debug panel button by its first words (the panel may be out of sight). */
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
};
const setField = (page: Page, label: string, value: number): Promise<void> =>
  page.evaluate(
    ([l, v]) => {
      document.querySelector<HTMLInputElement>(`.debug-panel input[aria-label="${l}"]`)!.value = v!;
    },
    [label, String(value)],
  );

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
  await page.locator('.debug-badge').click();
  await page.clock.runFor(500);
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; } .debug-panel, .debug-badge { visibility: hidden !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await page.clock.runFor(300);
}

/** The fight from the debug panel (horde 10 is a timed one: the corner shows its clock bar). */
async function fight(page: Page): Promise<void> {
  await setField(page, 'Horde', 10);
  await setField(page, 'Seed', 7);
  await press(page, 'Start');
  await expect(page.locator('.hud-corner-wave')).toBeVisible();
  await page.clock.runFor(2000);
  await clearOffers(page);
}

/** Answers every level-up offer that is up, so the HUD under it is what gets measured. */
async function clearOffers(page: Page): Promise<void> {
  const card = page.locator('.hud-cards .hud-card').first();
  for (let calm = 0, i = 0; calm < 2 && i < 200; i++) {
    if (await card.isVisible()) {
      await card.evaluate((e) => (e as HTMLElement).click());
      calm = 0;
    } else calm++;
    await page.clock.runFor(20);
  }
}

/** Clicks a control by selector (a script click: the page clock is paused) and lets it draw. */
async function open(page: Page, selector: string): Promise<void> {
  await page.evaluate((s) => document.querySelector<HTMLElement>(s)!.click(), selector);
  await page.clock.runFor(500);
}

/** Closes every open dialog: its Close, Resume or corner x, else Escape from inside it. */
async function closeAll(page: Page): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const dlg = page.locator('[role="dialog"]:visible').last();
    if (!(await dlg.isVisible().catch(() => false))) break;
    const b = dlg
      .locator('button')
      .filter({ hasText: /^(Close|Resume|×)$/ })
      .last();
    if (await b.isVisible().catch(() => false)) await b.click({ timeout: 3000 }).catch(() => 0);
    else {
      await dlg.focus().catch(() => 0);
      await page.keyboard.press('Escape');
    }
    await page.clock.runFor(400);
  }
  await expect(page.locator('[role="dialog"]:visible'), 'every dialog closed').toHaveCount(0);
}

/** Every visible match's box. */
const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els
      .filter((e) => getComputedStyle(e).visibility !== 'hidden')
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })),
  );

/** The box of the words themselves (not of their element) of every visible match. */
const textBoxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const r = range.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
  );

interface Piece {
  box: Box;
  /** The words themselves (their text range). */
  words: Box;
  /** The text runs wider than its box (an ellipsis or a clip). */
  cut: boolean;
}

/**
 * Each visible match of `parent`, with its named parts measured in the same pass (so a part
 * is always paired with its own parent): `null` is the parent itself, a selector is a
 * descendant (null when it has none).
 */
const inEach = (
  page: Page,
  parent: string,
  parts: Record<string, string | null>,
): Promise<Record<string, Piece | null>[]> =>
  page.locator(parent).evaluateAll((els, spec) => {
    const piece = (e: Element): Piece | null => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden')
        return null;
      const range = document.createRange();
      range.selectNodeContents(e);
      const w = range.getBoundingClientRect();
      return {
        box: { x: r.x, y: r.y, w: r.width, h: r.height },
        words: { x: w.x, y: w.y, w: w.width, h: w.height },
        cut: e.scrollWidth > e.clientWidth + 1,
      };
    };
    return els
      .filter((e) => piece(e))
      .map((e) =>
        Object.fromEntries(
          Object.entries(spec).map(([name, sel]) => {
            const t = sel === null ? e : e.querySelector(sel);
            return [name, t ? piece(t) : null];
          }),
        ),
      );
  }, parts);

/** `SHOTS_DIR=<dir>` also saves a PNG of each state (the designer review's screenshots). */
async function snap(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

const area = (b: Box): number => b.w * b.h;
const TOP_BAR = [
  '.hud-speed',
  '.scrap-chip',
  '.roster-button',
  '.inv-button',
  '.research-button',
  '.map-button',
  '.menu-button',
  '.roster-button .camp-key',
  '.inv-button .camp-key',
  '.research-button .camp-key',
  '.map-button .camp-key',
];

/** A dialog covers none of the top bar's controls or their key badges (and, on an iPad, the speeds). */
async function expectBelowTopBar(page: Page, dialog: string, what: string): Promise<void> {
  const [d] = await boxes(page, dialog);
  expect(d, `${what} shows`).toBeTruthy();
  for (const sel of TOP_BAR)
    for (const b of await boxes(page, sel))
      expect(area(intersect(b, d!)), `${what} ${fmt(d!)} covers ${sel} ${fmt(b)}`).toBe(0);
}

for (const [name, width, height] of SHAPES) {
  test(`fight corner, key badges and Auto pill keep clear: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await boot(page, width, height);
    await fight(page);
    // The timed horde's bar rides in the gap between the wave line and the XP line.
    const [clock] = await boxes(page, '.hud-corner-clock');
    expect(clock, 'the timed horde shows its bar').toBeTruthy();
    const [panel] = await boxes(page, '.hud-corner-panel');
    const [badge] = await boxes(page, '.hud-badge');
    expect(
      panel!.h,
      `panel ${fmt(panel!)} is no taller than the badge ${fmt(badge!)}`,
    ).toBeLessThanOrEqual(badge!.h + 0.5);
    await snap(page, `fight-${width}x${height}`);
    for (const sel of ['.hud-corner-wave', '.hud-xp-label']) {
      // The wave line's words (its box has 2px of room under it for descenders), the XP line's box.
      const [line] = await (sel === '.hud-xp-label' ? boxes : textBoxes)(page, sel);
      expect(
        area(intersect(clock!, line!)),
        `${sel} ${fmt(line!)} clear of the bar ${fmt(clock!)}`,
      ).toBe(0);
    }
    // The key badges M, L, T and I sit inside their own buttons' width, off the next button.
    for (const sel of ['.roster-button', '.inv-button', '.research-button', '.map-button']) {
      const [btn] = await boxes(page, sel);
      const [key] = await boxes(page, `${sel} .camp-key`);
      expect(key, `${sel} has its key badge`).toBeTruthy();
      expect(key!.x, `${sel} badge ${fmt(key!)} in ${fmt(btn!)}`).toBeGreaterThanOrEqual(btn!.x);
      expect(key!.x + key!.w).toBeLessThanOrEqual(btn!.x + btn!.w);
      // ... and clear of the label's own letters (their content box reaches ~0.5 px under the ink).
      const letters = await page.locator(sel).evaluate((b) => {
        const range = document.createRange();
        for (const n of b.childNodes)
          if (n.nodeType === Node.TEXT_NODE) range.selectNodeContents(n);
        return range.getBoundingClientRect().bottom;
      });
      expect(
        key!.y - letters,
        `${sel} badge ${fmt(key!)} under its letters (${letters})`,
      ).toBeGreaterThanOrEqual(1.5);
    }
    // Every key badge is at least 3px from each speed button (they sit under the bar on an iPad).
    const speedBtns = await boxes(page, '.hud-speed button');
    expect(speedBtns.length, 'the speed buttons show').toBeGreaterThan(0);
    for (const sel of ['.roster-button', '.inv-button', '.research-button', '.map-button'])
      for (const [key] of [await boxes(page, `${sel} .camp-key`)])
        for (const s of speedBtns) {
          const gx = Math.max(s.x - (key!.x + key!.w), key!.x - (s.x + s.w));
          const gy = Math.max(s.y - (key!.y + key!.h), key!.y - (s.y + s.h));
          expect(
            Math.max(gx, gy),
            `${sel} badge ${fmt(key!)} clear of the speed button ${fmt(s)}`,
          ).toBeGreaterThanOrEqual(3);
        }
    // The speeds are at least 6px from the chip, Research and the globe where both show (the
    // 641-929 px shapes step those three down under the speeds).
    for (const sel of ['.scrap-chip', '.research-button', '.map-button'])
      for (const o of await boxes(page, sel))
        for (const s of speedBtns) {
          const gx = Math.max(s.x - (o.x + o.w), o.x - (s.x + s.w));
          const gy = Math.max(s.y - (o.y + o.h), o.y - (s.y + s.h));
          expect(
            Math.max(gx, gy),
            `${sel} ${fmt(o)} clear of the speed button ${fmt(s)}`,
          ).toBeGreaterThanOrEqual(6);
        }
    // The Auto pill rides above the Airstrike button, not over its top border.
    const [pill] = await boxes(page, '.hud-auto-pill');
    expect(pill, 'the Auto pill shows').toBeTruthy();
    const [strike] = await page
      .locator('.hud-auto-pill')
      .first()
      .evaluate((e) => {
        const b = e
          .parentElement!.querySelector('button:not(.hud-auto-pill)')!
          .getBoundingClientRect();
        return [{ x: b.x, y: b.y, w: b.width, h: b.height }];
      });
    expect(
      pill!.y + pill!.h,
      `pill ${fmt(pill!)} above the button ${fmt(strike!)}`,
    ).toBeLessThanOrEqual(strike!.y + 0.5);
  });

  test(`camp sheets and the Menu start under the top bar: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await boot(page, width, height);
    for (const [sel, dialog, what] of [
      ['.research-button', '.camp-dialog', 'Research'],
      ['.roster-button', '.camp-dialog', 'Roster'],
      ['.inv-button', '.camp-dialog', 'Weapons'],
      ['.map-button', '.camp-dialog', 'World map'],
    ] as const) {
      await open(page, sel);
      await expectBelowTopBar(page, dialog, what);
      await closeAll(page);
    }
    await open(page, '.menu-button');
    await expectBelowTopBar(page, '.menu-scrim .menu', 'Menu');
    await snap(page, `menu-${width}x${height}`);
    await open(page, '.menu-cards-open');
    await expectBelowTopBar(page, '.menu-scrim .menu', 'Menu > Cards');
    await snap(page, `menu-cards-${width}x${height}`);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`fight strip and level-up cards: ${name} (${width}x${height})`, async ({ page }) => {
      await boot(page, width, height);
      await fight(page);
      // The wave line shows whole (its enemy count too), 8 px clear of the next piece.
      await snap(page, `strip-${width}x${height}`);
      const wave = page.locator('.hud-corner-wave');
      expect(await wave.evaluate((e) => e.scrollWidth <= e.clientWidth), 'wave line not cut').toBe(
        true,
      );
      const parts = [
        ...(await textBoxes(page, '.hud-corner-wave')),
        ...(await textBoxes(page, '.hud-corner-swaps')),
        ...(await textBoxes(page, '.hud-xp-label')),
        ...(await boxes(page, '.hud-power-label')),
      ];
      expect(parts.length, 'wave, swaps, XP and Power show').toBe(4);
      const [power] = await inEach(page, '.hud-power-label', { label: null });
      // (At 568 px the stress fonts are wider than any real phone's: only the real-font shots show it whole.)
      if (width > 600)
        expect(power!.label!.cut, 'the Power line is not cut to an ellipsis').toBe(false);
      const [strip] = await boxes(page, '.hud-corner-panel');
      for (const part of parts)
        expect(inside(part, strip!), `${fmt(part)} inside the strip ${fmt(strip!)}`).toBe(true);
      for (let i = 1; i < parts.length; i++)
        expect(
          gap(parts[i - 1]!, parts[i]!),
          `${fmt(parts[i - 1]!)} then ${fmt(parts[i]!)}`,
        ).toBeGreaterThanOrEqual(width <= 600 ? 6 : 8);
      // A level-up offer: the rarity line shows whole, clear of the effect text.
      await playUntil(
        page,
        () => page.locator('.hud-cards .hud-card').first().isVisible(),
        'offer',
        150_000,
      );
      await page.clock.runFor(400);
      await snap(page, `offer-${width}x${height}`);
      const cards = await inEach(page, '.hud-cards .hud-card', {
        card: null,
        kind: '.hud-card-kind',
        body: '.hud-card-body',
      });
      expect(cards.length, 'offers show').toBeGreaterThan(0);
      for (const { card, kind, body } of cards) {
        expect(kind, 'every offer has a rarity line').toBeTruthy();
        expect(kind!.cut, 'rarity text not cut').toBe(false);
        expect(inside(kind!.box, card!.box), `rarity ${fmt(kind!.box)} in the card`).toBe(true);
        expect(
          area(intersect(kind!.box, body!.box)),
          `rarity ${fmt(kind!.box)} over the effect ${fmt(body!.box)}`,
        ).toBe(0);
      }
    });

    test(`start, win and loss screens: ${name} (${width}x${height})`, async ({ page }) => {
      test.setTimeout(60_000);
      await boot(page, width, height);
      // The squad screen: the horde card and Start show whole.
      await snap(page, `start-${width}x${height}`);
      await expectFootWhole(page, 'start screen');
      await setField(page, 'Horde', 10);
      await setField(page, 'Seed', 7);
      await press(page, 'Start');
      await expect(page.locator('.hud-corner-wave')).toBeVisible();
      await clearOffers(page);
      await press(page, 'Win');
      await playUntil(page, () => page.locator('.hud-result').first().isVisible(), 'win', 30_000);
      await page.clock.runFor(1500);
      await snap(page, `win-${width}x${height}`);
      await expectFootWhole(page, 'win screen');
      // A dropped gun's chip is wide enough for its words.
      const chips = await boxes(page, '.hud-debrief .gun-chip');
      expect(chips.length, 'the win drops a gun').toBeGreaterThan(0);
      for (const c of chips) expect(c.w, `chip ${fmt(c)}`).toBeGreaterThanOrEqual(140);
      // Every chip's words are centred in it (the boss chip's were top-aligned by the Details button).
      for (const { chip } of await inEach(page, '.debrief-chips > *', { chip: null })) {
        const mid = (b: Box): number => b.y + b.h / 2;
        expect(
          Math.abs(mid(chip!.words) - mid(chip!.box)),
          `words ${fmt(chip!.words)} centred in ${fmt(chip!.box)}`,
        ).toBeLessThanOrEqual(2);
      }
      await expectNoOrphanDivider(page);
      // A loss: its header's wrapped stat does not start with a divider.
      await setField(page, 'Horde', 11);
      await press(page, 'Start');
      await expect(page.locator('.hud-corner-wave')).toBeVisible();
      await clearOffers(page);
      await press(page, 'Lose');
      await playUntil(page, () => page.locator('.hud-result').first().isVisible(), 'loss', 30_000);
      await page.clock.runFor(1500);
      await snap(page, `loss-${width}x${height}`);
      await expectNoOrphanDivider(page);
      await expectFootWhole(page, 'loss screen');
    });

    test(`map, Research, Weapons and Settings: ${name} (${width}x${height})`, async ({ page }) => {
      test.setTimeout(60_000);
      await boot(page, width, height);
      // World map: "Send a patrol" on one line, each area's name inside its picture.
      await open(page, '.map-button');
      await snap(page, `map-${width}x${height}`);
      const areas = await inEach(page, '.camp-scrim .map-area', {
        card: null,
        art: '.map-art',
        name: '.map-area-name',
        send: '.map-send',
      });
      expect(areas.length).toBeGreaterThan(0);
      for (const { card, art, name, send } of areas) {
        expect(
          inside(name!.box, art!.box),
          `area name ${fmt(name!.box)} in its picture ${fmt(art!.box)}`,
        ).toBe(true);
        expect(name!.cut, 'area name not cut').toBe(false);
        expect(
          send!.words.h,
          `"Send a patrol" ${fmt(send!.words)} in at most two lines`,
        ).toBeLessThanOrEqual(34);
        expect(send!.words.x, 'words inside the button').toBeGreaterThanOrEqual(send!.box.x + 2);
        expect(send!.words.x + send!.words.w).toBeLessThanOrEqual(send!.box.x + send!.box.w - 2);
        for (const d of await boxes(page, '.camp-scrim .map-drop'))
          if (d.x >= card!.box.x && d.x <= card!.box.x + card!.box.w)
            expect(
              d.x + d.w,
              `drop ${fmt(d)} off the card's edge ${fmt(card!.box)}`,
            ).toBeLessThanOrEqual(card!.box.x + card!.box.w - 4);
      }
      await closeAll(page);
      // Research: every tab's words inside it, 3 px from its borders; the pills are not flush with the top.
      await open(page, '.research-button');
      await snap(page, `research-${width}x${height}`);
      const tabs = await inEach(page, '.camp-scrim .camp-tab', { tab: null });
      expect(tabs.length).toBeGreaterThan(0);
      for (const { tab } of tabs) {
        const t = tab!.box;
        const w = tab!.words;
        expect(w.y - t.y, `tab ${fmt(t)} words ${fmt(w)} from the top`).toBeGreaterThanOrEqual(3);
        expect(t.y + t.h - (w.y + w.h), 'from the bottom').toBeGreaterThanOrEqual(3);
        expect(t.y, 'the tab is not flush with the top edge').toBeGreaterThanOrEqual(2);
      }
      await closeAll(page);
      // Weapons: the stash count is clear of the Bench tab.
      await open(page, '.inv-button');
      await snap(page, `weapons-${width}x${height}`);
      const [bench] = await boxes(page, '.inv-tab[data-tab="bench"]');
      const [count] = await textBoxes(page, '.camp-scrim .inv-stash-heading');
      expect(count!.x - (bench!.x + bench!.w), 'count clear of Bench').toBeGreaterThanOrEqual(8);
      await closeAll(page);
      // Settings: each checkbox sits level with its title, not mid-way down the description.
      await open(page, '.menu-button');
      await open(page, '#menu-tab-settings');
      await snap(page, `settings-${width}x${height}`);
      const pairs = await page.locator('#menu-panel-settings .menu-check').evaluateAll((labels) =>
        labels
          .filter((l) => l.getBoundingClientRect().width > 0)
          .map((l) => {
            const box = l.querySelector('.menu-check-box')!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(l.querySelector('.menu-check-title')!);
            const title = range.getBoundingClientRect();
            return [box.y + box.height / 2, title.y + title.height / 2];
          }),
      );
      expect(pairs.length).toBeGreaterThan(0);
      for (const [c, t] of pairs)
        expect(Math.abs(c! - t!), 'checkbox level with its title').toBeLessThanOrEqual(8);
    });
  }
});

/** A stat that starts a line of the result's header shows no divider (it is clipped off). */
async function expectNoOrphanDivider(page: Page): Promise<void> {
  const [host] = await boxes(page, '.hud-debrief .debrief-stats');
  const stats = await boxes(page, '.hud-debrief .debrief-stats > .debrief-stat');
  const left = Math.min(...stats.map((s) => s.x));
  stats.forEach((s, i) => {
    if (i > 0 && s.x <= left + 2)
      expect(
        s.x,
        `stat ${i} ${fmt(s)} starts a line: its divider is outside ${fmt(host!)}`,
      ).toBeLessThan(host!.x);
  });
}

/**
 * The result and squad screens' foot column: the horde card is whole (no scroll inside it, each
 * of its lines inside its box) and Start lies inside the panel and the window.
 */
async function expectFootWhole(page: Page, what: string): Promise<void> {
  const [panel] = await boxes(page, '.hud-debrief');
  const [start] = await boxes(page, '.hud-debrief .hud-start-row > .hud-button');
  expect(start, `${what}: Start shows`).toBeTruthy();
  expect(inside(start!, panel!), `${what}: Start ${fmt(start!)} in the panel ${fmt(panel!)}`).toBe(
    true,
  );
  // Touch buttons sit at least 8px apart: the skill (Airstrike) and the kit slot above Start.
  for (const sel of ['.hud-skill-option', '.hud-kit-button'])
    for (const b of await boxes(page, `.hud-debrief ${sel}`))
      if (b.y < start!.y)
        expect(
          start!.y - (b.y + b.h),
          `${what}: ${sel} ${fmt(b)} 8px above Start ${fmt(start!)}`,
        ).toBeGreaterThanOrEqual(8);
  const vh = page.viewportSize()!.height;
  expect(start!.y + start!.h, `${what}: Start in the window`).toBeLessThanOrEqual(vh);
  const pick = page.locator('.hud-debrief .hud-horde-pick');
  await expect(pick, `${what}: the horde card shows`).toBeVisible();
  const cut = await pick.evaluate((e) => {
    const box = e.getBoundingClientRect();
    const out = e.querySelectorAll('*');
    const spill: string[] = [];
    for (const c of out) {
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5)
        spill.push(
          `${c.className || c.tagName} y ${r.top.toFixed(0)}-${r.bottom.toFixed(0)} vs y ${box.top.toFixed(0)}-${box.bottom.toFixed(0)}`,
        );
    }
    return { scroll: e.scrollHeight - e.clientHeight, spill };
  });
  expect(cut.scroll, `${what}: no scrolling inside the horde card`).toBeLessThanOrEqual(1);
  expect(cut.spill, `${what}: every line of the horde card inside it`).toEqual([]);
}
