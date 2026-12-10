/// <reference types="node" />
// ID-291: Gunship Run at every screen shape. Real Chromium measures the built game, muted, from a seeded
// save with Gunship Run researched and picked beside the Airstrike: both buttons and both Auto pills show
// inside the view, not over each other, 44 px tall on the phone; the helicopter's whole box, rotor disc
// included, hovering by the wall with its door gun aimed at a fire spot in a far corner, is inside the view
// and clear of the HUD (the topmost thing at its edges is the canvas), with the door gun's mount inside
// that box (ID-371; its barrel end is checked in gunshipdraw.test.ts); a tap on its button calls it (its cooldown starts, no aim is armed).
// The five Research tabs' pills are measured in research-art.spec.ts.
import { devices, expect, test, type Page } from '@playwright/test';
import { recruit } from '../src/core/camp.ts';
import { FIELD, SKILLS } from '../src/core/data.ts';
import { newGame } from '../src/core/game.ts';
import type { Gunship } from '../src/core/hordetypes.ts';
import { gunshipAt } from '../src/ui/gunship.ts';
import { FIGHT_FRAME, HUD_SPACE, project, type Camera } from '../src/ui/projection.ts';
import { encodeSave } from '../src/storage/save.ts';
import { openIntro, pauseClock } from './helpers.ts';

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
  ['iPhone SE landscape 667', 667, 375],
  ['phone landscape 844', 844, 390],
  ['phone landscape 932', 932, 430],
];

const NOW = 1_800_000_000_000;
const SEED = (() => {
  const g = newGame('horde');
  return {
    ...g,
    hordeNumber: 3,
    roster: [recruit(1), recruit(2)],
    camp: { ...g.camp, recruits: 2 },
    tech: ['gunship' as const],
    skillPick: ['airstrike' as const, 'gunship' as const],
  };
})();

/** Starts the fight from the seeded save and returns the camera the game frames it with. */
async function fight(page: Page, width: number, height: number): Promise<Camera> {
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.save', raw);
    },
    encodeSave(SEED, NOW),
  );
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  const start = page.getByRole('button', { name: /^Start Normal \d+$/ });
  await start.click();
  await expect(start).toBeHidden();
  await expect(page.locator('.hud-fight-bar')).toBeVisible();
  return JSON.parse(
    (await page.locator('canvas[data-fight-camera]').getAttribute('data-fight-camera'))!,
  );
}

/** The topmost element at a screen point that takes pointer events (the canvas counts). */
async function topAt(page: Page, x: number, y: number): Promise<string> {
  return page.evaluate(
    ([px, py]) => {
      const hit = document.elementsFromPoint(px!, py!).find((e) => {
        const s = getComputedStyle(e);
        return s.pointerEvents !== 'none' || e.tagName === 'CANVAS';
      });
      return hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : 'nothing';
    },
    [x, y],
  );
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const boxOf = (page: Page, selector: string): Promise<Rect[]> =>
  page.locator(selector).evaluateAll((els) =>
    els
      .filter((e) => !(e as HTMLElement).hidden)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
  );
const apart = (a: Rect, b: Rect): boolean =>
  a.x + a.w <= b.x + 0.5 ||
  b.x + b.w <= a.x + 0.5 ||
  a.y + a.h <= b.y + 0.5 ||
  b.y + b.h <= a.y + 0.5;

async function check(page: Page, width: number, height: number, phone: boolean): Promise<void> {
  const cam = await fight(page, width, height);
  // Both skills and both Auto pills on the bar, inside the view, none over another.
  await expect(page.locator('.hud-skill:visible')).toHaveCount(2);
  const buttons = await boxOf(page, '.hud-skill');
  const pills = await boxOf(page, '.hud-auto-pill');
  expect(buttons, 'two skill buttons').toHaveLength(2);
  expect(pills, 'two Auto pills').toHaveLength(2);
  for (const b of [...buttons, ...pills]) {
    expect(b.x, 'inside the view').toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(width + 0.5);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.h).toBeLessThanOrEqual(height + 0.5);
  }
  if (phone)
    for (const b of buttons)
      expect(
        b.h,
        `phone buttons are tall enough: ${JSON.stringify(buttons)}`,
      ).toBeGreaterThanOrEqual(44);
  expect(apart(buttons[0]!, buttons[1]!), 'the buttons do not overlap').toBe(true);
  expect(apart(pills[0]!, pills[1]!), 'the pills do not overlap').toBe(true);
  // The helicopter hovering by the wall, its door gun aimed at a fire spot in each far corner.
  // The helicopter keeps clear of HUD_SPACE's bands on every shell (the render uses it as it is).
  const space = HUD_SPACE;
  const view = { w: width, h: height };
  for (const corner of [
    { x: FIGHT_FRAME.right, y: 0 },
    { x: FIGHT_FRAME.right, y: FIELD.height },
    { x: 300, y: FIELD.height / 2 },
  ]) {
    const g: Gunship = { from: 1, until: 7, lookAt: 1.5, ...corner };
    const spot = project(corner, cam);
    expect(spot.sx, 'the fire spot is on screen').toBeLessThanOrEqual(width);
    expect(spot.sy, 'the fire spot is on screen').toBeLessThanOrEqual(height);
    for (const time of [1, 4, 7]) {
      const look = gunshipAt({ layers: [{ x: 160 }] as never, time }, g, cam, view, space)!;
      const { left, top, right, bottom } = look.box;
      const at = `${width}x${height} t${time} corner ${corner.x},${corner.y}`;
      expect(left, at).toBeGreaterThanOrEqual(0);
      expect(right, at).toBeLessThanOrEqual(width);
      expect(look.mount.sx, `${at}: the door gun in the box`).toBeGreaterThan(left);
      expect(look.mount.sx, at).toBeLessThan(right);
      expect(look.mount.sy, at).toBeGreaterThan(top);
      expect(look.mount.sy, at).toBeLessThan(bottom);
      expect(top, at).toBeGreaterThanOrEqual(space.top - 0.5);
      // Over the skill bar: its top edge, measured.
      const bar = Math.min(...buttons.map((b) => b.y));
      expect(bottom, at).toBeLessThanOrEqual(Math.max(bar, height - space.bottom) + 0.5);
      for (const [x, y] of [
        [left + 2, top + 2],
        [right - 2, top + 2],
        [left + 2, bottom - 2],
        [right - 2, bottom - 2],
        [(left + right) / 2, (top + bottom) / 2],
      ] as const) {
        expect(await topAt(page, x, y), `${at} at ${x.toFixed(0)},${y.toFixed(0)}`).toMatch(
          /^canvas/,
        );
      }
    }
  }
  // A tap on Gunship Run's button calls it at once: no aim is armed, its cooldown starts.
  const gun = page.locator('.hud-skill').nth(1);
  await gun.click();
  await expect(page.locator('.hud-aim-caption:not([hidden])')).toHaveCount(0);
  await expect(gun).toBeDisabled();
  expect(SKILLS.gunship.cooldown).toBeGreaterThan(SKILLS.gunship.stay);
}

