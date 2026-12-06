/// <reference types="node" />
// ID-339: a timed horde's HUD and result screens (design "Timed hordes", part 1 and 6) stay whole at
// desktop 16:10, 16:9 and 21:9, iPad (landscape and portrait) and phone sizes: mid-clock, in the
// surge's 3-2-1 warning and its banner, at 0:00 ("Jump to 0:00"), in overtime, with three boss bars,
// and on the win and the loss screens. ID-366: the clock is 2:30 (a boss horde 3:30), so the fights jump to a clock time
// (the debug panel's "Set clock") instead of playing it: the countdown starts at 2:30 / 3:30, the Horrors come at
// 47, 82 and 117 s, the last surge's warning and banner are at the clock's end, and the result says Held 2:30 / 3:30. The fight is a real one, started from the debug panel, muted, on a page
// clock the test runs by hand. The default-path test at the end asserts the page's text has no "wave". Each size is measured with Verdana and 0.03em letter-spacing forced on (the Linux fonts of
// CI are wider than the Mac's), and a line that should not be cut keeps 10 px of room.
// `SHOTS_DIR=<dir>` also saves a JPEG of each state (the designer review's screenshots).
import { expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { pauseClock, playUntil } from './helpers.ts';

const SHAPES: readonly [string, number, number, boolean][] = [
  ['desktop 16:10', 1440, 900, false],
  ['desktop 16:9', 1920, 1080, false],
  ['desktop 21:9', 2560, 1080, false],
  ['iPad landscape', 1024, 768, false],
  ['iPad portrait', 768, 1024, false],
  ['phone landscape 862', 862, 303, true],
  ['iPhone 15 landscape', 852, 393, true],
  ['iPhone 16 Pro Max landscape', 956, 440, true],
  ['phone landscape 812', 812, 375, true],
  ['phone landscape 667', 667, 375, true],
  ['phone landscape 568', 568, 320, true],
];

const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);
/** Horde 5 has one surge (144-150 s of 150); Horde 30 is a boss horde with three Horrors (47, 82, 117 s of 210) and four surges. */
const SURGE_HORDE = 5;
const BOSS_HORDE = 30;

function camp(): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: BOSS_HORDE,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
  };
}
const SAVE = encodeSave(camp(), T0);
// A save the reader rejects would make the page start a new game: fail here instead.
if (decodeSave(SAVE)?.game.hordeNumber !== BOSS_HORDE) throw new Error('save rejected');
/** The same camp with a plain horde next (its squad screen shows the 2:30 clock chip). */
const SAVE_PLAIN = encodeSave({ ...camp(), hordeNumber: SURGE_HORDE }, T0);
if (decodeSave(SAVE_PLAIN)?.game.hordeNumber !== SURGE_HORDE) throw new Error('save rejected');

