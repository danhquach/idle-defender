/// <reference types="node" />
// ID-340: a Hell boss's bar carries five skills, the squad skill last. On a timed fight (started from the
// debug panel's "Timed hordes" switch, muted, on a page clock the test runs by hand) the bar stays whole at
// desktop 16:10, 16:9 and 21:9, iPad and phone sizes: the five skills in the name with the squad skill
// (Toxic Bomb, Howl or Fling) never cut to an ellipsis, and again while each squad skill's word shows in
// the bar's pill during its wind-up. Each size is measured with Verdana and 0.03em letter-spacing forced on
// (the Linux fonts of CI are wider than the Mac's). `SHOTS_DIR=<dir>` also saves a JPEG of each state.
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
  ['phone landscape 862', 862, 303, true],
  ['phone landscape 568', 568, 320, true],
];

const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);
/**
 * Two boss hordes. Hell 30: four bosses, each with a Hell skill and a squad skill, five skills in all; Hell's rule
 * (no Poison pool with Toxic Bomb) leaves Howl and Fling there. Nightmare 30: three bosses with their trio and a
 * squad skill each, so Toxic Bomb shows too.
 */
const CASES = [
  { mode: 'hell', horde: 30, skills: 5, words: ['Howl!', 'Fling!'] },
  { mode: 'nightmare', horde: 30, skills: 4, words: ['Toxic Bomb!'] },
] as const;

function camp(mode: 'hell' | 'nightmare', horde: number): GameState {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 51,
    mode,
    modes: {
      nightmare: mode === 'nightmare' ? horde : 51,
      ...(mode === 'hell' ? { hell: horde } : {}),
    },
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
  };
}
const saveOf = (mode: 'hell' | 'nightmare', horde: number): string => {
  const save = encodeSave(camp(mode, horde), T0);
  // A save the reader rejects would make the page start a new game: fail here instead.
  if (decodeSave(save)?.game.mode !== mode) throw new Error('save rejected');
  return save;
};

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

async function boot(page: Page, width: number, height: number, save: string): Promise<void> {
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
  await press(page, 'Timed hordes');
  await page.clock.runFor(500);
  await expect(page.locator('.debug-panel button', { hasText: 'Timed hordes: on' })).toHaveCount(1);
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; } .debug-panel, .debug-badge { visibility: hidden !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** A card offer is answered (the fight clock stops for it) with the first card. */
async function pickIfOffered(page: Page): Promise<void> {
  const card = page.locator('.hud-cards .hud-card').first();
  if (await card.isVisible()) await card.evaluate((e) => (e as HTMLElement).click());
}

interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
}
interface Bar {
  name: string;
  head: string;
  tail: string;
  /** The tail's box inside the name's, and the pill's clear of the tail. */
  tailInside: boolean;
  pillClear: boolean;
  cue: string | null;
}
interface Seen {
  vw: number;
  vh: number;
  boxes: Record<string, Box>;
  bars: Bar[];
}

/** What is on screen now: the HUD's pieces and each boss bar's name in its two parts. */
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
    })) {
      const e = document.querySelector(sel);
      if (e && shown(e)) boxes[name] = boxOf(e);
    }
    const bars: Bar[] = [];
    for (const row of document.querySelectorAll('.hud-boss-row:not([hidden])')) {
      const name = row.querySelector('.hud-boss-name')!;
      const head = name.querySelector('.hud-boss-name-head')!;
      const tail = name.querySelector('.hud-boss-name-tail')!;
      const cue = row.querySelector('.hud-boss-cue');
      const hpText = row.querySelector('.hud-boss-hptext');
      const cueShown = cue && shown(cue) ? cue : null;
      const n = name.getBoundingClientRect();
      const t = tail.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(tail);
      const words = range.getBoundingClientRect();
      bars.push({
        name: name.textContent ?? '',
        head: head.textContent ?? '',
        tail: tail.textContent ?? '',
        tailInside:
          tail.textContent === '' ||
          (words.left >= n.left - 0.5 && words.right <= n.right + 0.5 && t.right <= n.right + 0.5),
        // 3 px of air between the words and the pill (and the HP text) beside them.
        pillClear:
          (!cueShown || cueShown.getBoundingClientRect().left >= words.right + 3) &&
          (!hpText || !shown(hpText) || hpText.getBoundingClientRect().left >= words.right + 3),
        cue: cueShown ? (cueShown.textContent ?? '') : null,
      });
    }
    return { vw: window.innerWidth, vh: window.innerHeight, boxes, bars };
  });

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));