for (const [name, width, height] of SHAPES) {
  test(`Gunship Run: two skills on the bar, the helicopter clear of the HUD: ${name} (${width}x${height})`, async ({
    page,
  }) => {
    await check(page, width, height, false);
  });
}

test.describe('phone shell', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [name, width, height] of PHONES) {
    test(`Gunship Run: two skills on the bar, the helicopter clear of the HUD: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await check(page, width, height, true);
    });
  }
});

// --- Field Repairs on the phone rail with two skills (ID-291) ---
// Reached through the game's own debug panel on a paused page clock: the seeded save picks the skills, the
// panel starts the fight and grants Repair Crew (the card that leaves Field Repairs a charge).
const T0 = 1_800_000_000_000;
const PHONE_PROFILES = [
  ['iPhone SE landscape', devices['iPhone SE landscape']],
  ['iPhone 15 landscape', devices['iPhone 15 landscape']],
  ['iPhone 16 Pro Max landscape', devices['iPhone 16 Pro Max landscape']],
  [
    'phone landscape 862x303',
    { viewport: { width: 862, height: 303 }, hasTouch: true, isMobile: true },
  ],
] as const;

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

async function repairsFight(page: Page, pick: ('airstrike' | 'gunship')[]): Promise<Camera> {
  await pauseClock(page, T0);
  await page.addInitScript(
    (raw) => {
      localStorage.setItem('idle-defender.mute', '1');
      localStorage.setItem('idle-defender.how-to-seen', '1');
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('idle-defender.debug.save', raw);
    },
    // Horde 20's boss beaten: Repair Crew then also leaves a Field Repairs use (ID-352).
    encodeSave({ ...SEED, skillPick: pick, hordeNumber: 21 }, T0),
  );
  await page.goto('/?debug=1');
  await expect(page.locator('.intro-title-page')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('.research-button').waitFor();
  await page.locator('.debug-badge').click();
  await page.clock.runFor(500);
  await page.evaluate(() => {
    document.querySelector<HTMLInputElement>('.debug-panel input[aria-label="Horde"]')!.value = '3';
    document.querySelector<HTMLInputElement>('.debug-panel input[aria-label="Seed"]')!.value = '7';
  });
  await press(page, 'Start');
  await page.clock.runFor(2000);
  await expect(page.locator('.hud-skill:visible')).toHaveCount(pick.length);
  // Repair Crew is only on offer once the wall has taken damage: the fight runs until the panel lists it.
  const listed = (): Promise<boolean> =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLOptionElement>(
          '.debug-panel select[aria-label="Card"] option',
        ),
      ].some((o) => o.value === 'repair-crew'),
    );
  for (let i = 0; i < 180 && !(await listed()); i++) await page.clock.runFor(1000);
  expect(await listed(), 'Repair Crew listed once the wall is hurt').toBe(true);
  // The card, through the panel's Grant.
  await page.evaluate(() => {
    document.querySelector<HTMLSelectElement>('.debug-panel select[aria-label="Card"]')!.value =
      'repair-crew';
  });
  await press(page, 'Grant');
  await page.clock.runFor(500);
  await expect(page.locator('.hud-repairs:visible')).toHaveCount(1);
  // Hide the panel and its badge so they cover nothing.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.debug-panel, .debug-badge { visibility: hidden !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  return JSON.parse(
    (await page.locator('canvas[data-fight-camera]').getAttribute('data-fight-camera'))!,
  );
}

const rectOf = (page: Page, selector: string): Promise<Rect> =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
const meet = (a: Rect, b: Rect): boolean => !apart(a, b);

test.describe('Field Repairs on the phone rail (ID-291)', () => {
  for (const [name, profile] of PHONE_PROFILES) {
    test.describe(name, () => {
      test.use({
        viewport: profile.viewport,
        hasTouch: profile.hasTouch,
        isMobile: profile.isMobile,
      });

      test(`two skills: Repairs stands left of the rail, 44 px, 8 px clear, over nothing: ${name}`, async ({
        page,
      }) => {
        const cam = await repairsFight(page, ['airstrike', 'gunship']);
        const view = page.viewportSize()!;
        // The caption (an armed Airstrike) and the note (Auto toggled) show beside the rail too.
        await page.evaluate(() => {
          document.querySelector<HTMLElement>('.hud-skill')!.click();
          document.querySelector<HTMLElement>('.hud-auto-pill')!.click();
        });
        await page.clock.runFor(200);
        const repairs = await rectOf(page, '.hud-repairs');
        expect(repairs.w, 'Repairs is 44 px wide').toBeGreaterThanOrEqual(44);
        expect(repairs.h, 'Repairs is 44 px tall').toBeGreaterThanOrEqual(44);
        const rail = [
          ...(await boxOf(page, '.hud-shop .hud-skill')),
          ...(await boxOf(page, '.hud-speed-button')),
          ...(await boxOf(page, '.scrap-chip')),
        ];
        for (const b of rail) {
          expect(apart(repairs, b), `Repairs clear of the rail button at ${b.x},${b.y}`).toBe(true);
          expect(
            b.x - (repairs.x + repairs.w),
            'Repairs is 8 px from the rail',
          ).toBeGreaterThanOrEqual(8 - 0.5);
        }
        expect(repairs.x, 'inside the view').toBeGreaterThanOrEqual(0);
        expect(repairs.y + repairs.h, 'inside the view').toBeLessThanOrEqual(view.height + 0.5);
        // Caption, note and hint: none over Repairs or over each other.
        const words = [
          ...(await boxOf(page, '.hud-aim-caption:not([hidden])')),
          ...(await boxOf(page, '.hud-auto-note:not([hidden])')),
          ...(await boxOf(page, '.hud-strike-hint:not([hidden])')),
        ];
        for (const w of words)
          expect(apart(repairs, w), 'a caption or note over Repairs').toBe(true);
        for (let i = 0; i < words.length; i++)
          for (let j = i + 1; j < words.length; j++)
            expect(apart(words[i]!, words[j]!), 'two notes over each other').toBe(true);
        // The helicopter at a far-corner fire spot stays clear of Repairs.
        for (const corner of [
          { x: FIGHT_FRAME.right, y: 0 },
          { x: FIGHT_FRAME.right, y: FIELD.height },
        ]) {
          const g: Gunship = { from: 1, until: 7, lookAt: 1.5, ...corner };
          const look = gunshipAt({ layers: [{ x: 160 }] as never, time: 4 }, g, cam, {
            w: view.width,
            h: view.height,
          })!;
          const box = {
            x: look.box.left,
            y: look.box.top,
            w: look.box.right - look.box.left,
            h: look.box.bottom - look.box.top,
          };
          expect(apart(box, repairs), 'the helicopter over Repairs').toBe(true);
        }
      });

      test(`one skill: Repairs keeps its place in the rail: ${name}`, async ({ page }) => {
        await repairsFight(page, ['airstrike']);
        const repairs = await rectOf(page, '.hud-repairs');
        const strike = await rectOf(page, '.hud-shop .hud-skill');
        expect(repairs.x, 'in the rail, over the Airstrike').toBeCloseTo(strike.x, 0);
        expect(repairs.y + repairs.h).toBeLessThanOrEqual(strike.y + 0.5);
        expect(meet(repairs, strike)).toBe(false);
      });
    });
  }
});