/** Presses a debug panel button by its first words (the panel may be out of sight). */
const press = async (page: Page, text: string): Promise<void> => {
  // The panel's buttons follow the game on the page's frames: let one pass first.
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

async function boot(page: Page, width: number, height: number, save = SAVE): Promise<void> {
  await page.setViewportSize({ width, height });
  await pauseClock(page, T0);
  await page.addInitScript((raw) => {
    localStorage.setItem('idle-defender.mute', '1');
    localStorage.setItem('idle-defender.how-to-seen', '1');
    localStorage.setItem('idle-defender.airstrike-hint-seen', '1');
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.debug.save', raw);
  }, save);
  await page.goto('/?debug=1');
  await expect(page.locator('.intro-title-page')).toBeVisible();
  await page.waitForFunction(() => {
    const a = document.querySelector<HTMLImageElement>('.intro-art.intro-art-on');
    return !!a && a.complete && a.naturalWidth > 0;
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('.research-button').waitFor();
  await page.locator('.debug-badge').click();
  // The panel redraws on the next frames of the (paused) page clock.
  await page.clock.runFor(500);
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; } .debug-panel, .debug-badge { visibility: hidden !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** Jumps the fight's clock forward to `t` seconds (the debug panel's "Set clock", ID-366). */
async function jumpTo(page: Page, t: number): Promise<void> {
  await setField(page, 'Clock time', t);
  await press(page, 'Set clock');
}

async function start(page: Page, horde: number): Promise<void> {
  await setField(page, 'Horde', horde);
  await setField(page, 'Seed', 7);
  await press(page, 'Start');
  await expect(page.locator('.hud-corner-wave')).toBeVisible();
}

/** The squad screen's words for the next horde (the start panel's lines and chips, wherever they sit on the page). */
const squadWords = (page: Page): Promise<string> =>
  page.evaluate(() => document.querySelector('.hud-result')?.textContent ?? '');

/** Runs the page clock on until `selector` shows (the result screen comes with a frame). */
const shown = (page: Page, selector: string): Promise<void> =>
  playUntil(page, () => page.locator(selector).first().isVisible(), selector, 30_000);

/** The corner's line, whole. */
const lineOf = (page: Page): Promise<string> =>
  page.locator('.hud-corner-wave').evaluate((e) => e.textContent ?? '');
/** Seconds left on the clock line (m:ss), or null once it reads "Clear the field". */
async function leftOf(page: Page): Promise<number | null> {
  const m = /(\d+):(\d\d)/.exec(await lineOf(page));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** A card offer is answered (the fight clock stops for it) with the first card. */
async function pickIfOffered(page: Page): Promise<void> {
  const card = page.locator('.hud-cards .hud-card').first();
  if (await card.isVisible()) await card.evaluate((e) => (e as HTMLElement).click());
}
/** Answers every level-up offer that is up, so the HUD under it is what gets measured and shot. */
async function clearOffers(page: Page): Promise<void> {
  const card = page.locator('.hud-cards .hud-card').first();
  // Two quiet looks in a row: a pick can bring the next level-up on its heels.
  for (let calm = 0, i = 0; calm < 2 && i < 200; i++) {
    if (await card.isVisible()) {
      // Answered at once (the fight clock stands still for an offer, so no time passes under it).
      await card.evaluate((e) => (e as HTMLElement).click());
      calm = 0;
    } else calm++;
    await page.clock.runFor(20);
  }
}
const playTo = (page: Page, done: () => Promise<boolean>, what: string): Promise<void> =>
  playUntil(
    page,
    async () => {
      await pickIfOffered(page);
      return done();
    },
    what,
    400_000,
  );

interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
}
interface Seen {
  vw: number;
  vh: number;
  boxes: Record<string, Box>;
  lines: { sel: string; text: string; room: number; cut: boolean; fit: string }[];
  clipped: { sel: string; text: string }[];
  bossRows: number;
}

/** What is on screen now: the HUD's pieces, and every line of text that must not be cut. */
const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const shown = (e: Element): boolean => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const boxOf = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, r: r.right, b: r.bottom };
    };
    const boxes: Record<string, Box> = {};
    for (const [name, sel] of Object.entries({
      badge: '.hud-badge',
      corner: '.hud-corner-panel',
      boss: '.hud-boss',
      swarm: '.hud-swarm',
      warning: '.hud-warning',
      skip: '.hud-skip-chip',
      held: '.hud-held',
      speed: '.hud-speed',
      result: '.hud-result',
      cards: '.hud-cards',
    })) {
      const e = document.querySelector(sel);
      if (e && shown(e)) boxes[name] = boxOf(e);
    }
    // One line that must show whole: its words' width against its box, in px of room.
    const lines: Seen['lines'] = [];
    // The corner's line shares its row with the swaps chip: its room is the row's, less the chip.
    for (const e of document.querySelectorAll('.hud-corner-wave')) {
      if (!shown(e)) continue;
      const range = document.createRange();
      range.selectNodeContents(e);
      const row = e.parentElement!;
      const swaps = row.querySelector('.hud-corner-swaps');
      const taken = swaps && shown(swaps) ? swaps.getBoundingClientRect().width + 8 : 0;
      lines.push({
        sel: '.hud-corner-wave',
        text: e.textContent ?? '',
        room: row.getBoundingClientRect().width - taken - range.getBoundingClientRect().width,
        cut: e.scrollWidth > e.clientWidth + 1,
        fit: `${e.scrollWidth} in ${e.clientWidth}`,
      });
    }
    // A box of words (the result's chips and lines): every word inside its box, nothing scrolled off.
    const clipped: Seen['clipped'] = [];
    for (const e of document.querySelectorAll(
      '.hud-result .debrief-stats > *, .hud-result-head, .hud-result .debrief-callout',
    )) {
      if (!shown(e)) continue;
      const box = e.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(e);
      const out = [...range.getClientRects()].some(
        (w) =>
          w.width > 0 &&
          (w.left < box.left - 0.5 ||
            w.right > box.right + 0.5 ||
            w.top < box.top - 0.5 ||
            w.bottom > box.bottom + 0.5),
      );
      const cs = getComputedStyle(e);
      const scrolled =
        (cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) ||
        (cs.overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 1);
      if (out || scrolled) clipped.push({ sel: e.className, text: e.textContent ?? '' });
    }
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      boxes,
      lines,
      clipped,
      bossRows: document.querySelectorAll('.hud-boss-row:not([hidden])').length,
    };
  });

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));