/** The bar is whole: inside the window, clear of the other HUD pieces, the squad skill shown in full. */
async function whole(page: Page, what: string): Promise<Seen> {
  await pickIfOffered(page);
  const s = await seen(page);
  for (const [name, b] of Object.entries(s.boxes)) {
    const msg = `${what}: ${name} inside the window`;
    expect.soft(b.x, msg).toBeGreaterThanOrEqual(-0.5);
    expect.soft(b.y, msg).toBeGreaterThanOrEqual(-0.5);
    expect.soft(b.r, msg).toBeLessThanOrEqual(s.vw + 0.5);
    expect.soft(b.b, msg).toBeLessThanOrEqual(s.vh + 0.5);
  }
  const parts = ['badge', 'corner', 'boss', 'swarm', 'warning', 'held', 'speed', 'skip'].filter(
    (n) => s.boxes[n],
  );
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i]!;
      const b = parts[j]!;
      expect
        .soft(overlap(s.boxes[a]!, s.boxes[b]!), `${what}: ${a} and ${b} overlap`)
        .toBeLessThan(2);
    }
  }
  for (const bar of s.bars) {
    // The squad skill is last, and the bracket closes it.
    expect
      .soft(bar.tail, `${what}: ${bar.name} ends with a squad skill`)
      .toMatch(/(Toxic Bomb|Howl|Fling)\)$/);
    expect.soft(bar.tailInside, `${what}: "${bar.tail}" sits whole inside the name`).toBe(true);
    expect.soft(bar.pillClear, `${what}: the pill never covers "${bar.tail}"`).toBe(true);
  }
  return s;
}

/** Saves the state as a JPEG when `SHOTS_DIR` is set. */
async function shot(page: Page, name: string, shape: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  await pickIfOffered(page);
  const slug = shape.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  await page.screenshot({ path: `${dir}/${name}-${slug}.jpg`, type: 'jpeg', quality: 85 });
}

for (const [name, width, height, touch] of SHAPES) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, isMobile: touch });
    for (const { mode, horde, skills, words } of CASES) {
      test(`a ${mode} boss's bar keeps its ${skills} skills and the squad skill whole: ${name} ${width}x${height}`, async ({
        page,
      }) => {
        test.setTimeout(150_000);
        await boot(page, width, height, saveOf(mode, horde));
        await setField(page, 'Horde', horde);
        await setField(page, 'Seed', 7);
        await press(page, 'Start');
        await expect(page.locator('.hud-corner-wave')).toBeVisible();

        await test.step('the bar with its skills', async () => {
          await press(page, '×5');
          await press(page, 'Jump to 0:00');
          await playUntil(
            page,
            async () => {
              await pickIfOffered(page);
              return (await seen(page)).bars.length >= 1;
            },
            'a boss on the field',
            400_000,
          );
          const s = await whole(page, `${skills} skills`);
          // Names one comma apart: the trio, a Hell skill (Hell only) and the squad skill.
          expect(s.bars[0]!.name.split(',').length, s.bars[0]!.name).toBe(skills);
          await shot(page, `${mode}-bar`, name);
        });

        await test.step('each squad skill’s word in the pill, in its wind-up', async () => {
          // Real time from here, so a wind-up (1.2 s) is not stepped over.
          await press(page, 'Game');
          await page
            .getByRole('button', { name: '1×' })
            .evaluate((e) => (e as HTMLElement).click());
          const got = new Set<string>();
          await playUntil(
            page,
            async () => {
              await pickIfOffered(page);
              const s = await seen(page);
              for (const bar of s.bars) {
                if (
                  bar.cue &&
                  (words as readonly string[]).includes(bar.cue) &&
                  !got.has(bar.cue)
                ) {
                  got.add(bar.cue);
                  await whole(page, `${bar.cue} in the pill`);
                  await shot(page, `${mode}-${bar.cue.replace(/\W+/g, '').toLowerCase()}`, name);
                }
              }
              const result = page.locator('.hud-result');
              expect(
                await result.isVisible(),
                `the fight is still on: ${await result.innerText().catch(() => '')}`,
              ).toBe(false);
              return got.size === words.length;
            },
            `the squad skills' words (seen ${[...got].join(', ')})`,
            300_000,
          );
        });
      });
    }
  });
}
