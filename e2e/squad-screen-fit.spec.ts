/// <reference types="node" />
// ID-374: the squad screen between hordes with both skills (Airstrike, Gunship Run), both starting cards and a
// squad of 8 below Recommended Power (so the power line reads "… for 8" and its SHORT badge shows). Real
// Chromium, muted, the built game from a seeded save, at desktop 16:10, 16:9, 21:9, iPad and phone sizes, and
// again under wider (Linux, CI) fonts: every skill name sits whole inside its button, the power line's words and
// its badge sit inside the horde card, Start is on screen; on a phone the skill buttons and the starting-card
// buttons are at least 44 px tall and 8 px apart. Boxes and Range rects only, no scrollHeight (ID-285).
import { devices, expect, test, type Page } from '@playwright/test';
import { rollWeapon } from '../src/core/armoury.ts';
import { recruit } from '../src/core/camp.ts';
import { newGame, type GameState } from '../src/core/game.ts';
import { createRng } from '../src/core/rng.ts';
import { decodeSave, encodeSave } from '../src/storage/save.ts';
import { fmt, gap, inside, intersect, openIntro, rectOf, type Box } from './helpers.ts';

/** True when two boxes share some area. */
const overlaps = (a: Box, b: Box): boolean => {
  const i = intersect(a, b);
  return i.w > 0 && i.h > 0;
};

const NOW = 1_800_000_000_000;
function camp(): GameState {
  const g = newGame('horde');
  const ids = [1, 2, 3, 4, 5, 6, 7, 8];
  return {
    ...g,
    hordeNumber: 18,
    tech: ['gunship', 'incendiary-rounds', 'frag-grenades'],
    kit: { ammo: 'incendiary-rounds', throwable: 'frag-grenades' },
    slots: { squad: 2, stash: 0 },
    roster: ids.map((i) => ({
      ...recruit(i),
      loadout: {
        primary: rollWeapon(createRng(i), `h${i}`, 'smg', 'common'),
        secondary: null,
        item: null,
      },
    })),
    camp: { ...g.camp, recruits: 8 },
    skillPick: ['airstrike', 'gunship'],
  };
}
const RAW = encodeSave(camp(), NOW);
// A save the reader rejects would start a new game and test nothing: fail here instead.
if (!decodeSave(RAW)) throw new Error('save rejected');

const SHAPES: readonly [string, number, number][] = [
  ['desktop 16:10', 1440, 900],
  ['desktop 16:9', 1920, 1080],
  ['desktop 21:9', 2560, 1080],
  ['iPad landscape', 1024, 768],
  ['iPad portrait', 768, 1024],
];
const size = (d: keyof typeof devices): [number, number] => [
  devices[d]!.viewport.width,
  devices[d]!.viewport.height,
];
/** Phones in landscape run the phone shell (coarse pointer, at most 540 px tall). */
const PHONES: readonly [string, number, number][] = [
  ['iPhone SE landscape', ...size('iPhone SE landscape')],
  ['iPhone 15 landscape', ...size('iPhone 15 landscape')],
  ['iPhone 16 Pro Max landscape', ...size('iPhone 16 Pro Max landscape')],
  ['phone landscape 862', 862, 303],
  ['phone landscape 640', 640, 360],
];

/** Wider glyphs, as Linux fonts in CI (ID-285, ID-348). */
async function wideFonts(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '* { font-family: Verdana, sans-serif !important; letter-spacing: 0.03em !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/** The rect of an element's text (its contents, not its box). */
const textOf = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els.map((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const r = range.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
const boxesOf = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );

async function check(page: Page, width: number, height: number, phone: boolean, wide: boolean) {
  await page.addInitScript((raw) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('idle-defender.save', raw);
  }, RAW);
  await openIntro(page, width, height);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.hud-debrief .hud-skill-option')).toHaveCount(2);
  await expect(
    page.locator('.hud-debrief .hud-horde-power:not(.hud-horde-injury) .hud-horde-band'),
  ).toHaveText(/short/i);
  if (wide) await wideFonts(page);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  // Every skill name whole inside its button.
  const options = await boxesOf(page, '.hud-debrief .hud-skill-option');
  const names = await textOf(page, '.hud-debrief .hud-skill-option-name');
  expect(names).toHaveLength(2);
  names.forEach((n, i) =>
    expect(inside(n, options[i]!), `name ${fmt(n)} inside its button ${fmt(options[i]!)}`).toBe(
      true,
    ),
  );

  // The power line's words, its badge and the win cost line whole inside the horde card (the card
  // scrolls, so a line past its foot would be hidden), and none of them under a skill button.
  const card = await rectOf(page, '.hud-debrief .hud-horde-pick');
  const power = '.hud-debrief .hud-horde-power:not(.hud-horde-injury)';
  const parts: [string, Box][] = [
    ['the power words', (await textOf(page, `${power} .hud-horde-power-text`))[0]!],
    ['the SHORT badge', (await boxesOf(page, `${power} .hud-horde-band`))[0]!],
    ['the win cost', (await boxesOf(page, '.hud-debrief .hud-horde-injury'))[0]!],
    [
      'the win cost badge',
      (await boxesOf(page, '.hud-debrief .hud-horde-injury .hud-horde-band'))[0]!,
    ],
  ];
  for (const [what, b] of parts) {
    expect(inside(b, card), `${what} ${fmt(b)} inside the card ${fmt(card)}`).toBe(true);
    for (const o of options)
      expect(
        gap(b, o) > 0 || !overlaps(b, o),
        `${what} ${fmt(b)} clear of the skill ${fmt(o)}`,
      ).toBe(true);
  }

  // Start whole on screen.
  const start = await rectOf(page, '.hud-debrief .hud-start-row > .hud-button');
  expect(inside(start, { x: 0, y: 0, w: width, h: height }), `Start ${fmt(start)} on screen`).toBe(
    true,
  );

  if (phone) {
    const kit = await boxesOf(page, '.hud-debrief .hud-kit-button');
    for (const b of [...options, ...kit])
      expect(b.h, `${fmt(b)} tall enough to press`).toBeGreaterThanOrEqual(44);
    expect(gap(options[0]!, options[1]!), 'the skill buttons 8 px apart').toBeGreaterThanOrEqual(
      7.5,
    );
    expect(gap(kit[0]!, kit[1]!), 'the starting-card buttons 8 px apart').toBeGreaterThanOrEqual(
      7.5,
    );
    for (const o of options)
      for (const k of kit)
        expect(gap(o, k) >= 7.5, `skill ${fmt(o)} clear of ${fmt(k)}`).toBe(true);
  }
}

for (const wide of [false, true]) {
  const fonts = wide ? ', wide fonts' : '';
  for (const [name, width, height] of SHAPES)
    test(`Squad screen: two skills, a short squad of 8, all whole${fonts}: ${name} (${width}x${height})`, async ({
      page,
    }) => {
      await check(page, width, height, false, wide);
    });
  test.describe('phone shell', () => {
    test.use({ hasTouch: true, isMobile: true });
    for (const [name, width, height] of PHONES)
      test(`Squad screen: two skills, a short squad of 8, all whole${fonts}: ${name} (${width}x${height})`, async ({
        page,
      }) => {
        await check(page, width, height, true, wide);
      });
  });
}