/** The state is whole: inside the window, no two HUD pieces on each other, no line cut off. */
async function whole(page: Page, what: string, touch: boolean): Promise<Seen> {
  await clearOffers(page);
  const s = await seen(page);
  for (const [name, b] of Object.entries(s.boxes)) {
    const msg = `${what}: ${name} inside the window`;
    expect.soft(b.x, msg).toBeGreaterThanOrEqual(-0.5);
    expect.soft(b.y, msg).toBeGreaterThanOrEqual(-0.5);
    expect.soft(b.r, msg).toBeLessThanOrEqual(s.vw + 0.5);
    expect.soft(b.b, msg).toBeLessThanOrEqual(s.vh + 0.5);
  }
  // The pieces the fight HUD lays out side by side (the result panel and the offer replace the fight's view).
  const parts = ['badge', 'corner', 'boss', 'swarm', 'warning', 'held', 'speed', 'skip'].filter(
    (n) => s.boxes[n],
  );
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i]!;
      const b = parts[j]!;
      expect
        .soft(
          overlap(s.boxes[a]!, s.boxes[b]!),
          `${what}: ${a} ${JSON.stringify(s.boxes[a])} and ${b} ${JSON.stringify(s.boxes[b])} overlap`,
        )
        .toBeLessThan(2);
    }
  }
  for (const l of s.lines) {
    expect
      .soft(l.cut, `${what}: "${l.text}" (${l.sel}, ${l.fit}) is not cut to an ellipsis`)
      .toBe(false);
    // The phone shell sizes the line to its words and lets it give way first, so only the cut counts there.
    if (!touch) {
      expect
        .soft(l.room, `${what}: "${l.text}" (${l.sel}) keeps 10 px of room`)
        .toBeGreaterThanOrEqual(10);
    }
  }
  expect.soft(s.clipped, `${what}: nothing cut off`).toEqual([]);
  return s;
}

/**
 * The right edge (px) of the wall's pale concrete column, read off the painted canvases along a row
 * below the HUD: the survivors stand left of it, so the boss frame must start right of it.
 */
const wallRight = async (page: Page): Promise<number> => {
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (data) => {
    const bmp = await createImageBitmap(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
    );
    const k = bmp.width / innerWidth;
    const flat = document.createElement('canvas');
    flat.width = bmp.width;
    flat.height = bmp.height;
    const ctx = flat.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    const row = ctx.getImageData(0, Math.round(bmp.height * 0.85), bmp.width, 1).data;
    let edge = -1;
    let run = 0;
    // From past the left rail (44 px) to two fifths across.
    for (let x = Math.round(48 * k); x < bmp.width * 0.4; x++) {
      const [r, g, b] = [row[x * 4]!, row[x * 4 + 1]!, row[x * 4 + 2]!];
      const pale = Math.min(r, g, b) > 140 && Math.max(r, g, b) - Math.min(r, g, b) < 30;
      run = pale ? run + 1 : 0;
      if (run >= 3) edge = x / k;
    }
    return edge;
  }, png);
};

/** Saves the state as a JPEG when `SHOTS_DIR` is set. */
async function shot(page: Page, name: string, shape: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  await clearOffers(page);
  const slug = shape.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  await page.screenshot({ path: `${dir}/${name}-${slug}.jpg`, type: 'jpeg', quality: 85 });
}

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test(`the timed fight's HUD and result screens are whole: ${name} ${width}x${height}`, async ({
      page,
    }) => {
      test.setTimeout(100_000);
      await boot(page, width, height);
      // The next horde is Horde 30, a boss horde: its squad screen shows its clock chip (the "Hold for 3:30 and kill every boss."
      // line is in the panel's model and is pinned by hud-squad.test.ts; the page's text does not carry it).
      expect(await squadWords(page)).toContain('3:30 clock');
      await shot(page, 'squad-screen', name);

      await test.step('mid-clock', async () => {
        await start(page, SURGE_HORDE);
        // The countdown starts at 2:30 (a frame first: the corner shows the camp's next horde until the fight draws).
        await page.clock.runFor(500);
        expect(await lineOf(page)).toMatch(/^2:(30|29|28|27) · /);
        expect(await leftOf(page)).toBeGreaterThanOrEqual(146);
        await press(page, '×5');
        // Jump to 60 s (a minute and a half on the clock), then let it run a few seconds at ×5.
        await jumpTo(page, 60);
        await playTo(page, async () => ((await leftOf(page)) ?? 999) <= 85, 'a mid-clock moment');
        expect(await leftOf(page)).toBeGreaterThan(60);
        // The phone shell's corner has room for a shorter line only (see `clockLine`).
        expect(await lineOf(page)).toMatch(
          touch ? /^\d:\d\d · \d+ left$/ : /^\d:\d\d · \d+ on the field$/,
        );
        // The phone shell has one line in the top bar and no room for the bar under it.
        if (!touch) await expect(page.locator('.hud-corner-clock')).toBeVisible();
        await whole(page, 'mid-clock', touch);
        await shot(page, 'mid-clock', name);
      });

      await test.step('the surge: 3-2-1 warning, then the banner', async () => {
        // The one surge is the clock's last 6 s: jump to 12 s before the end, then play it in real time.
        await jumpTo(page, 138);
        await playTo(page, async () => ((await leftOf(page)) ?? 99) <= 12, 'the last seconds');
        await press(page, 'Game');
        // Real time for the surge: at ×5 the three seconds of banner pass in under a second of page time.
        await page.getByRole('button', { name: '1×' }).evaluate((e) => (e as HTMLElement).click());
        const swarm = page.locator('.hud-swarm');
        await playTo(page, () => swarm.isVisible(), 'the surge warning');
        await expect(page.locator('.hud-swarm-title')).toHaveText('Swarm incoming');
        await whole(page, 'surge warning', touch);
        await shot(page, 'surge-warning', name);
        // The banner shows on the clock; the line reads "Swarm" once the surge's first enemy is on
        // the field, a few frames later. The page clock is paused, so play on to both (polling
        // without running the clock could never see the line change: the CI failure).
        const swarmLine = touch ? /^Swarm · \d:\d\d$/ : /^Swarm · \d:\d\d · \d+ on the field$/;
        await playTo(
          page,
          async () =>
            (await swarm.isVisible()) &&
            (await page.locator('.hud-swarm-title').textContent()) === 'Swarm!' &&
            swarmLine.test(await lineOf(page)),
          'the surge banner and the Swarm line',
        );
        expect(await lineOf(page)).toMatch(swarmLine);
        await whole(page, 'surge banner', touch);
        await shot(page, 'surge-banner', name);
      });

      await test.step('0:00 and overtime', async () => {
        await press(page, 'Jump to 0:00');
        await playTo(
          page,
          async () => (await lineOf(page)).startsWith(touch ? '0:00' : 'Clear'),
          'the clock out',
        );
        expect(await lineOf(page)).toMatch(
          touch ? /^0:00 · \d+ left$/ : /^Clear the field · \d+ left$/,
        );
        await whole(page, '0:00', touch);
        await shot(page, 'overtime', name);
        await page.clock.runFor(3000);
        await whole(page, 'overtime, three seconds on', touch);
      });

      await test.step('the win screen', async () => {
        await press(page, 'Win');
        await shown(page, '.hud-result');
        await expect(page.locator('.hud-result .debrief-stats')).toContainText('Held 2:30');
        await expect(page.locator('.hud-boss')).toBeHidden();
        await whole(page, 'win screen', touch);
        await shot(page, 'win', name);
      });

      await test.step('three boss bars', async () => {
        await start(page, BOSS_HORDE);
        // A boss horde's clock starts at 3:30, with no Horror yet; they come at 47, 82 and 117 s.
        await page.clock.runFor(500);
        expect(await lineOf(page)).toMatch(/^3:(30|29|28|27) · /);
        expect(await leftOf(page)).toBeGreaterThanOrEqual(206);
        expect((await seen(page)).bossRows, 'no Horror at the start').toBe(0);
        // The wall is read on the calm field: after the jumps the crowd stands over it (667 and 568 wide).
        const wall = touch ? await wallRight(page) : 0;
        // 40 s: half a second of page time moves the clock about two seconds, so 46 would cross 47.
        await jumpTo(page, 40);
        await page.clock.runFor(500);
        expect((await seen(page)).bossRows, 'no Horror before 47 s').toBe(0);
        await press(page, '×5');
        for (const [at, rows] of [
          [48, 1],
          [83, 2],
          [118, 3],
        ] as const) {
          await jumpTo(page, at);
          await playTo(
            page,
            async () => (await seen(page)).bossRows === rows,
            `${rows} Horror(s) at ${at} s`,
          );
          expect((await seen(page)).bossRows).toBe(rows);
        }
        await press(page, 'Jump to 0:00');
        await playTo(page, async () => (await seen(page)).bossRows === 3, 'three bosses');
        await playTo(
          page,
          async () => (await lineOf(page)).startsWith(touch ? '0:00' : 'Clear'),
          'the clock out',
        );
        await expect(page.locator('.hud-boss-row:not([hidden])')).toHaveCount(3);
        expect(await lineOf(page)).toMatch(
          touch ? /^0:00 · \d+ left$/ : /^Clear the field · \d+ left$/,
        );
        if (touch) {
          // The phone's frame starts right of the wall and its survivors, not over them.
          expect(wall, 'the wall is found on the canvas').toBeGreaterThan(40);
          const box = await page.locator('.hud-boss').boundingBox();
          expect(box!.x, 'the boss frame starts right of the wall').toBeGreaterThanOrEqual(wall);
        }
        await whole(page, 'three boss bars', touch);
        await shot(page, 'three-bosses', name);
      });

      await test.step('the loss screen', async () => {
        await press(page, 'Lose');
        await shown(page, '.hud-result');
        await expect(page.locator('.hud-result .debrief-stats')).toContainText(
          /Held 3:30 · fell in overtime/,
        );
        // The panel would cover the bars on an iPad: they step aside while it shows.
        await expect(page.locator('.hud-boss')).toBeHidden();
        await whole(page, 'loss screen', touch);
        await shot(page, 'loss', name);
      });
    });
  });
}

/** The page's visible text has no "wave" (design "Timed hordes" part 6). */
const noWave = async (page: Page, what: string): Promise<void> => {
  const text = await page.evaluate(() => document.body.innerText);
  expect(text.length, `${what}: the page has text`).toBeGreaterThan(20);
  expect(text, `${what}: no "wave" in the page`).not.toMatch(/\bwaves?\b/i);
};

// ID-343: the default path: the clock on screen is the shipping fight; the page's text never says "wave" at the camp, mid-clock, in overtime, on a win
// and on a loss. Desktop 16:10, 16:9, 21:9, iPad and phone.
const DEFAULT_SHAPES = SHAPES.filter(([n]) =>
  [
    'desktop 16:10',
    'desktop 16:9',
    'desktop 21:9',
    'iPad landscape',
    'phone landscape 862',
  ].includes(n),
);
for (const [name, width, height, touch] of DEFAULT_SHAPES) {
  test.describe(`default path: ${name}`, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test(`the default fight reads a clock and never "wave": ${name} ${width}x${height}`, async ({
      page,
    }) => {
      test.setTimeout(100_000);
      await boot(page, width, height, SAVE_PLAIN);
      await noWave(page, 'the camp');
      expect(await squadWords(page)).toContain('2:30 clock');

      await start(page, SURGE_HORDE);
      await press(page, '×5');
      await jumpTo(page, 100);
      await playTo(page, async () => ((await leftOf(page)) ?? 999) <= 45, 'a mid-clock moment');
      expect(await lineOf(page)).toMatch(
        touch ? /^\d:\d\d · \d+ left$/ : /^\d:\d\d · \d+ on the field$/,
      );
      await clearOffers(page);
      await noWave(page, 'mid-clock');

      await press(page, 'Jump to 0:00');
      await playTo(
        page,
        async () => (await lineOf(page)).startsWith(touch ? '0:00' : 'Clear'),
        'the clock out',
      );
      await noWave(page, 'overtime');

      await press(page, 'Win');
      await shown(page, '.hud-result');
      await expect(page.locator('.hud-result .debrief-stats')).toContainText('Held 2:30');
      await noWave(page, 'the win screen');

      await start(page, BOSS_HORDE);
      await press(page, 'Lose');
      await shown(page, '.hud-result');
      await noWave(page, 'the loss screen');
    });
  });
}
