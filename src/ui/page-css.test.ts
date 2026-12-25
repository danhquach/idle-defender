// The UI kit's tokens (design §15, ID-056): colours live only in `:root`, every token a
// rule uses is defined, and the text colours meet WCAG AA on the surfaces they sit on.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOSS_LOOK } from './renderenemy.ts';
import { COLOR, WIND_COLOUR } from './renderbase.ts';
import { SHORT_TOUCH } from './landscape.ts';
import { HUD_SPACE_SHORT } from './projection.ts';
import { ENTRY_CSS, importedCss, readPageCss } from './pagecss-source.ts';

const css = readPageCss();

const rootBlock = /:root\s*{([^}]*)}/.exec(css)![1]!;
const rules = css.replace(/:root\s*{[^}]*}/, '').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = new Map(
  [...rootBlock.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
);

/** A token's colour (or a literal colour) as [r, g, b, alpha 0–1]. */
function rgba(name: string): [number, number, number, number] {
  const value = name.startsWith('--') ? tokens.get(name) : name;
  if (value === undefined) throw new Error(`no token ${name}`);
  // An alias (--class-badge-bg: var(--color-bg)) is its target's colour.
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  if (alias) return rgba(alias[1]!);
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [n >> 16, (n >> 8) & 255, n & 255, 1];
  }
  const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ (\d+)%)?\)$/.exec(value);
  if (!rgb) throw new Error(`${name} is not a colour: ${value}`);
  return [+rgb[1]!, +rgb[2]!, +rgb[3]!, rgb[4] === undefined ? 1 : +rgb[4] / 100];
}

/**
 * A see-through background over white: the lightest thing that can show through it,
 * so the worst case for light text over the field.
 */
function solid(name: string): [number, number, number] {
  const [r, g, b, a] = rgba(name);
  return [r, g, b].map((c) => c * a + 255 * (1 - a)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const contrast = (fg: string, bg: string): number => {
  const [a, b] = [luminance(solid(fg)), luminance(solid(bg))].sort((x, y) => y - x);
  return (a! + 0.05) / (b! + 0.05);
};

// Each text colour with every surface the page puts it on.
const TEXT_ON: Record<string, string[]> = {
  // The class badge's glyphs sit on its own plate (ID-254).
  '--class-light': ['--class-badge-bg'],
  '--class-medium': ['--class-badge-bg'],
  '--class-heavy': ['--class-badge-bg'],
  '--class-spread': ['--class-badge-bg'],
  '--color-text': [
    '--color-bg',
    '--color-surface-sunken',
    '--color-surface',
    '--color-surface-hover',
    '--color-surface-active',
    '--color-bar-bg',
    '--color-label-bg',
    '--color-toast-bg',
    '--color-panel-bg',
    '--color-menu-bg',
    '--color-danger-bg',
    '--color-danger-surface',
    '--color-warning-bg',
    '--color-boss-bg',
  ],
  '--color-text-muted': [
    '--color-bg',
    '--color-surface',
    '--color-surface-hover',
    '--color-panel-bg',
    '--color-menu-bg',
  ],
  '--color-text-subtle': [
    '--color-bg',
    '--color-surface',
    '--color-surface-hover',
    '--color-surface-active',
    '--color-panel-bg',
    '--color-menu-bg',
  ],
  '--color-text-disabled': ['--color-bg', '--color-surface', '--color-panel-bg'],
  '--color-text-faint': ['--color-bg'],
  '--color-text-on-accent': ['--color-accent', '--color-accent-hover'],
  '--color-cost-short': ['--color-surface', '--color-panel-bg'],
  '--color-reason': [
    '--color-surface',
    '--color-surface-hover',
    '--color-panel-bg',
    '--color-menu-bg',
  ],
  '--color-warn': ['--color-bg', '--color-warn-bg', '--color-menu-bg'],
  '--color-ok-text': ['--color-surface-sunken'],
  // The swarm banner, its countdown disc and the red wave line (ID-121).
  '--color-on-danger': ['--color-danger'],
  '--color-danger-text': ['--color-danger-bg', '--color-warning-bg', '--color-bar-bg'],
  '--color-synergy': ['--color-surface', '--color-surface-hover'],
  '--color-rare-text': ['--color-surface', '--color-surface-hover'],
  '--color-epic-text': ['--color-surface', '--color-surface-hover'],
  // Weapon names in the Inventory's rows (ID-079).
  '--rarity-rusty': ['--color-surface'],
  '--rarity-common': ['--color-surface'],
  '--rarity-military': ['--color-surface'],
  '--rarity-prototype': ['--color-surface'],
  '--rarity-relic': ['--color-surface'],
  // Gun grades (ID-305): names and tile text in orange and red.
  '--rarity-legendary': ['--color-surface', '--color-bg'],
  '--rarity-mythic': ['--color-surface', '--color-bg'],
};

describe('offer card motion (ID-103)', () => {
  it('turns every offer animation and transition off when the system asks for less motion', () => {
    const block = /@media \(prefers-reduced-motion: reduce\) {([\s\S]*?)\n}/.exec(css)?.[1] ?? '';
    // Each selector that sets a card animation elsewhere is matched here at least as strongly.
    for (const sel of [
      '.hud-card,',
      '.hud-card:not(.hud-card-picked)',
      '.hud-card-picked',
      '.hud-card-epic::after',
    ]) {
      expect(block, sel).toContain(sel);
    }
    expect(block).toMatch(/animation: none;\s*transition: none;/);
    expect(block).toMatch(/\.hud-card-epic::after {\s*display: none;/);
  });
});

describe('swarm alarm motion (ID-121)', () => {
  it('holds the swarm banner and glow still with the system setting or the game’s own', () => {
    // Every swarm rule that animates is one of these two.
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const animated = [
      ...bare.matchAll(/([^{}]*){[^}]*animation: hud-swarm-(?:pulse|glow) [^}]*}/g),
    ].map((m) => m[1]!.trim());
    expect(animated).toEqual(['.hud-swarm-hit', '.hud-swarm-edge']);
    const system = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) {([\s\S]*?)\n}/g)]
      .map((m) => m[1]!)
      .join('\n');
    expect(system).toMatch(/\.hud-swarm,\s*\.hud-swarm-edge,[^{]*{\s*animation: none;/);
    expect(css).toMatch(
      /:root\[data-reduce-motion\] \.hud-swarm,\s*:root\[data-reduce-motion\] \.hud-swarm-edge {\s*animation: none;/,
    );
    // Each beats the rule it stills: `.hud-swarm` (0,1,0) after `.hud-swarm-hit` (0,1,0),
    // and the attribute rules (0,3,0) on specificity.
    expect(css.lastIndexOf('animation: none')).toBeGreaterThan(css.indexOf('.hud-swarm-hit {'));
  });
});

describe('UI kit tokens (ID-056)', () => {
  it('keeps colour literals out of the component rules', () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(rules).not.toMatch(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i);
    // Named colours too (`transparent` is fine: it is no colour).
    expect(rules).not.toMatch(
      /:[^;{}]*\b(?:white|black|red|green|blue|yellow|orange|purple|pink|gr[ae]y|silver|gold|brown|cyan|magenta|maroon|navy|teal|olive|lime|aqua|fuchsia)\b/i,
    );
  });

  it('defines every token a rule uses', () => {
    const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!));
    // `--risk` is set per place by the world map's script; `--scrap-chip-w` is the Scrap
    // chip's measured width (ID-239), set by its script; `--strip-held` is set on `.hud`
    // inside the phone shell's block (ID-273) and read by the rules under it; `--cool` is the
    // Airstrike's cooldown left (0-100), set on its wrapper by the HUD's script (ID-275).
    // `--logi-row` is the Logistics chart's row height, set on the chart itself (ID-345).
    const set = ['--risk', '--scrap-chip-w', '--strip-held', '--cool', '--logi-row'];
    const missing = [...used].filter((t) => !tokens.has(t) && !set.includes(t));
    expect(missing).toEqual([]);
  });

  it('has a type scale of display and body sizes', () => {
    for (const t of ['--text-display-lg', '--text-display', '--text-title', '--text-body']) {
      expect(tokens.get(t)).toMatch(/^[\d.]+rem$/);
    }
    expect(parseFloat(tokens.get('--text-display')!)).toBeGreaterThan(
      parseFloat(tokens.get('--text-title')!),
    );
  });

  it.each(Object.entries(TEXT_ON).flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
    'puts %s on %s at WCAG AA (4.5:1) or better',
    (fg, bg) => {
      expect(contrast(fg!, bg!)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('draws the lock badge at 3:1 or better on a button (non-text contrast)', () => {
    expect(contrast('--color-text-muted', '--color-surface')).toBeGreaterThanOrEqual(3);
  });

  it('pins a few ratios, so a broken check cannot pass everything', () => {
    expect(contrast('--color-text', '--color-bg')).toBeCloseTo(12.15, 1);
    // The old faint grey failed AA on the page background.
    expect(contrast('#6f6b64', '--color-bg')).toBeLessThan(4.5);
  });
});

describe('the horde-only skill row on a phone (ID-100)', () => {
  it('hides the key tags and the version label while the skill row is up', () => {
    // Each rule sits in a phone-width block: the nearest @media above it is 640px.
    const inPhone = (rule: RegExp): void => {
      const at = css.search(rule);
      expect(at, String(rule)).toBeGreaterThan(0);
      const media = css
        .slice(0, at)
        .match(/@media [^{]*/g)!
        .at(-1);
      expect(media).toBe('@media (max-width: 640px) ');
    };
    inPhone(/\.hud-skill \.menu-key,[^{]*\{\s*display: none;/);
    inPhone(
      /body:has\(\.hud:not\(\[hidden\]\) \.hud-skills:not\(\[hidden\]\) :is\(\.hud-skill, \.hud-repairs\):not\(\[hidden\]\)\)\s*\.version \{\s*display: none;/,
    );
  });
});

/** The body of the rule for exactly `selector`; a missing rule fails with its name. */
const rule = (selector: string): string => {
  const found = new RegExp(`\\n${selector.replace(/[.[\]]/g, '\\$&')} \\{([^}]*)\\}`).exec(rules);
  expect(found, `no "${selector} {" rule in page.css`).not.toBeNull();
  return found![1]!;
};

describe('squad cards: avatar and name, wrapping in the panel (ID-151, ID-196)', () => {
  it('lays the cards in a grid and lets a card shrink to its column, so it never sticks out of the panel', () => {
    // Three columns that shrink to the panel; two on a phone (below).
    expect(rule('.squad-grid')).toMatch(
      /display: grid;[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
    );
    expect(rule('.squad-card')).toMatch(/min-width: 0;/);
    // One line: a long name ends in "…" instead of growing the card.
    expect(rule('.squad-card .squad-card-name')).toMatch(
      /overflow: hidden;[^}]*text-overflow: ellipsis;/,
    );
  });

  it('lets the horde picker shrink to the panel, so it does not scroll sideways', () => {
    expect(rule('.hud-horde-pick')).toMatch(/min-width: 0;/);
  });

  it('a finger gets 44 px of the name, which opens the survivor’s card', () => {
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{[^@]*?\.squad-card \.squad-card-name \{[^}]*min-width: 44px;[^}]*padding-block: 12px;/,
    );
  });

  it('a level-up is a triangle beside the name, not a badge (ID-196)', () => {
    expect(rules).toMatch(/\n\.squad-up \{/);
    expect(rules).not.toMatch(/\.squad-badge-up/);
  });

  it('the weapons row is a 3-column grid, and a phone gets two columns of weapons and cards', () => {
    expect(rule('.gun-row')).toMatch(
      /display: grid;[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
    );
    expect(rules).toMatch(
      /@media \(max-width: 480px\) \{[\s\S]*?\.gun-row,\s*\.squad-grid \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/,
    );
  });
});

describe('the horde panel is content-sized, in one layout (ID-196, ID-200)', () => {
  /** Every rule whose selector is the panel itself, with the qualifiers on it (no descendant). */
  const panelRules = [...rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) =>
    m[1]!
      .split(',')
      .map((sel) => sel.replace(/\/\*[\s\S]*?\*\//g, '').trim())
      .filter((sel) => /^\S+$/.test(sel) && /hud-debrief/.test(sel))
      .map((sel) => ({ sel, body: m[2]! })),
  );
  const SIZE = /(?:^|[\s;])(?:min-|max-)?(?:width|height|flex-basis|aspect-ratio):/;

  it('the panel is content-sized under a cap, one width, in the base rule (ID-200)', () => {
    const base = panelRules.filter((r) => r.sel === '.hud-result.hud-debrief');
    expect(base.length).toBeGreaterThan(0);
    expect(base[0]!.body).toMatch(/(?:^|\s)width: min\(\d+px, calc\(100vw - \d+px\)\);/);
    expect(base[0]!.body).toMatch(/(?:^|\s)height: auto;/);
    expect(base[0]!.body).toMatch(/(?:^|\s)max-height: calc\(100dvh - 128px\);/);
    expect(base[0]!.body).toMatch(/overflow: hidden;/);
    // No fixed height, and no top-and-bottom stretch, in the base rule.
    expect(base[0]!.body).not.toMatch(/(?:^|[\s;])height: (?:min\(|\d)/);
    expect(base[0]!.body).not.toMatch(/(?:^|\s)(?:top|bottom):/);
  });

  it('no rule sizes the panel by the screen’s kind, the open details or its contents', () => {
    const varied = panelRules.filter((r) => /\[data-|:has\(|:not\(/.test(r.sel));
    // The tiles' own rules hang off `[data-kind='won']` as descendants (they have a space), so
    // what is left here would be the panel itself.
    for (const r of varied) {
      expect(SIZE.test(r.body), `${r.sel} sizes the panel`).toBe(false);
    }
    expect(rules).not.toMatch(/\.hud-debrief\[data-details\]\s*\{/);
    expect(rules).not.toMatch(/\.hud-debrief:has\([^)]*\)\s*\{[^}]*width/);
  });

  it('keeps the old size breakpoints out: no 700 px or 1000 px panel widths', () => {
    expect(rules).not.toMatch(/width: min\((?:720|1120)px, calc\(100vw - (?:48|64)px\)\)/);
  });

  it('the header and footer keep their size and the body between them scrolls', () => {
    expect(rule('.hud-debrief .hud-result-head')).toMatch(/flex: none;/);
    expect(rule('.hud-debrief .hud-result-foot')).toMatch(/flex: none;/);
    expect(rule('.hud-debrief .hud-result-scroll')).toMatch(/flex: 1 1 auto;[^}]*min-height: 0;/);
    expect(rule('.hud-debrief .hud-result-scroll')).toMatch(/overflow-y: auto;/);
  });

  it('the footer is a two-column grid: the horde card, then the skills over Start (ID-200)', () => {
    expect(rule('.hud-debrief .hud-result-foot')).toMatch(/display: grid;/);
    expect(rule('.hud-debrief .hud-result-foot')).toMatch(
      /grid-template-columns: minmax\(0, 1fr\) \d+px;/,
    );
    // The card stacks its parts; the start row stacks the skills over the button.
    expect(rule('.hud-debrief .hud-horde-pick')).toMatch(/flex-direction: column;/);
    expect(rule('.hud-debrief .hud-start-row')).toMatch(/flex-direction: column;/);
    expect(rule('.hud-debrief .hud-start-row > .hud-button')).toMatch(/min-height: 52px;/);
  });

  it('a phone centres the panel below the speed buttons, one footer column, skill beside Start', () => {
    const phone = /@media \(max-width: 480px\) \{\n {2}\.hud-result\.hud-debrief \{([^}]*)\}/.exec(
      rules,
    );
    expect(phone, 'no phone panel rule in page.css').not.toBeNull();
    expect(phone![1]).toMatch(/top: calc\(50% \+ 44px\);/);
    expect(phone![1]).toMatch(/max-height: calc\(100dvh - 120px\);/);
    expect(phone![1]).not.toMatch(/(?:^|\s)(?:height|bottom):/);
    const block = /@media \(max-width: 480px\) \{([\s\S]*?)\n\}\n/.exec(rules)![1]!;
    expect(block).toMatch(
      /\.hud-debrief \.hud-result-foot \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(block).toMatch(/\.hud-debrief \.hud-start-row \{[^}]*flex-flow: row wrap;/);
    expect(block).toMatch(/\.hud-debrief \.hud-start-row > \.hud-button \{[^}]*min-height: 48px;/);
  });

  it('a short window hangs the panel from the top buttons, capped at the bottom edge (ID-205, ID-200)', () => {
    const short = /@media \(max-height: 540px\) \{\s*\.hud-result\.hud-debrief \{([^}]*)\}/.exec(
      rules,
    );
    expect(short, 'no short-window panel rule in page.css').not.toBeNull();
    expect(short![1]).toMatch(/top: 38px;/);
    expect(short![1]).toMatch(/max-height: calc\(100dvh - 38px - var\(--space-6\)\);/);
    // Content-sized: no bottom stretch, no fixed height; the panel itself never scrolls.
    expect(short![1]).not.toMatch(/(?:^|\s)(?:bottom|height):/);
    expect(short![1]).not.toMatch(/overflow/);
    const block = /@media \(max-height: 540px\) \{([\s\S]*?)\n\}\n/.exec(rules)![1]!;
    // The card tighter, its label visually hidden; Start 44 px.
    expect(block).toMatch(
      /\.hud-debrief \.hud-horde-pick > \.hud-horde-label \{[^}]*clip-path: inset\(50%\);/,
    );
    expect(block).toMatch(/\.hud-debrief \.hud-start-row > \.hud-button \{[^}]*min-height: 44px;/);
  });

  it('more below the body: a sticky "more below" cue over a fade, taking no room or clicks (ID-200)', () => {
    const cue = rule('.hud-debrief .hud-result-scroll[data-more]::after');
    expect(cue).toMatch(/content: '\\25BE {2}more below' \/ '';/);
    expect(cue).toMatch(/position: sticky;[^}]*bottom: 0;/);
    // Pulled up by its own height and the body's gap, whatever the gap is (a short window's
    // is smaller): the cue nets no room, so the scroll end it measures never moves.
    expect(cue).toMatch(/margin-top: calc\(-38px - var\(--scroll-gap\)\);/);
    // ID-367: it reaches down over the scroll box's bottom padding, not on the last line's text.
    expect(cue).toMatch(/bottom: calc\(-1 \* var\(--space-10\)\);/);
    expect(rule('.hud-debrief .hud-result-scroll')).toMatch(
      /--scroll-gap: var\(--space-10\);[^}]*gap: var\(--scroll-gap\);/,
    );
    expect(rules).toMatch(
      /@media \(max-height: 540px\) \{[\s\S]*?\.hud-debrief \.hud-result-scroll \{[^}]*--scroll-gap: var\(--space-8\);/,
    );
    expect(rules).not.toMatch(
      /\.hud-debrief \.hud-result-scroll \{[^}]*\n\s+gap: var\(--space-8\)/,
    );
    expect(cue).toMatch(/background: linear-gradient\([^;]*var\(--color-panel-solid\)/);
    expect(cue).toMatch(/pointer-events: none;/);
    expect(cue).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(|black/i);
    // No mask: it would fade the cue and the answers too.
    expect(rules).not.toMatch(/\.hud-result-scroll\[data-more\]\s*\{[^}]*mask-image/);
  });

  it('the join card sticks to the body’s top only while anyone asks, over the gun chips (ID-200)', () => {
    expect(rule('.hud-debrief .debrief-join[data-asking]')).toMatch(
      /position: sticky;[^}]*z-index: 2;[^}]*top: 0;/,
    );
    expect(rule('.debrief-join')).not.toMatch(/position: sticky/);
    expect(rules).toMatch(
      /\n\.join-row \+ \.join-row \{[^}]*border-top: 1px solid var\(--color-warn-border\);/,
    );
    // Side by side in a short window: no rule between the two.
    expect(rules).toMatch(
      /@media \(max-height: 540px\) \{[\s\S]*?\.join-row \+ \.join-row \{[^}]*border-top: 0;/,
    );
  });

  it('names wrap rather than cut: the join line freely, the loot to two lines (ID-200)', () => {
    expect(rule('.join-who')).not.toMatch(/white-space: nowrap|text-overflow/);
    const gun = rule('.gun-chip-name');
    expect(gun).toMatch(/-webkit-line-clamp: 2;/);
    expect(gun).toMatch(/-webkit-box-orient: vertical;/);
    expect(gun).not.toMatch(/white-space: nowrap/);
  });

  it("the next horde's meter keeps its tick standing out: no clip (the fill is clamped in code) (ID-200)", () => {
    expect(rule('.hud-debrief .hud-horde-pick > .hud-power-meter')).not.toMatch(/overflow/);
  });

  it('the old radio explainer, gun picker, XP bar, stash line and footer note have no rules left', () => {
    expect(rules).not.toMatch(
      /\.radio-help|\.hud-gear|\.xp-track|\.debrief-stash|\.hud-result-foot-note/,
    );
  });
});

describe('the Roster tabs (ID-154)', () => {
  it('the shown survivor is styled by the attribute its tab sets (aria-current)', () => {
    // The tabs mark the one shown with aria-current; a rule on aria-pressed never matched.
    expect(rules).toMatch(/\.rv-tab\[aria-current='true'\]\s*\{/);
    expect(rules).not.toMatch(/\.rv-tab\[aria-pressed/);
  });

  it('with a bench, the squad is raised and the bench dashed', () => {
    expect(rules).toMatch(
      /\.rv-tabs:not\(\.rv-bench\) \.rv-tab \{[^}]*background: var\(--color-surface\)/,
    );
    expect(rules).toMatch(/\.rv-bench \.rv-tab \{[^}]*border-style: dashed/);
  });

  it('a card is two equal columns, 2:3 on a 320 px phone, with no fixed-width left side (ID-187)', () => {
    expect(rules).toMatch(
      /\.rv-tab \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/,
    );
    expect(rules).toMatch(
      /@container \(max-width: 340px\) \{\s*\.rv-tab \{\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\)/,
    );
    expect(rules).not.toMatch(/\.rv-tab \{[^}]*grid-template-columns: \d+px/);
    // Portrait and gun fill their column at a fixed shape, never stretched (the gun short of
    // it by its gap to the DPS, ID-249).
    expect(rules).toMatch(/\.roster-avatar-xs \{[^}]*width: 100%;[^}]*aspect-ratio: 1;/);
    expect(rules).toMatch(
      /\.rv-tab-gun \{[^}]*width: calc\(100% - var\(--space-4\)\);[^}]*aspect-ratio: 2 \/ 1;/,
    );
    expect(rules).not.toMatch(/\.rv-tab-gun \{[^}]*width: \d+px/);
    // Rows of four cards at most 100 px wide on desktop; the bench at the same width.
    expect(rules).toMatch(
      /\.rv-tabs \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 100px\)\)/,
    );
    expect(rules).toMatch(/\.rv-bench \{[^}]*grid-auto-columns: 100px/);
  });

  it('the bench wraps into rows of squad-size cards and scrolls down, never sideways (ID-241)', () => {
    const bench = /\.rv-bench:not\(\.rv-patrol\) \{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(bench).toMatch(/grid-auto-flow: row/);
    expect(bench).toMatch(/grid-template-columns: repeat\(auto-fill, 100px\)/);
    expect(bench).toMatch(/max-height: \d+px/);
    expect(bench).toMatch(/overflow-x: hidden/);
    expect(bench).toMatch(/overflow-y: auto/);
    // On a phone, rows of four (three over a squad in rows of three), filling the row.
    expect(rules).toMatch(
      /@container \(max-width: 460px\) \{[\s\S]*?\.rv-bench:not\(\.rv-patrol\) \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/,
    );
  });
});

describe('Help marks (ID-168)', () => {
  it('each mark swatch uses the colour the field draws it in', () => {
    expect(tokens.get('--color-mark-hp')).toBe(COLOR.hpFill);
    expect(tokens.get('--color-mark-hp-lost')).toBe(COLOR.hpBack);
    expect(tokens.get('--color-mark-ammo')).toBe(COLOR.ammo);
    expect(tokens.get('--color-mark-edge')).toBe(COLOR.hpEdge);
    expect(tokens.get('--color-mark-ammo-empty')).toBe(COLOR.ammoBack);
    // The field strokes rgba(r, g, b, a); the token is rgb(r g b / a%).
    const [r, g, b, a] = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(BOSS_LOOK.roar)!.slice(1);
    expect(rgba('--color-mark-roar')).toEqual([+r!, +g!, +b!, +a!]);
  });

  it('each squad skill swatch uses its wind-up glow colour (ID-340)', () => {
    expect(tokens.get('--color-mark-toxic')).toBe(WIND_COLOUR.toxic);
    expect(tokens.get('--color-mark-howl')).toBe(WIND_COLOUR.howl);
    expect(tokens.get('--color-mark-fling')).toBe(WIND_COLOUR.fling);
  });

  it('each damage number sample uses the colour the field draws it in (ID-262)', () => {
    expect(tokens.get('--color-pop-hit')).toBe(COLOR.popHit);
    expect(tokens.get('--color-pop-crit')).toBe(COLOR.popCrit);
    expect(tokens.get('--color-pop-top')).toBe(COLOR.popTopCrit);
    expect(tokens.get('--color-pop-weak')).toBe(COLOR.popWeak);
    expect(tokens.get('--color-pop-resist')).toBe(COLOR.popResist);
    expect(tokens.get('--color-pop-wall')).toBe(COLOR.popWall);
    const [r, g, b, a] = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(COLOR.popEdge)!.slice(1);
    expect(rgba('--color-pop-edge')).toEqual([+r!, +g!, +b!, +a!]);
  });
});

describe('the offer cards (ID-177)', () => {
  it('the pick number is large and centred at the top; the name is centred', () => {
    expect(rules).toMatch(
      /\.hud-card-has-art \.hud-card-key \{[^}]*align-self: center;[^}]*font-size: var\(--text-title\)/,
    );
    expect(rules).not.toMatch(/\.hud-card-has-art \.hud-card-key \{[^}]*position: absolute/);
    expect(rules).toMatch(
      /\.hud-card-has-art \.hud-card-title,\s*\.hud-card-has-art \.hud-card-kind \{[^}]*text-align: center/,
    );
    // Stacked on a phone, the key centres over the plate (ID-195).
    expect(rules).toMatch(
      /\.hud-card-has-art > \.hud-card-key \{[^}]*grid-column: 1;[^}]*justify-self: center/,
    );
  });
});

describe('every offer card one size (ID-195)', () => {
  /**
   * The declarations of the first rule whose selector is exactly `selector`, after `from`
   * (a `@media` block's start: each query used here appears once in page.css).
   */
  const block = (selector: string, from = 0): string => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)\\s*${esc} \\{([^}]*)\\}`).exec(rules.slice(from));
    expect(m, selector).not.toBeNull();
    return m![1]!;
  };
  const media = (q: string): number => {
    const at = rules.indexOf(`@media (${q})`);
    expect(at, q).toBeGreaterThan(0);
    return at;
  };

  it('fixes the width in px; the height is the room for the longest words, at every width (ID-204, ID-310)', () => {
    const base = block('.hud-card.hud-card-has-art');
    expect(base).toMatch(/\n\s*width: \d+px;/);
    // Wide screens: wider, still one size; phones: stacked full width.
    expect(block('.hud-card.hud-card-has-art', media('min-width: 1200px'))).toMatch(
      /\n\s*width: \d+px;/,
    );
    const phone = block('.hud-card.hud-card-has-art', media('max-width: 719px'));
    expect(phone).toMatch(/\n\s*width: auto;/);
    // No fixed or capped card height: the words set it. The one floor is the narrow phone card's
    // (ID-310), the room its longest words need at 148 px.
    const cardRules = rules.match(/\.hud-card\.hud-card-has-art \{[^}]*\}/g)!;
    expect(cardRules.length).toBeGreaterThanOrEqual(4);
    for (const r of cardRules) expect(r).not.toMatch(/(?:^|[\s;{])(?:max-)?(?:height|block-size):/);
    expect(cardRules.filter((r) => /min-height:/.test(r))).toEqual([
      expect.stringMatching(/min-height: 188px;/),
    ]);
    // ID-310: every card keeps room for three lines of effect and a two-line foot, so every
    // offer is one size whatever its cards; the phone shell's button column sets it there.
    expect(block('.hud-card.hud-card-has-art > .hud-card-body')).toMatch(/min-height: 3lh;/);
    expect(block('.hud-card.hud-card-has-art > .hud-card-foot')).toMatch(
      /min-height: calc\(2lh \+ 2 \* var\(--space-6\) \+ 2px\);/,
    );
    expect(rules).toMatch(
      /\.hud-card\.hud-card-has-art > \.hud-card-body,\s*\.hud-card\.hud-card-has-art > \.hud-card-foot \{\s*min-height: 0;/,
    );
    // In a row the cards stretch to the tallest (flex's default); stacked, every grid row is
    // as tall as the tallest card, so the three stay one size.
    expect(block('.hud-card-row')).toMatch(/display: flex;/);
    expect(block('.hud-card-row')).not.toMatch(/align-items/);
    expect(block('.hud-card-row:has(> .hud-card-has-art)', media('max-width: 719px'))).toMatch(
      /display: grid;[^}]*grid-auto-rows: 1fr;/,
    );
  });

  it('keeps each part in its place: a one-line name slot and the foot at the bottom', () => {
    expect(block('.hud-card-has-art .hud-card-title')).toMatch(/min-height: 1\.25em;/);
    expect(block('.hud-card-has-art .hud-card-title')).toMatch(/line-height: 1\.25;/);
    expect(block('.hud-card-foot')).toMatch(/margin-top: auto;/);
    expect(block('.hud-card-has-art .hud-card-tag')).toMatch(/position: absolute;/);
    // The tag: in the card's corner on a wide card, on the plate when stacked.
    expect(block('.hud-card-has-art .hud-card-tag')).toMatch(/top: var\(--space-12\);/);
    expect(block('.hud-card-has-art .hud-card-art', media('max-width: 719px'))).toMatch(
      /position: relative;/,
    );
  });

  it('stacks the cards up to 719px, where three side by side no longer fit', () => {
    const width = Number(/\n\s*width: (\d+)px;/.exec(block('.hud-card.hud-card-has-art'))![1]);
    // Three cards, two row gaps (12px) and the panel's side padding (24px each).
    expect(3 * width + 2 * 12 + 2 * 24).toBeLessThanOrEqual(719);
    // A phone on its side is never stacked: it has the width, not the height (ID-205).
    expect(rules).toMatch(
      /@media \(max-width: 719px\) and \(min-height: 541px\) \{\s*\.hud-cards \{/,
    );
  });

  it('on its side a phone gets three shorter cards in a row (ID-205; height guard in hud-offer.test.ts)', () => {
    // The last short-window block: the phone-on-its-side rules at the end of page.css.
    const at = rules.lastIndexOf('@media (max-height: 540px) {');
    const card = block('.hud-card.hud-card-has-art', at);
    const width = Number(/width: (\d+)px;/.exec(card)![1]);
    // Three cards, two 8 px gaps, 12 px of panel padding each side, on an iPhone SE.
    expect(3 * width + 2 * 8 + 2 * 12).toBeLessThanOrEqual(667 - 2 * 4);
    // Content-sized (ID-204): Oil Bomb with both fires held, the longest card, measured 267 px
    // at 667 x 375, under the top buttons (34 px), the heading and the panel's padding.
    // Reroll, Skip and Ban ride the heading's row (ID-210), so they add no height under the cards.
    expect(block('.hud-cards > .hud-offer-actions', at)).toMatch(/position: absolute;/);
    // Shorter still (iPhone Safari's bars), the panel scrolls rather than cut a card.
    expect(block('.hud-cards', at)).toMatch(/overflow-y: auto;/);
  });
});

describe("a win's result at a glance (ID-186)", () => {
  it('closed, the sentences are hidden; open, nothing is', () => {
    expect(rules).toMatch(/\.debrief-notes\[hidden\],\s*\.debrief-notes:empty \{\s*display: none;/);
    // No rule hides anything with the details open, and the old tile rules are gone.
    expect(rules).not.toMatch(/\[data-details\] [^{]*\{\s*display: none;/);
    expect(rules).not.toMatch(
      /\.tile-more|\.tile-recruit|\.tile-drop|\.tile-join|\.tile-kind|\.tile-bonus|\.debrief-spoils/,
    );
  });

  it('a finger gets 44 px of weapons, answers, the Roster buttons, skills and the select', () => {
    const coarse = /@media \(pointer: coarse\) \{\s*([^{}]+)\{[^}]*min-height: 44px;/.exec(rules);
    expect(coarse, 'no coarse-pointer 44 px rule in page.css').not.toBeNull();
    const selectors = coarse![1]!.split(',').map((x) => x.trim());
    for (const sel of [
      '.tile.gun-chip',
      '.join-btn',
      '.debrief-change-squad',
      '.debrief-best-guns',
      '.hud-debrief .hud-skill-option',
      '.hud-debrief .hud-horde-select',
    ]) {
      expect(selectors, sel).toContain(sel);
    }
    // Start is already 52 px (48 on a phone, 44 in a short window): not in the list (ID-200).
    expect(selectors).not.toContain('.hud-debrief .hud-start-row > .hud-button');
    // The tick and the cross are 40 px square, 44 px square for a finger.
    expect(rule('.join-btn')).toMatch(/width: 40px;[^}]*min-height: 40px;/);
    expect(
      /@media \(pointer: coarse\) \{[\s\S]*?\n {2}\.join-btn \{([^}]*)\}/.exec(rules)![1],
    ).toMatch(/width: 44px;/);
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{[\s\S]*?\.chip-details::before,[\s\S]*?\.debrief-details::before \{[^}]*inset: -8px/,
    );
    // Open, "Details" is filled: the state is not left to its caret.
    expect(rules).toMatch(
      /\.debrief-details\[aria-expanded='true'\] \{[^}]*background: var\(--color-accent\);/,
    );
    // Drawn at 40 px even with a mouse.
    expect(rules).toMatch(/\.hud-debrief \.hud-skill-option \{[^}]*min-height: 40px;/);
    expect(rules).toMatch(/\.hud-debrief \.hud-horde-select \{[^}]*min-height: 40px;/);
  });

  it('the weapon chip and the join line have rules, and the caret marks a chip that opens', () => {
    expect(rules).toMatch(/\.tile\.gun-chip \{/);
    expect(rules).toMatch(/\.gun-chip::after \{/);
    expect(rules).toMatch(/\.gun-details \{/);
    expect(rules).toMatch(/\.debrief-join \{/);
    expect(rules).toMatch(/\.join-row \{/);
    expect(rules).toMatch(/\.join-who \{/);
  });
});

describe('the Weapons details hold still (ID-198)', () => {
  it('the box is one fixed size: a set width beside the grid, a set height under it on a phone', () => {
    expect(rule('.inv-details')).toMatch(/width: 240px;/);
    expect(rule('.inv-details')).not.toMatch(/overflow/);
    const phone = /@media \(max-width: 640px\) \{[\s\S]*?\n {2}\.inv-details \{([^}]*)\}/.exec(
      rules,
    );
    expect(phone, 'no phone details rule in page.css').not.toBeNull();
    expect(phone![1]).toMatch(/(?:^|\s)height: 55%;/);
    expect(phone![1]).not.toMatch(/max-height/);
    // Under the grid: a divider on top, none on the left.
    expect(phone![1]).toMatch(/border-top: 1px solid var\(--color-divider\);[^}]*border-left: 0;/);
    const equip = /@media \(max-width: 640px\) \{[\s\S]*?\n {2}\.inv-equip \{([^}]*)\}/.exec(rules);
    expect(equip![1]).not.toMatch(/border/);
  });

  it('the gun’s lines scroll; the dock at the foot keeps its size', () => {
    expect(rule('.inv-details-info')).toMatch(/flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto;/);
    expect(rule('.inv-dock')).toMatch(/flex: none;/);
  });

  it('the dock’s parts have set sizes: equip cells, a two-line status, one button row', () => {
    expect(rule('.inv-equip')).toMatch(/display: grid;[^}]*grid-auto-rows: 32px;/);
    expect(rule('.inv-combine-line')).toMatch(
      /height: calc\(2 \* 1\.35em\);[^}]*overflow: hidden;/,
    );
    expect(rule('.inv-combine-actions')).toMatch(/grid-template-columns: 2fr 1fr;/);
    expect(rule('.inv-combine-actions')).toMatch(/grid-auto-rows: 36px;/);
    // Combine spans the row; Confirm takes its first two thirds, over Combine's centre.
    expect(rules).toMatch(
      /\.inv-combine-actions \.inv-combine-button,\n\.inv-combine-actions \.inv-combine-off \{\s*grid-column: 1 \/ -1;/,
    );
  });

  it('a finger gets 44 px dock buttons; under a result each status line is one line', () => {
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.inv-equip,\n {2}\.inv-combine-actions \{\s*grid-auto-rows: 44px;/,
    );
    expect(rules).toMatch(
      /\.inv-combine-result\[data-made\],\n\.inv-combine-result\[data-made\] \+ \.inv-combine-count \{[^}]*line-clamp: 1;/,
    );
  });

  it('Unequip lies over the equip grid’s whole first row, so the word fits (ID-213)', () => {
    expect(rule('.inv-equip')).toMatch(/position: relative;/);
    expect(rule('.inv-equip .inv-unequip')).toMatch(
      /position: absolute;[^}]*grid-area: 1 \/ 1 \/ 2 \/ -1;[^}]*inset: 0;/,
    );
    // A narrow phone row never splits into more than 6 columns.
    expect(rules).toMatch(
      /minmax\(max\(48px, calc\(\(100% - 5 \* var\(--space-6\)\) \/ 6\)\), 1fr\)/,
    );
  });

  it('long names end in "…" in an equip cell instead of growing it', () => {
    expect(rule('.inv-equip .menu-action')).toMatch(
      /white-space: nowrap;[^}]*text-overflow: ellipsis;/,
    );
  });

  it('the old text lines of the confirm have no rules left', () => {
    expect(rules).not.toMatch(/\.inv-combine-row|\.inv-combine-affixes|\.inv-combine-power/);
  });
});

describe('a narrow desktop fight: the Scrap chip steps down (ID-228)', () => {
  it('641-929px: the chip, Research and the globe go under the speeds; the fight bar keeps clear of the buttons only (ID-263)', () => {
    expect(rules).toMatch(
      /@media \(min-width: 641px\) and \(max-width: 929px\) \{\s*\.hud-fight-bar \{\s*padding-right: 300px;\s*\}\s*\}/,
    );
    const away =
      'body:not\\(:has\\(\\.camp-scrim:not\\(\\[hidden\\]\\), \\.menu-scrim:not\\(\\[hidden\\]\\)\\)\\)';
    expect(rules).toMatch(
      new RegExp(
        `@media \\(min-width: 641px\\) and \\(max-width: 929px\\) and \\(min-height: 541px\\),\\s*\\(min-width: 641px\\) and \\(max-width: 929px\\) and \\(pointer: fine\\) \\{\\s*${away} \\.scrap-chip \\{\\s*top: 77px;\\s*right: calc\\(54px \\+ var\\(--research-w\\)\\);\\s*\\}\\s*${away} \\.research-button \\{\\s*top: 77px;\\s*right: 54px;\\s*\\}\\s*${away} \\.map-button \\{\\s*top: 77px;\\s*right: 12px;`,
      ),
    );
  });

  it('the Fast-forward chip steps aside where the third row is under the speeds (ID-263)', () => {
    expect(rules).toMatch(
      /\(pointer: fine\) \{[^@]*\.map-button \{\s*top: 77px;\s*right: 12px;\s*\}\s*\.hud-skip-chip \{\s*display: none;/,
    );
  });

  it('a phone on its side keeps its own top row: the media list, not source order, leaves it out', () => {
    // The step-down selector outranks the landscape `.scrap-chip` rules, so only its media
    // list keeps it off a coarse pointer at 540px tall or less: every query in it needs
    // either a taller window or a fine pointer.
    const media = /(@media [^{]*)\{\s*body:not\(:has\(\.camp-scrim/.exec(rules)![1]!;
    const queries = media.replace('@media', '').split(',');
    expect(queries).toHaveLength(2);
    for (const q of queries) expect(q).toMatch(/\(min-height: 541px\)|\(pointer: fine\)/);
  });
});

describe('the World map globe in the top bar', () => {
  it('Research sits left of Roster, the globe left of it, the Scrap chip left of that, each 8px apart (ID-263)', () => {
    expect(rules).toMatch(/\.roster-button \{\s*right: 213px;/);
    expect(rules).toMatch(/\.research-button \{\s*right: 289px;[^}]*width: var\(--research-btn\);/);
    // --research-w is its width and a gap: 42px as an icon, 84px as the 76px labelled button
    // from 1024px (not 1061-1110px with Medicine shown, where the widest chip needs the room).
    expect(css).toMatch(/:root \{[^}]*?--research-w: 42px;/);
    expect(rules).toMatch(
      /@media \(min-width: 1024px\) \{\s*:root \{\s*--research-w: 84px;\s*--research-btn: 76px;/,
    );
    expect(rules).toMatch(
      /@media \(min-width: 1061px\) and \(max-width: 1110px\) \{\s*body:has\(\.medicine-chip-count\) \{\s*--research-w: 42px;/,
    );
    expect(rules).toMatch(
      /\.map-button \{\s*right: calc\(289px \+ var\(--research-w\)\);[^}]*width: 34px;/,
    );
    expect(rules).toMatch(
      /\.scrap-chip \{\s*position: fixed;\s*top: 5px;\s*right: calc\(331px \+ var\(--research-w\)\);/,
    );
  });

  it('the speeds share the top row only above 1060px, clear of the corner panel', () => {
    expect(rules).toMatch(
      /@media \(min-width: 641px\) and \(max-width: 1060px\) \{\s*\.hud-speed \{/,
    );
    expect(rules).not.toMatch(/max-width: 1000px/);
    // 8px left of the Scrap chip (right 331px) however wide it grows, never nearer the edge
    // than before (ID-239); the fight's status line keeps clear of them by the same width.
    const w = 'var\\(--scrap-chip-w, 0px\\)';
    const r = 'var\\(--research-w\\)';
    expect(rules).toMatch(
      new RegExp(
        `\\.hud-speed \\{\\s*position: absolute;\\s*top: 5px;[^}]*right: max\\(\\s*calc\\(460px \\+ ${r}\\),\\s*calc\\(339px \\+ ${r} \\+ ${w}\\)\\s*\\);`,
      ),
    );
    expect(rules).toMatch(
      new RegExp(
        `\\.hud-fight-bar \\{\\s*padding-right: max\\(\\s*calc\\(736px \\+ ${r}\\),\\s*calc\\(615px \\+ ${r} \\+ ${w}\\)\\s*\\);`,
      ),
    );
  });

  it('up to 1210px the speeds drop their key hints and the bar follows, whatever the chip (ID-239, ID-263)', () => {
    expect(rules).toMatch(
      /@media \(max-width: 1210px\) \{\s*\.hud-speed \.menu-key \{\s*display: none;/,
    );
    expect(rules).toMatch(
      /@media \(min-width: 1061px\) and \(max-width: 1210px\) \{\s*\.hud-fight-bar \{\s*padding-right: max\(\s*calc\(736px \+ var\(--research-w\)\),\s*calc\(509px \+ var\(--research-w\) \+ var\(--scrap-chip-w, 0px\)\)\s*\);/,
    );
    expect(rules).not.toMatch(/max-width: 1100px|max-width: 1130px|max-width: 1180px/);
  });

  it('on a phone on its side the speeds head the right rail under the Scrap count, Research and the globe stand in the left one (ID-263, ID-273)', () => {
    const shell = rules.slice(rules.indexOf(`@media ${SHORT_TOUCH} {`));
    expect(shell).toMatch(/\.scrap-chip \{[^}]*height: 28px;/);
    expect(shell).toMatch(/\.hud-speed \{[^}]*top: 28px;/);
    expect(shell).toMatch(/\.map-button \{\s*top: 40%;/);
    expect(shell).toMatch(/\.research-button \{\s*top: 60%;/);
  });
});

describe('a Roster card keeps a gap between its gun and its DPS (ID-249)', () => {
  it('the gun tile stops short of its column, padding included; on a phone by less', () => {
    expect(rule('.rv-tab-gun')).toMatch(
      /box-sizing: border-box;[^}]*width: calc\(100% - var\(--space-4\)\);/,
    );
    const phone = /@container \(max-width: 460px\) \{[\s\S]*?\n {2}\.rv-tab-gun \{([^}]*)\}/.exec(
      rules,
    );
    expect(phone, 'no phone gun tile rule in page.css').not.toBeNull();
    expect(phone![1]).toMatch(/width: calc\(100% - var\(--space-2\)\);/);
    // The DPS keeps its whole column: the cards' column gap is unchanged.
    expect(rule('.rv-tab')).toMatch(
      /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);[^}]*gap: 2px;/,
    );
  });
});

describe('the Craft tab holds still whatever the blueprints held (ID-250)', () => {
  it('the window is one set height on the Craft tab: mouse, finger and a stacked phone', () => {
    expect(rules).toMatch(/\.camp-dialog\[data-tab='craft'\] \{\s*height: min\(336px, 100%\);/);
    expect(rules).toMatch(
      /@media \(max-width: 640px\) \{\s*\.camp-dialog\[data-tab='craft'\] \{\s*height: min\(370px, 100%\);/,
    );
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.camp-dialog\[data-tab='craft'\] \{\s*height: min\(362px, 100%\);/,
    );
    expect(rules).toMatch(
      /@media \(max-width: 520px\) \{\s*\.camp-dialog\[data-tab='craft'\] \{\s*height: min\(546px, 100%\);/,
    );
  });

  it("the list never sizes the row: it fills the area's height and scrolls", () => {
    expect(rule('.craft-list')).toMatch(/height: 0;[^}]*min-height: 100%;/);
    expect(rule('.craft-bps')).toMatch(/min-height: 0;[^}]*overflow-y: auto;/);
    // Stacked on a phone: a band two rows high.
    expect(rules).toMatch(
      /\.craft-bps \{[^}]*height: calc\(2 \* 32px \+ var\(--space-4\) \+ 4px\);/,
    );
    expect(rules).toMatch(
      /\.craft-bps \{[^}]*height: calc\(2 \* 44px \+ var\(--space-4\) \+ 4px\);/,
    );
  });

  it("the line under the heading and a craft's result share one slot height", () => {
    expect(rules).toMatch(
      /\.craft-area > \.craft-sub,\s*\.craft-result \{\s*box-sizing: border-box;\s*min-height: 34px;/,
    );
    expect(rules).toMatch(/\.craft-area > \.craft-sub,\s*\.craft-result \{\s*min-height: 40px;/);
    expect(rules).toMatch(/\.craft-area > \.craft-sub,\s*\.craft-result \{\s*min-height: 50px;/);
    expect(rule('.craft-view')).toMatch(/min-height: 28px;/);
  });
});

describe('the gun class badge (ID-254)', () => {
  const classes = ['light', 'medium', 'heavy', 'spread'];
  const slots = ['rusty', 'common', 'military', 'prototype', 'relic'].map((r) => `--slot-${r}`);

  it('the plate is the page background, by alias, and each class has its colour token', () => {
    expect(tokens.get('--class-badge-bg')).toBe('var(--color-bg)');
    for (const c of classes) expect(tokens.get(`--class-${c}`)).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('the plate stands out from every rarity tint at 3:1 (non-text), the lowest being Rusty', () => {
    for (const s of slots) {
      expect(contrast('--class-badge-bg', s), s).toBeGreaterThanOrEqual(3);
    }
    expect(contrast('--class-badge-bg', '--slot-rusty')).toBeCloseTo(4.2, 1);
    expect(contrast('--class-badge-bg', '--slot-relic')).toBeCloseTo(6.41, 1);
  });

  it('the glyph colours are the TEXT_ON checks above; one is pinned here', () => {
    expect(contrast('--class-light', '--class-badge-bg')).toBeCloseTo(9.42, 1);
    for (const c of classes) {
      expect(contrast(`--class-${c}`, '--class-badge-bg'), c).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the 3:1 check can fail: white glyph straight on the Relic tint is 2.80', () => {
    expect(contrast('#ffffff', '--slot-relic')).toBeLessThan(3);
    expect(contrast('#ffffff', '--slot-relic')).toBeCloseTo(2.8, 1);
  });

  it('only the badge rules set colour, background or fill; surfaces set size and position', () => {
    const blocks = [...rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      (m) => [m[1]!.trim(), m[2]!] as const,
    );
    const badge = blocks.filter(([sel]) => /class-badge/.test(sel));
    expect(badge.length).toBeGreaterThan(6);
    const owners = new Set(['.class-badge', ...classes.map((c) => `.class-badge-${c}`)]);
    for (const [sel, body] of badge) {
      const paints = /(^|[\s;])(color|background(-color)?|fill)\s*:/.test(body);
      if (paints) expect(owners.has(sel), sel).toBe(true);
    }
    expect(rule('.class-badge')).toMatch(/background: var\(--class-badge-bg\)/);
    for (const c of classes) {
      expect(rule(`.class-badge-${c}`)).toMatch(new RegExp(`color: var\\(--class-${c}\\)`));
    }
  });

  it('no surface rule sets display on a badge: only .class-badge itself does', () => {
    const blocks = [...rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      (m) => [m[1]!.trim(), m[2]!] as const,
    );
    for (const [sel, body] of blocks) {
      if (!/(^|[\s,>])[^,{}]*\.class-badge(?![\w-])/.test(sel) || sel === '.class-badge') continue;
      expect(body, sel).not.toMatch(/(^|[\s;])display\s*:/);
    }
    expect(rule('.class-badge')).toMatch(/display: inline-flex/);
  });

  it('on a Roster card the badge is the tile’s bottom-right corner: 12px plate, 9px glyph', () => {
    expect(rule('.rv-tab-gun')).toMatch(/position: relative/);
    expect(rule('.rv-tab-gun')).toMatch(/overflow: hidden/);
    expect(rule('.class-badge')).toMatch(/width: 12px;\s*height: 12px/);
    expect(rule('.class-badge .class-icon')).toMatch(/width: 9px;\s*height: 9px/);
    const corner = rule('.rv-tab-gun .class-badge');
    expect(corner).toMatch(/position: absolute/);
    expect(corner).toMatch(/right: 0/);
    expect(corner).toMatch(/bottom: 0/);
    expect(corner).toMatch(/pointer-events: none/);
  });

  it('on a phone (container 460px or less) it shrinks to 9px / 7px and moves bottom-left', () => {
    const phone =
      /@container \(max-width: 460px\) \{\s*\.rv-tab-gun \.class-badge \{([^}]*)\}\s*\.rv-tab-gun \.class-badge \.class-icon \{([^}]*)\}/.exec(
        rules,
      );
    expect(phone, 'no phone block for the badge').not.toBeNull();
    expect(phone![1]).toMatch(/right: auto/);
    expect(phone![1]).toMatch(/left: 0/);
    expect(phone![1]).toMatch(/width: 9px;\s*height: 9px/);
    expect(phone![2]).toMatch(/width: 7px;\s*height: 7px/);
    // The only two rules for the tile's badge: the base and the phone one.
    expect(rules.match(/\.rv-tab-gun \.class-badge \{/g)).toHaveLength(2);
  });

  it('the weapon slot’s badge sits bottom-right (ID-253)', () => {
    const slot = rule('.inv-slot > .class-badge');
    expect(slot).toMatch(/position: absolute/);
    expect(slot).toMatch(/right: 2px/);
    expect(slot).toMatch(/bottom: 2px/);
  });
});

describe('the Roster folds (ID-256)', () => {
  const fold = /\n\.rv-fold \{([^}]*)\}/.exec(rules)?.[1] ?? '';

  it('a fold header is a 28 px row (40 px on touch) that keeps the title classes type', () => {
    expect(fold).toMatch(/min-height: 28px;/);
    expect(rules).toMatch(/@media \(pointer: coarse\) \{\s*\.rv-fold \{\s*min-height: 40px;/);
    // Family only: the title classes set the size and weight.
    expect(fold).toMatch(/font-family: inherit;/);
    expect(fold).not.toMatch(/font: /);
  });

  it('the hover tint is only where a pointer hovers', () => {
    expect(rules).toMatch(
      /@media \(hover: hover\) \{\s*\.rv-fold:hover \{[^}]*--color-surface-hover/,
    );
    expect(rules.replace(/@media \(hover: hover\) \{\s*\.rv-fold:hover \{[^}]*\}/, '')).not.toMatch(
      /\.rv-fold:hover/,
    );
  });

  it('a collapsed box keeps no vertical padding, and the arrow turns instead of swapping', () => {
    expect(rules).toMatch(/\.rv-box:has\(> \.rv-fold-body\[hidden\]\) \{\s*padding-block: 0;/);
    expect(rules).toMatch(
      /\.rv-fold\[aria-expanded='false'\]::before \{\s*transform: rotate\(-90deg\);/,
    );
  });

  it("the squad's raised look still keys off a visible .rv-bench list (a fold hides a wrapper)", () => {
    expect(rules).toMatch(
      /\.roster-dialog:has\(\.rv-bench:not\(\[hidden\]\)\) \.rv-tabs:not\(\.rv-bench\) \.rv-tab \{/,
    );
    expect(rules).toMatch(
      /\.roster-dialog:has\(\.rv-tabs:not\(\.rv-bench\):is\(\[data-count='5'\], \[data-count='6'\]\)\)\s*\.rv-bench:not\(\.rv-patrol\) \{/,
    );
    expect(rules).toMatch(/\.rv-fold-body\[hidden\] \{\s*display: none;/);
  });

  it('each box is bordered; patrol blocks have no border of their own, only a divider', () => {
    expect(/\n\.rv-box \{([^}]*)\}/.exec(rules)?.[1]).toMatch(/border: 1px solid/);
    const block = /\n\.rv-patrol-block \{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(block).not.toMatch(/border|background/);
    expect(rules).toMatch(
      /\.rv-patrol-block \+ \.rv-patrol-block \{[^}]*border-top: 1px solid var\(--color-divider\)/,
    );
  });
});

describe('slot corners, the ready wedge and the icon key (ID-253)', () => {
  /** Every rule body ending in exactly `selector` (grouped rules included), joined. */
  const all = (selector: string): string =>
    [
      ...rules.matchAll(
        new RegExp(`\\n${selector.replace(/[.[\]>]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`, 'g'),
      ),
    ]
      .map((m) => m[1])
      .join('\n');

  const RARITIES = ['rusty', 'common', 'military', 'prototype', 'relic'];

  it('the gun icon lies level: no rotate anywhere', () => {
    expect(rule('.gun-icon')).not.toMatch(/rotate/);
    expect(rules).not.toMatch(/\.gun-icon[^{]*\{[^}]*rotate/);
  });

  it('the band sizing is scoped to slot faces (grid, tiles, ghost, bench picker), not the result chip', () => {
    const band = rule('.inv-slot .gun-icon');
    expect(band).toMatch(/width: 86%/);
    expect(band).toMatch(/height: 44%/);
    expect(band).toMatch(/object-fit: contain/);
    expect(rule('.gun-icon')).not.toMatch(/object-fit|height: 44%/);
    // The ghost and the bench picker's tile are .inv-slot elements, so they take the band.
    expect(rules).not.toMatch(/\.gun-chip[^{]*\.gun-icon[^{]*\{[^}]*44%/);
  });

  it('pins the four corners and the centred tick', () => {
    expect(all('.inv-slot-level')).toMatch(/top: 2px;[^}]*left: 2px/);
    expect(all('.inv-slot-step')).toMatch(/top: 2px;[^}]*right: 2px/);
    expect(all('.inv-slot-badge')).toMatch(/left: 2px;[^}]*bottom: 2px/);
    expect(rule('.inv-slot > .class-badge')).toMatch(/right: 2px;[^}]*bottom: 2px/);
    const tick = rule(".inv-slot[data-ticked='true']::after");
    expect(tick).toMatch(/top: 50%/);
    expect(tick).toMatch(/left: 50%/);
    expect(tick).toMatch(/translate\(-50%, -50%\)/);
    expect(tick).not.toMatch(/bottom:/);
  });

  it('a ready set: a green ring outside the frame, three chevrons at its left edge (ID-261)', () => {
    expect(rule('.inv-cell')).toMatch(/position: relative/);
    // The ring sits in the 2 px between the frame and the select/focus outline (offset 2px).
    expect(rule(".inv-slot[data-ready='true']")).toMatch(
      /box-shadow: 0 0 0 2px var\(--color-ready\);/,
    );
    expect(rule(".inv-slot[aria-pressed='true']")).toMatch(/outline-offset: 2px;/);
    const m = rule('.inv-ready');
    // 24 px tall, centred on the 64 px slot: from 20 to 44, between the level plate (ends
    // about 17) and the dmg/s plate (starts about 47); flush inside the 2 px frame.
    expect(m).toMatch(/top: calc\(var\(--slot-size\) \/ 2 - 12px\);/);
    expect(m).toMatch(/left: calc\(50% - var\(--slot-size\) \/ 2 \+ 2px\);/);
    expect(m).toMatch(/width: 10px;/);
    expect(m).toMatch(/height: 24px;/);
    expect(m).toMatch(/pointer-events: none/);
    // A dark edge under the green line.
    expect(rule('.inv-ready-edge')).toMatch(/stroke: var\(--color-bg\);[^}]*stroke-width: 4;/);
    // It fades with a lifted or refusing slot.
    expect(rules).toMatch(
      /\.inv-cell:has\(> \.inv-slot\[data-drag-from\]\) > \.inv-ready,\n\.inv-cell:has\(> \.inv-slot\[data-drop='no'\]\) > \.inv-ready \{\s*opacity: 0\.4;/,
    );
    expect(rule('.inv-ready-line')).toMatch(/stroke: var\(--color-ready\);[^}]*stroke-width: 2;/);
  });

  it('the ready mark reads on every rarity frame and tint: its dark edge 3:1 on each, the green 3:1 on the dark', () => {
    for (const r of RARITIES) {
      expect(contrast('--color-bg', `--rarity-${r}`), `frame ${r}`).toBeGreaterThanOrEqual(3);
      expect(contrast('--color-bg', `--slot-${r}`), `tint ${r}`).toBeGreaterThanOrEqual(3);
    }
    expect(contrast('--color-ready', '--color-bg')).toBeGreaterThanOrEqual(3);
  });

  it('the key toggle is a square and the key lays out as a grid', () => {
    const t = rule('.inv-key-toggle');
    expect(t).toMatch(/width: 36px/);
    expect(t).toMatch(/height: 36px/);
    expect(rule('.inv-key')).toMatch(/display: grid/);
    expect(rule('.inv-key')).toMatch(/grid-template-columns: 5\.5em 1fr/);
    expect(
      rule(
        '.inv-key .inv-slot-level, .inv-key .inv-slot-step, .inv-key .inv-slot-badge'.replace(
          /, /g,
          ',\n',
        ),
      ),
    ).toMatch(/position: static/);
  });
});

describe('Weapons on a 320 px window (ID-257)', () => {
  const phone = (selector: string): string => {
    const esc = selector.replace(/[.[\]]/g, '\\$&');
    const m = new RegExp(
      `@media \\(max-width: 640px\\) \\{[\\s\\S]*?\\n {2}${esc} \\{([^}]*)\\}`,
    ).exec(rules);
    expect(m, selector).not.toBeNull();
    return m![1]!;
  };

  it('a dock taller than the details box scrolls with it, never under the Close', () => {
    expect(phone('.inv-details')).toMatch(/overflow-x: hidden;\s*overflow-y: auto;/);
    // The gun's name line stays above the dock while the box scrolls.
    expect(phone('.inv-details-info')).toMatch(/min-height: 1lh;/);
  });

  it('the sort and filter menus keep their whole label and wrap the row instead', () => {
    expect(rules).toMatch(/@media \(max-width: 480px\) \{\s*\.inv-pick \{\s*flex: 1 1 auto;/);
    expect(rule('.inv-stash-tools')).toMatch(/flex-wrap: wrap;/);
  });
});

describe('the camp tab bar on a phone-wide window (ID-258)', () => {
  const inQuery = (q: string, selector: string): string => {
    const at = rules.indexOf(`@container (${q}) {`);
    expect(at, q).toBeGreaterThan(0);
    const body = rules.slice(at, rules.indexOf('\n}\n', at));
    const esc = selector.replace(/[.[\]]/g, '\\$&');
    const m = new RegExp(`\\n {2}${esc} \\{([^}]*)\\}`).exec(body);
    expect(m, selector).not.toBeNull();
    return m![1]!;
  };

  it('the strip starts from nothing, so the close never drops to a row of its own', () => {
    expect(inQuery('max-width: 479px', '.camp-tabs')).toMatch(/flex: 1 1 0;[^}]*min-width: 0;/);
  });

  it('no tab label wraps: a longer one ends in "…"', () => {
    const tab = inQuery('max-width: 479px', '.camp-tabs .camp-tab');
    expect(tab).toMatch(/min-width: 0;/);
    expect(tab).toMatch(/text-overflow: ellipsis;/);
    expect(tab).toMatch(/white-space: nowrap;/);
  });

  it('at 320 px the tabs take the small text and tighter padding', () => {
    const tab = inQuery('max-width: 359px', '.camp-tabs .camp-tab');
    expect(tab).toMatch(/padding: 0 var\(--space-4\);/);
    expect(tab).toMatch(/font-size: var\(--text-sm\);/);
  });
});

describe('a patrol report is one size (ID-260)', () => {
  it('the team list and the finds box have a set height for four lines and scroll past it', () => {
    const both = /\n\.map-report-team,\n\.map-found-box \{([^}]*)\}/.exec(rules);
    expect(both, 'no shared report-size rule').not.toBeNull();
    expect(both![1]).toMatch(/(?:^|\s)height: calc\(4lh \+ 3 \* var\(--space-4\)\);/);
    expect(both![1]).toMatch(/overflow-y: auto;/);
    // A column that wraps would grow a second column instead of scrolling.
    expect(both![1]).toMatch(/flex-wrap: nowrap;/);
    expect(rules).toMatch(/\n\.map-found-box > \* \{\s*flex: none;/);
    expect(both![1]).not.toMatch(/max-height|min-height/);
  });
});

describe('the Research Center chart has a fourth tier for the combos (ID-264)', () => {
  it('a hidden tab’s panel stays hidden (ID-284: two tabs share the window)', () => {
    expect(rules).toMatch(/\.research-body\[hidden\] \{\s*display: none;/);
  });

  it('four tier columns, a line layer across all of them, and room for the panel beside it', () => {
    expect(rules).toMatch(
      /\.research-chart \{[^}]*grid-template-columns: 72px repeat\(4, minmax\(124px, 1fr\)\);/,
    );
    expect(rules).toMatch(/\.research-chart \{[^}]*min-width: 568px;/);
    expect(rules).toMatch(/\.research-lines \{[^}]*grid-area: 2 \/ 2 \/ 6 \/ 6;/);
    expect(rules).toMatch(
      /\.camp-dialog\[data-tab='upgrades'\],\s*\.camp-dialog\[data-tab='kit'\],\s*\.camp-dialog\[data-tab='grades'\],\s*\.camp-dialog\[data-tab='skills'\] \{\s*width: min\(900px, 100%\);/,
    );
    // Chart (568) + panel (260) + padding and gaps no longer fit below 864px: the panel goes under.
    expect(rules).toMatch(
      /@container \(max-width: 860px\) \{\s*\.research-body \{\s*flex-direction: column;/,
    );
  });

  it('a combo node has a purple edge until bought; its lines are faint, dashed and purple until their node is active or the source researched', () => {
    expect(rules).toMatch(
      /\.research-node\[data-combo='true'\]:not\(\[data-state='done'\]\) \{\s*border-color: var\(--color-epic\);/,
    );
    expect(rules).toMatch(
      /\.research-lines path\[data-combo='true'\] \{\s*stroke: var\(--color-epic\);\s*stroke-dasharray: 5 4;\s*opacity: 0\.25;/,
    );
    expect(rules).toMatch(
      /path\[data-combo='true'\]\[data-done='true'\] \{\s*stroke: var\(--color-ok-border\);\s*stroke-dasharray: none;/,
    );
    expect(rules).toMatch(/path\[data-combo='true'\]\[data-active='true'\] \{\s*opacity: 1;/);
  });
});

describe('panels fit the visible screen on a phone (ID-272)', () => {
  it('sizes by the dynamic viewport, never vh', () => {
    // On a phone, 100vh is the tallest the screen gets with the browser's bars hidden: a
    // Pixel 7 on its side, full screen, measured 383px against 303px shown, which pushed
    // the pre-horde panel's Start off the bottom. 100dvh is what is shown; the same holds
    // for the intro's smaller vh paddings and logo height.
    expect(rules).not.toMatch(/(?<![a-z\d.])\d+(?:\.\d+)?vh\b/);
    expect(rules).toMatch(/100dvh/);
  });
});

describe('the phone shell (ID-273)', () => {
  const query = `@media ${SHORT_TOUCH} {`;
  const at = rules.indexOf(query);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  /** One rule's body inside the shell block. */
  const rule = (selector: string): string => {
    const m = new RegExp(
      `\\n[ \\t]*\\n[ \\t]*${selector.replace(/[.[\]()>~:]/g, '\\$&')} \\{([^}]*)\\}`,
    ).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };
  const px = (body: string, prop: string): number => {
    const m = new RegExp(`(?:^|[\\s;])${prop}: (\\d+)px;`).exec(body);
    if (!m) throw new Error(`no ${prop} in ${body}`);
    return Number(m[1]);
  };

  it('is one block, under the query the camera reads: the phone shell is set in one place', () => {
    expect(at).toBeGreaterThan(0);
    expect(rules.split(query)).toHaveLength(2);
    expect(SHORT_TOUCH).toBe('(pointer: coarse) and (max-height: 540px)');
  });

  it('reserves what the camera does: a 44 px rail each side, a 22 px strip above', () => {
    const leftRail = rule(
      '.roster-button,\n  .inv-button,\n  .map-button,\n  .research-button,\n  .menu-button',
    );
    expect(px(leftRail, 'width')).toBe(HUD_SPACE_SHORT.left);
    expect(px(rule('.scrap-chip'), 'width')).toBe(HUD_SPACE_SHORT.right);
    expect(px(rule('.hud-speed'), 'width')).toBe(HUD_SPACE_SHORT.right);
    const strip = rule('.hud-bar,\n  .hud-fight-bar');
    expect(px(strip, 'height')).toBe(HUD_SPACE_SHORT.top);
    expect(px(strip, 'left')).toBe(HUD_SPACE_SHORT.left);
    expect(px(strip, 'right')).toBe(HUD_SPACE_SHORT.right);
    expect(HUD_SPACE_SHORT.bottom).toBe(0);
  });

  it('every rail target is at least 44 px wide and tall: five left buttons share the height, the speeds are 44 px', () => {
    const left = rule(
      '.roster-button,\n  .inv-button,\n  .map-button,\n  .research-button,\n  .menu-button',
    );
    expect(left).toMatch(/height: 20%;/);
    for (const [name, top] of [
      ['roster', 0],
      ['inv', 20],
      ['map', 40],
      ['research', 60],
      ['menu', 80],
    ] as const) {
      expect(rule(`.${name}-button`)).toMatch(new RegExp(`top: ${top}%?;`));
    }
    const speed = rule('.hud-speed-button');
    expect(px(speed, 'width')).toBeGreaterThanOrEqual(44);
    expect(px(speed, 'height')).toBeGreaterThanOrEqual(44);
    const skill = rule(
      '.hud-skills .hud-skills-item:not([hidden]),\n  .hud-skills .hud-strike .hud-skill:not([hidden])',
    );
    expect(px(skill, 'min-width')).toBeGreaterThanOrEqual(44);
    expect(px(skill, 'min-height')).toBeGreaterThanOrEqual(44);
  });

  it('the info strip is one line of 22 px at most, its held chips 22 px tall and at least 32 wide', () => {
    for (const sel of [
      '.hud-corner',
      '.hud-corner-panel',
      '.hud-held',
      '.hud-held-row',
      '.hud-held-card',
    ]) {
      expect(px(rule(sel), 'height')).toBeLessThanOrEqual(22);
    }
    const chip = rule('.hud-held-card');
    expect(px(chip, 'width')).toBeGreaterThanOrEqual(32);
    expect(chip).toMatch(/flex: none;/);
    // Flush, and one line: they scroll, never wrap.
    const row = rule('.hud-held-row');
    expect(row).toMatch(/flex-wrap: nowrap;/);
    expect(row).toMatch(/gap: 0;/);
  });

  it('only the held row scrolls sideways: the strip would clip the tip under its chips', () => {
    expect(rule('.hud-held-row')).toMatch(/overflow-x: auto;/);
    expect(rule('.hud-held')).not.toMatch(/overflow/);
  });

  it('the rails stand over the windows, whose scrims leave them bare (a confirmation covers all)', () => {
    expect(rule('.scrap-chip')).toMatch(/z-index: 1;/);
    expect(
      rule('.roster-button,\n  .inv-button,\n  .map-button,\n  .research-button,\n  .menu-button'),
    ).toMatch(/z-index: 1;/);
    expect(rule('.menu-scrim,\n  .camp-scrim')).toMatch(
      new RegExp(`inset: 0 ${HUD_SPACE_SHORT.left}px;`),
    );
    // Outside the shell the scrims have no z-index and the confirmation's is above the rails'.
    expect(rules).toMatch(/\.confirm-scrim \{\s*z-index: 10;/);
    expect(shell).not.toMatch(/\.confirm-scrim/);
  });

  it('the rail icons are drawn only here: hidden by a base rule outside the block', () => {
    expect(rules.slice(0, at)).toMatch(/\n\.rail-icon,\s*\.menu-version \{\s*display: none;\s*\}/);
    expect(rule('.rail-icon,\n  .map-globe,\n  .research-flask')).toMatch(/display: block;/);
  });

  it('the old stacked-column rules are gone: no hit-area pseudo-elements, no scoped speed column', () => {
    expect(shell).not.toMatch(/\.hud-speed > button::after/);
    expect(shell).not.toMatch(/body:not\(:has\(\.hud-debrief/);
  });
});

describe('the phone shell keeps hidden skill-row items hidden (ID-273)', () => {
  it('shows a skill-bar item or the strike only when it is not [hidden]', () => {
    const at = rules.indexOf(`@media ${SHORT_TOUCH} {`);
    const block = rules.slice(at, rules.indexOf('\n}\n', at));
    const shows = [
      ...block.matchAll(/([^{}]*\.hud-(?:skills-item|strike)[^{}]*)\{[^}]*display: flex;/g),
    ].map((m) => m[1]!);
    expect(shows.length).toBeGreaterThan(0);
    for (const s of shows)
      for (const sel of s.split(',')) expect(sel, sel).toMatch(/:not\(\[hidden\]\)/);
  });
});

describe('the phone fight HUD (ID-275)', () => {
  const query = `@media ${SHORT_TOUCH} {`;
  const at = rules.indexOf(query);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** One rule's body inside the shell block (the exact selector text, comma lists included). */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|\\n)  ${esc(selector)} \\{([^}]*)\\}`).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };
  const px = (body: string, prop: string): number => {
    const m = new RegExp(`(?:^|[\\s;])${prop}: (\\d+)px;`).exec(body);
    if (!m) throw new Error(`no ${prop} in ${body}`);
    return Number(m[1]);
  };

  it('leaves the shared 540 px blocks byte for byte as they were on main', () => {
    const blocks = [...rules.matchAll(/@media \(max-height: 540px\) \{[\s\S]*?\n\}\n/g)].map(
      (m) => m[0],
    );
    const digest = createHash('sha256').update(blocks.join('')).digest('hex');
    expect(blocks).toHaveLength(4);
    expect(digest).toBe('fa01d46796d7f513dc0273804d1bb44ebacd1c84da1da07367b522e34e8efcda');
  });

  it('the skill rail is the foot of the right rail: right 0, 44 wide, the Airstrike 4 px above the bottom edge', () => {
    const bar = rule('.hud-skills');
    expect(px(bar, 'width')).toBe(44);
    expect(bar).toMatch(/right: 0;/);
    expect(bar).toMatch(/bottom: 4px;/);
    expect(bar).toMatch(/flex-direction: column-reverse;/);
    expect(bar).toMatch(/justify-content: flex-start;/);
    // No 22 px row for the old floating pill.
    expect(shell).not.toMatch(/row-gap: 2[0-9]px/);
  });

  it('the Auto pill is clipped to nothing, still focusable, with no tap area, and its focus shows on the button', () => {
    const pill = rule('.hud-auto-pill');
    expect(pill).toMatch(/clip-path: inset\(50%\);/);
    expect(pill).toMatch(/pointer-events: none;/);
    expect(pill).toMatch(/width: 1px;/);
    expect(pill).not.toMatch(/display: none/);
    expect(rule('.hud-auto-pill::before')).toMatch(/content: none;/);
    expect(rule('.hud-strike:has(.hud-auto-pill:focus-visible) .hud-skill')).toMatch(
      /outline: 2px solid var\(--color-focus\);/,
    );
  });

  it('one look per Airstrike state: a cooldown sweep, an Auto frame with a label, a hold ring', () => {
    const sweep = rule('.hud-strike::before');
    expect(sweep).toMatch(/conic-gradient\(/);
    expect(sweep).toMatch(/var\(--cool, 0\) \* 1%/);
    expect(sweep).toMatch(/pointer-events: none;/);
    const on = `.hud-strike[data-auto='on']:has(.hud-auto-pill:not([hidden]))`;
    const frame = rule(`${on} .hud-skill,\n  ${on} .hud-skill:disabled`);
    expect(frame).toMatch(/box-shadow: inset 0 0 0 2px var\(--color-accent\);/);
    const label = rule(`${on}::after`);
    expect(label).toMatch(/content: 'AUTO';/);
    expect(px(label, 'font-size')).toBeGreaterThanOrEqual(9);
    expect(label).toMatch(/background: var\(--color-accent\);/);
    expect(label).toMatch(/color: var\(--color-text-on-accent\);/);
    // Different drawings, so both together stay readable.
    expect(frame).not.toMatch(/conic-gradient/);
    expect(sweep).not.toMatch(/box-shadow/);
    expect(contrast('--color-text-on-accent', '--color-accent')).toBeGreaterThanOrEqual(4.5);
    // The held ring sits inside the button, drawn only while the base rule shows it.
    const ring = rule('.hud-hold-ring');
    expect(ring).toMatch(/inset: 2px;/);
    expect(ring).not.toMatch(/visibility/);
  });

  it('the hints sit left of the rail at the field edge, never above the Auto button or over the middle', () => {
    for (const sel of ['.hud-skills > .hud-auto-note', '.hud-strike-hint']) {
      const body = rule(sel);
      expect(body).toMatch(/right: calc\(100% \+ var\(--space-6\)\);/);
      expect(body).toMatch(/left: auto;/);
    }
  });

  it('the level-up offer sits under the 22 px strip, within the window, and may scroll', () => {
    const cards = rule('.hud-cards');
    expect(px(cards, 'top')).toBeGreaterThanOrEqual(HUD_SPACE_SHORT.top + 4);
    expect(cards).toMatch(/max-height: calc\(100dvh - 30px\);/);
    expect(cards).toMatch(/overflow-y: auto;/);
    // The shared offer rules (top 34) and the old shell's (top 4) are replaced here.
    expect(shell).not.toMatch(/\.hud-cards,\s*\.hud-result\.hud-debrief/);
  });

  it('Reroll, Skip and Ban: 44 px tall, 8 px apart, a tap zone no bigger than the button, Ban set apart', () => {
    const actions = rule('.hud-cards > .hud-offer-actions');
    expect(actions).toMatch(/position: static;/);
    expect(actions).toMatch(/flex-direction: column;/);
    expect(actions).toMatch(/gap: var\(--space-8\);/);
    expect(tokens.get('--space-8')).toBe('8px');
    const act = rule('.hud-cards .hud-offer-act');
    expect(px(act, 'height')).toBeGreaterThanOrEqual(44);
    expect(px(act, 'min-height')).toBeGreaterThanOrEqual(44);
    expect(rule('.hud-cards .hud-offer-act::after')).toMatch(/inset: 0;/);
    expect(rule('.hud-cards .hud-offer-ban')).toMatch(/border-color: var\(--color-danger\);/);
  });

  it('the offer has no 1/2/3 key row, and its tag sits in the art corner', () => {
    expect(rule('.hud-card-has-art .hud-card-key')).toMatch(/display: none;/);
    const tag = rule('.hud-card-has-art .hud-card-tag');
    expect(tag).toMatch(/bottom: 0;/);
    expect(rule('.hud-card-has-art > .hud-card-art')).toMatch(/position: relative;/);
  });

  it('narrow offer cards keep whole words: the name takes the full width under the plate, by the row width', () => {
    const m = /@container \(max-width: 560px\) \{([\s\S]*?)\n {2}\}\n/.exec(shell);
    expect(m).not.toBeNull();
    const narrow = m![1]!;
    // Still a grid (a block-flow button centres its content); the plate shares row 1 with the
    // rarity line only, and the name spans both columns under it, never clipped.
    expect(narrow).not.toMatch(/display: block;|float:/);
    expect(narrow).toMatch(
      /\.hud-card\.hud-card-has-art \{\s*grid-template-columns: 32px minmax\(0, 1fr\);/,
    );
    expect(narrow).toMatch(
      /\.hud-card-has-art > \.hud-card-title \{[^}]*grid-column: 1 \/ -1;[^}]*overflow: visible;/,
    );
    // ID-367: the rarity line beside the plate wraps by whole words (two lines fit the 32 px
    // plate), instead of a row of its own that made the card a line too tall on Linux fonts.
    expect(narrow).toMatch(
      /\.hud-card-has-art > \.hud-card-kind \{[^}]*grid-column: 2;[^}]*grid-row: 1;[^}]*line-height: 12px;/,
    );
    expect(narrow).not.toMatch(/white-space: nowrap/);
    // The row is the container and the cards' scroll box: the buttons never scroll away.
    const row = rule('.hud-cards:has(> .hud-offer-actions) > .hud-card-row');
    expect(row).toMatch(/container-type: inline-size;/);
    expect(row).toMatch(/overflow-y: auto;/);
    expect(row).toMatch(/max-height: calc\(100dvh - 30px - 12px\);/);
  });

  it('the version label is hidden here and shown in Help; a base rule hides the Help line elsewhere', () => {
    expect(rule('.version')).toMatch(/display: none;/);
    expect(rule('.menu-version')).toMatch(/display: block;/);
    expect(rules.slice(0, at)).toMatch(/\.menu-version \{\s*display: none;/);
  });

  it('a 640 px wide window matches the same rules as 641: no width query decides the shell', () => {
    expect(shell).not.toMatch(/@media[^{]*\bwidth/);
  });
});

describe('the phone squad screen and result (ID-274)', () => {
  const query = `@media ${SHORT_TOUCH} {`;
  const at = rules.indexOf(query);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** One rule's body inside the shell block (the exact selector text, comma lists included). */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|\\n)  ${esc(selector)} \\{([^}]*)\\}`).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };

  it('the panel has a definite height and is a grid: header across, body left, foot column right', () => {
    const panel = rule('.hud-result.hud-debrief');
    expect(panel).toMatch(/display: grid;/);
    expect(panel).toMatch(/height: calc\(100dvh - 8px\);/);
    expect(panel).toMatch(/grid-template-columns: minmax\(0, 1fr\) 224px;/);
    expect(panel).toMatch(/grid-template-rows: auto minmax\(0, 1fr\);/);
    expect(rule('.hud-debrief .hud-result-head')).toMatch(/grid-column: 1 \/ -1;/);
    expect(rule('.hud-debrief .hud-result-scroll')).toMatch(/grid-column: 1;/);
  });

  it('the actions are a 44 px icon column right of the cards; the cards a grid of their own (ID-288)', () => {
    const section = rule('section.debrief-squad');
    expect(section).toMatch(/display: grid;/);
    expect(section).toMatch(/grid-template-columns: minmax\(0, 1fr\) 44px;/);
    expect(section).toMatch(/gap: var\(--space-8\);/);
    const head = rule('.debrief-squad-head');
    expect(head).toMatch(/grid-row: 1;\s*grid-column: 2;/);
    expect(head).toMatch(/flex-direction: column;/);
    const grid = rule('.squad-grid');
    expect(grid).not.toMatch(/display: contents/);
    expect(grid).toMatch(/grid-row: 1;\s*grid-column: 1;/);
    expect(grid).toMatch(/repeat\(auto-fill, minmax\(128px, 1fr\)\)/);
    expect(rule('section.debrief-squad > .debrief-bench')).toMatch(/grid-column: 1 \/ -1;/);
    expect(rule('.debrief-squad-title')).toMatch(/clip-path: inset\(50%\);/);
  });

  it('a squad card is whole one 44 px tap target; Best gun and Change squad are 44 px icon buttons', () => {
    expect(rule('.squad-card')).toMatch(/position: relative;\s*min-height: 44px;/);
    expect(rule('.squad-card-open::after')).toMatch(/position: absolute;\s*inset: 0;/);
    const actions = rule('.debrief-change-squad,\n  .debrief-best-guns');
    expect(actions).toMatch(/width: 44px;\s*min-height: 44px;/);
    // The words stay the name, read out only.
    expect(rule('.debrief-action-label')).toMatch(/clip-path: inset\(50%\);/);
    expect(rule('.debrief-chips .debrief-details')).toMatch(/min-height: 44px;/);
  });

  it('the joiners: 220 px columns, 8 px gaps, 32 px text rows, 44 px answers', () => {
    const join = rule('.debrief-join');
    expect(join).toMatch(/repeat\(auto-fit, minmax\(220px, 1fr\)\)/);
    expect(join).toMatch(/gap: var\(--space-8\);/);
    expect(rule('.join-row')).toMatch(/min-height: 44px;/);
    // Two 16 px lines at most (32 px of text), plain flow so the name keeps its space.
    expect(rule('.join-who')).toMatch(/line-height: 16px;/);
    expect(rule('.join-who')).not.toMatch(/display: flex/);
  });

  it('the foot is a column: the horde card scrolls, the skills and Start stay pinned', () => {
    const foot = rule('.hud-debrief .hud-result-foot');
    expect(foot).toMatch(/grid-column: 2;/);
    expect(foot).toMatch(/display: flex;\s*flex-direction: column;/);
    expect(foot).toMatch(/min-height: 0;/);
    const pick = rule('.hud-debrief .hud-horde-pick');
    // ID-367: it keeps its select whole (a wrapped header cut it off); a wrapped header cannot cut it off.
    expect(pick).toMatch(/flex: 0 1 auto;/);
    expect(pick).toMatch(/min-height: 56px;/);
    expect(pick).toMatch(/overflow-y: auto;/);
    // One scrolling column: a wrapping column sent the select and Power past the card's edge.
    expect(pick).toMatch(/flex-wrap: nowrap;/);
    expect(rule('.hud-debrief .hud-start-row')).toMatch(/flex: none;\s*margin-top: auto;/);
    // The loot chip: the gun on its own line, the level and DPS under it (no "…").
    expect(rule('.gun-chip-name')).toMatch(/display: contents;/);
    expect(rule('.gun-chip-gun')).toMatch(/flex: 0 0 100%;/);
    expect(rule('.gun-chip-gun')).not.toMatch(/ellipsis|line-clamp/);
  });

  it('the new selectors live only in the phone shell: desktop and iPad are unchanged', () => {
    const outside = rules.replace(shell, '');
    for (const s of [
      'section.debrief-squad',
      '.squad-card-open::after',
      'minmax(0, 1fr) 224px',
      '.debrief-action-label',
      '.gun-chip-lv',
      '.gun-chip-gun',
      '.hud-debrief .hud-result-foot {\n    grid-column',
    ])
      expect(outside.includes(s), s).toBe(false);
  });
});

describe('the phone sheets (ID-276)', () => {
  const query = `@media ${SHORT_TOUCH} {`;
  const at = rules.indexOf(query);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** One rule's body inside the shell block (the exact selector text, comma lists included). */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|\\n)  ${esc(selector)} \\{([^}]*)\\}`).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };
  const px = (body: string, prop: string): number => {
    const m = new RegExp(`(?:^|[;\\s])${prop}: (\\d+)px;`).exec(body);
    if (!m) throw new Error(`no ${prop} in ${body}`);
    return +m[1]!;
  };

  it('a sheet hangs from the top edge between the rails, the width of the gap, as tall as its content', () => {
    const scrims = rule('.menu-scrim,\n  .camp-scrim');
    expect(scrims).toMatch(/inset: 0 44px;/);
    expect(scrims).toMatch(/padding: 0;/);
    expect(scrims).toMatch(/place-items: start center;/);
    // Every tab the later rules size (Craft, Research, Weapons) is beaten by name, not by order.
    const sheet = rule(
      [
        '.menu-scrim .menu',
        '.camp-scrim .camp-dialog',
        ".camp-scrim .camp-dialog[data-tab='weapons']",
        ".camp-scrim .camp-dialog[data-tab='craft']",
        ".camp-scrim .camp-dialog[data-tab='upgrades']",
        ".camp-scrim .camp-dialog[data-tab='kit']",
        ".camp-scrim .camp-dialog[data-tab='grades']",
        ".camp-scrim .camp-dialog[data-tab='skills']",
        ".camp-scrim .camp-dialog[data-tab='logistics']",
      ].join(',\n  '),
    );
    expect(sheet).toMatch(/width: 100%;/);
    expect(sheet).toMatch(/height: auto;/);
    expect(sheet).toMatch(/max-height: 100%;/);
    expect(sheet).toMatch(/border-radius: 0;/);
  });

  it('the header is 30 px (2 px of top padding); its controls are real 44 px boxes reaching 16 px past it, 8 px apart', () => {
    const head = rule('.camp-head,\n  .menu-scrim .menu-tabs');
    expect(px(head, 'height')).toBe(30);
    const TOP_PAD = 2;
    expect(head).toMatch(new RegExp(`padding: ${TOP_PAD}px var\\(--space-8\\) 0;`));
    expect(head).toMatch(/gap: var\(--space-8\);/);
    const pill = rule('.camp-tabs .camp-tab,\n  .menu-scrim .menu-tabs .menu-tab');
    expect(px(pill, 'height')).toBe(44);
    expect(px(pill, 'min-height')).toBe(44);
    expect(rule('.camp-tools .hud-button')).toMatch(/height: 44px;\s*min-height: 44px;/);
    expect(rule('.camp-tabs')).toMatch(/gap: var\(--space-8\);/);
    expect(rule('.camp-tools')).toMatch(/gap: var\(--space-8\);/);
    // No pseudo-element hit area: the box is the target.
    expect(shell).not.toMatch(/\.camp-tab::after|\.menu-tab::after|\.camp-tools[^{]*::after/);
    // The body starts 24 px under the line: 16 for the reach and 8 clear.
    expect(px(head, 'margin-bottom')).toBe(24);
    // The pills hang from the head's 2 px top padding (TOP_PAD), so their reach is measured from it.
    expect(TOP_PAD + px(pill, 'height') - px(head, 'height') + 8).toBe(px(head, 'margin-bottom'));
    expect(px(head, 'height') + px(head, 'margin-bottom')).toBe(54);
  });

  it('the status line shares the band: a 16 px line between the pills and the tools', () => {
    const foot = rule('.camp-head > .camp-foot');
    expect(foot).toMatch(/flex: 1 1 0;/);
    expect(foot).toMatch(/min-width: 0;/);
    expect(px(foot, 'height')).toBe(16);
    // 30 + 16 = 46: inside the 28..52 band, under the 44 px reach only beside the pills.
    expect(px(foot, 'margin-top') + px(foot, 'height')).toBeLessThanOrEqual(52);
    expect(px(foot, 'margin-top')).toBeGreaterThanOrEqual(28);
    expect(foot).toMatch(/pointer-events: none;/);
    const status = rule('.camp-head .camp-status,\n  .camp-head .camp-status > *');
    expect(status).toMatch(/white-space: nowrap;/);
    expect(status).toMatch(/text-overflow: ellipsis;/);
  });

  it('the header row fits 552 px (a 640 px screen less the rails): pills, tools and a status line', () => {
    const pill = rule('.camp-tabs .camp-tab,\n  .menu-scrim .menu-tabs .menu-tab');
    const width = px(pill, 'width');
    expect(px(pill, 'min-width')).toBe(width);
    // Weapons and Craft: two pills 8 px apart, 8 px padding each side; Best gun beside them.
    const pills = 2 * width + 8;
    expect(pills + 16).toBeLessThan(552 / 2);
    // The Menu: four pills (Settings, Save, Help, Cards) and the Paused chip; the chip goes before any
    // pill shrinks.
    const menu = 4 * width + 3 * 8 + 16;
    expect(menu + 100).toBeLessThanOrEqual(552);
    const dropped =
      /@container \(max-width: (\d+)px\) \{\s*\.menu-scrim \.menu-chip \{\s*display: none;/.exec(
        shell,
      );
    expect(dropped).not.toBeNull();
    expect(+dropped![1]! + 1).toBeGreaterThanOrEqual(menu + 100);
    expect(+dropped![1]! + 1).toBeLessThan(552);
  });

  it('what the sheet hides stays hidden whatever display the control has elsewhere', () => {
    const hidden = rule(
      [
        '.camp-close[hidden]',
        '.camp-hint[hidden]',
        '.camp-done[hidden]',
        '.camp-tab[hidden]',
        '.menu-close[hidden]',
        '.menu-foot[hidden]',
      ].join(',\n  '),
    );
    expect(hidden).toMatch(/display: none;/);
  });

  it('Craft: the body starts at 52 px, an empty list is one line, the sheet is under 80 px', () => {
    const body = rule('.camp-scrim .craft-body');
    expect(body).toMatch(/padding: 0 var\(--space-8\) var\(--space-4\);/);
    expect(rule('.camp-scrim .craft-list > .craft-head,\n  .camp-scrim .craft-note')).toMatch(
      /display: none;/,
    );
    expect(rule('.camp-scrim .craft-main:not(:has(.craft-area))')).toMatch(
      /grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(rule('.camp-scrim .craft-list:only-child')).toMatch(/height: auto;\s*min-height: 0;/);
    // 28 header + 24 band + one 16 px line + 4 padding + 1 border: the limit is 80.
    expect(28 + 24 + 16 + 4 + 1).toBeLessThanOrEqual(80);
    // The shared rules it beats come later in the file, with less weight.
    const later = rules.indexOf(".camp-dialog[data-tab='craft'] {", at + shell.length);
    expect(later).toBeGreaterThan(at + shell.length);
    expect(rules.indexOf('.craft-list {\n  height: 0;', at + shell.length)).toBeGreaterThan(0);
  });

  it('Research: the chart shares 552 px with a 48 px label column and nothing wider than the sheet', () => {
    const chart = rule('.camp-scrim .research-chart');
    expect(chart).toMatch(/grid-template-columns: 48px repeat\(4, minmax\(0, 1fr\)\);/);
    expect(chart).toMatch(/min-width: 0;/);
    const body = rule('.camp-scrim .research-body');
    expect(body).toMatch(/padding: var\(--space-4\);/);
    expect(body).toMatch(/overflow-x: auto;/);
    // The later shared rules (72 px column, 568 px minimum) are beaten by the prefix.
    expect(rules.indexOf('.research-chart {', at + shell.length)).toBeGreaterThan(0);
    expect(rules.indexOf('.research-body {', at + shell.length)).toBeGreaterThan(0);
  });

  it('Research (ID-278): four equal 56 px rows fit under the header at 303 px, every word 11 px or more', () => {
    const rows = /grid-template-rows: auto repeat\(4, (\d+)px\);/.exec(
      rule('.camp-scrim .research-chart'),
    );
    const row = +rows![1]!;
    // The lines are drawn in cell units, so equal rows keep every end on its node.
    expect(row).toBe(56);
    // 28 header + 8 gap + 1 border, 4 + 4 body padding, 18 tier header, four rows.
    expect(28 + 8 + 1 + 4 + 4 + 18 + 4 * row).toBeLessThanOrEqual(303);
    // A node is the row less 4 px above and below: at least 44 px, 8 px from the next.
    const node = rule('.camp-scrim .research-node');
    // 4 px at the sides too (ID-298): the node's picture needed the room, the lines end under it.
    expect(node).toMatch(/margin: var\(--space-4\);/);
    expect(row - 2 * 4).toBeGreaterThanOrEqual(44);
    const px = (sel: string): number => +/font-size: (\d+)px;/.exec(rule(sel))![1]!;
    for (const sel of [
      '.camp-scrim .research-node-name',
      '.camp-scrim .research-node-face',
      '.camp-scrim .research-branch',
    ])
      expect(px(sel), sel).toBeGreaterThanOrEqual(11);
    // Capitals at 11 px would not fit the label column.
    expect(rule('.camp-scrim .research-branch')).toMatch(/text-transform: none;/);
    // A node's text fits its box: two 13 px name lines and one 13 px face line, 2 + 2 padding,
    // 2 border: the face never wraps and drops "Needs " and " Scrap", names never break mid-word.
    expect(13 * 2 + 13 + 2 + 2 + 2).toBeLessThanOrEqual(row - 8);
    const face = rule('.camp-scrim .research-node-face');
    expect(face).toMatch(/white-space: nowrap;/);
    expect(rule('.camp-scrim .research-face-lead,\n  .camp-scrim .research-face-unit')).toMatch(
      /display: none;/,
    );
    const name = rule('.camp-scrim .research-node-name');
    expect(name).toMatch(/hyphens: manual;/);
    expect(name).toMatch(/word-break: normal;/);
  });

  it('Ammo & throwables (ID-284 to ID-286): eight 42 px rows, the tier row sticky, the sixth half cut off at 303 px', () => {
    const chart = rule(".camp-scrim .research-chart[data-tab='kit']");
    // 68 px for the branch names (ID-298): "Incendiary" and "Flashbang" were clipped at 48.
    expect(chart).toMatch(/grid-template-columns: 68px repeat\(3, minmax\(0, 1fr\)\);/);
    const rows = /grid-template-rows: auto repeat\(8, (\d+)px\);/.exec(chart);
    const row = +rows![1]!;
    expect(row).toBe(42);
    // Measured at 862 x 303: the body starts 52 px down and is 250 px tall with 4 px of padding above
    // the 16 px tier row; five rows and part of the sixth show, so the chart scrolls (the cue).
    const shown = 303 - 56 - 16;
    expect(5 * row).toBeLessThan(shown);
    expect(6 * row).toBeGreaterThan(shown);
    // Half of the sixth node (34 px high) is in view: cut off, not whole and not hidden.
    const cut = shown - 5 * row - 4;
    expect(cut).toBeGreaterThanOrEqual(10);
    expect(cut).toBeLessThanOrEqual(34 - 10);
    // The tier row (and the empty corner) stick 4 px above the body's padding, over its colour.
    const tier = rule(
      ".camp-scrim .research-chart[data-tab='kit'] .research-tier,\n  .camp-scrim .research-chart[data-tab='kit']::before",
    );
    expect(tier).toMatch(/position: sticky;/);
    expect(tier).toMatch(/top: calc\(0px - var\(--space-4\)\);/);
    expect(tier).toMatch(/background: var\(--color-panel-solid\);/);
    expect(tier).toMatch(/z-index: 2;/);
    // Its scroll box is not a scroller here, or the sticky row would stick to it.
    expect(rule('.camp-scrim #camp-panel-kit .research-scroll')).toMatch(/overflow: visible;/);
    // Only the kit pane: the Upgrades pane keeps its sideways scroll (and its fade cue).
    expect(rules).not.toMatch(/\.camp-scrim \.research-scroll \{/);
    const node = rule(".camp-scrim .research-chart[data-tab='kit'] .research-node");
    expect(node).toMatch(/margin: 4px;/);
    expect(node).toMatch(/padding-block: 1px;/);
    expect(rule('.camp-scrim .research-kit-note')).toMatch(/display: none;/);
    // One 13 px name over one 13 px face line, 1 + 1 padding, 2 border; 4 px clear above and below,
    // so two nodes stay 8 px apart (the phone's touch spacing).
    expect(13 + 13 + 1 + 1 + 2).toBeLessThanOrEqual(row - 8);
    // The two Research pills are wide enough for two lines of 11 px, not an ellipsis.
    const pill = rule(
      ".camp-scrim .camp-dialog[data-tab='upgrades'] .camp-tabs .camp-tab,\n  .camp-scrim .camp-dialog[data-tab='kit'] .camp-tabs .camp-tab,\n  .camp-scrim .camp-dialog[data-tab='grades'] .camp-tabs .camp-tab,\n  .camp-scrim .camp-dialog[data-tab='skills'] .camp-tabs .camp-tab,\n  .camp-scrim .camp-dialog[data-tab='logistics'] .camp-tabs .camp-tab",
    );
    expect(pill).toMatch(/width: 112px;/);
    expect(pill).toMatch(/white-space: normal;/);
    // The desktop chart: three columns, eight 68 px rows (eight 72 px rows overflowed the shortest iPad's, 768 px, dialog by 20 px), the line layer across all of them.
    expect(rules).toMatch(
      /\.research-chart\[data-tab='kit'\] \{[^}]*grid-template-columns: 88px repeat\(3, minmax\(124px, 1fr\)\);[^}]*grid-template-rows: auto repeat\(8, 68px\);/,
    );
    expect(rules).toMatch(
      /\.research-chart\[data-tab='kit'\] \.research-lines \{\s*grid-area: 2 \/ 2 \/ 10 \/ 5;/,
    );
  });

  it('Combine all (ID-316): a 44 px button on the phone beside the slots button, 8 px apart; the stash head takes a second row under the tabs at a narrow stash; the confirm buttons are 44 px on touch', () => {
    expect(shell).toMatch(
      /\.camp-scrim \.inv-stash-head \.inv-combine-all \{[^}]*min-height: 44px;/,
    );
    expect(shell).toMatch(/\.inv-combine-all \+ \.inv-buy \{\s*margin-left: var\(--space-8\);/);
    expect(shell).toMatch(
      /@container \(max-width: 359px\) \{[\s\S]*?\.inv-stash-head \{\s*flex-wrap: wrap;\s*margin-left: 0;[\s\S]*?\.inv-stash-heading \{[^}]*min-height: 44px;[^}]*margin-left: 148px;/,
    );
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.confirm-actions \.menu-action \{\s*min-height: 44px;/,
    );
  });

  it('Upgrade squad (ID-317): a 44 px button on touch; on the phone shell the squad head wraps and the button takes a full row of its own, 8 px below the heading and the ⓘ', () => {
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.inv-squad-head \.inv-upgrade-squad \{\s*min-height: 44px;/,
    );
    expect(shell).toMatch(
      /\.camp-scrim \.inv-squad-head \{\s*flex-wrap: wrap;\s*row-gap: var\(--space-8\);\s*\}/,
    );
    expect(shell).toMatch(
      /\.camp-scrim \.inv-squad-head \.inv-upgrade-squad \{\s*display: inline-flex;\s*align-items: center;\s*justify-content: center;\s*order: 3;\s*flex: 1 0 100%;\s*min-height: 44px;/,
    );
    // The reason line under a greyed Combine all / Upgrade squad (ID-317), and the heading row's alignment.
    expect(rules).toMatch(/\.inv-squad-head \.inv-upgrade-squad \{\s*min-height: 36px;/);
    expect(rules).toMatch(/\.inv-squad-head \.inv-key-toggle \{\s*align-self: center;\s*\}/);
    expect(rules).toMatch(/\n\.inv-bulk-why \{\s*margin: 0;\s*\}/);
    // The squad column is 160 px wide on a phone: the line is small there (the stash's is a full row, at the base size).
    expect(shell).toMatch(
      /\.camp-scrim \.inv-squad-zone \.inv-bulk-why \{\s*margin: 0;\s*font-size: 10px;\s*line-height: 1\.3;\s*\}/,
    );
  });

  it('Auto Best Gun (ID-319): its switch is a 44 px square in the squad heading on the phone shell, a label and box on the Roster header that drops "for everyone" to fit, hidden until researched', () => {
    expect(rules).toMatch(/\.debrief-auto-guns \{\s*display: inline-flex;\s*align-items: center;/);
    expect(shell).toMatch(
      /\.debrief-auto-guns \{\s*flex: none;\s*flex-direction: column;\s*justify-content: center;\s*width: 44px;\s*min-height: 44px;/,
    );
    expect(rules).toMatch(/\.rv-auto-guns\[hidden\] \{\s*display: none;/);
    expect(shell).toMatch(
      /\.camp-scrim \.camp-tools \.rv-best:has\(\+ \.rv-auto-guns:not\(\[hidden\]\)\) \.camp-long \{\s*display: none;/,
    );
    // A 44 px target on any touch screen (an iPad too), the caption 11 px, a divider between the two Best / Auto pairs.
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.debrief-auto-guns,\s*\.rv-auto \{\s*min-height: 44px;\s*padding-inline: var\(--space-8\);/,
    );
    expect(shell).toMatch(/\.debrief-auto-guns \{[^}]*font-size: 11px;/);
    expect(shell).toMatch(
      /\.rv-best:has\(\+ \.rv-auto-guns:not\(\[hidden\]\)\)::before \{\s*content: '';[^}]*width: 1px;/,
    );
    // The rifle picture sits on the SMG's light plate, in the chart and the panel.
    expect(rules).toMatch(
      /\.research-art\[data-art='weapon-rifle'\] \{\s*box-sizing: border-box;[^}]*background: var\(--color-art-plate\);/,
    );
  });

  it('Card Block (ID-334): the picker swaps in for the chart, its grid scrolls inside the pane with 8 px gaps, chips and buttons are 44 px on any touch screen', () => {
    expect(rules).toMatch(
      /\.research-detail\[hidden\],\s*\.research-scroll\[hidden\],\s*\.research-block-pane\[hidden\] \{\s*display: none;/,
    );
    expect(rules).toMatch(
      /\.research-body\[data-picker='true'\] \{\s*align-items: stretch;\s*overflow: hidden;/,
    );
    expect(rules).toMatch(
      /\.research-block-grid \{\s*display: grid;\s*grid-template-columns: repeat\(auto-fill, minmax\(168px, 1fr\)\);[^}]*gap: var\(--space-8\);[^}]*overflow-y: auto;/,
    );
    expect(rules).toMatch(/\.research-block-chip \{[^}]*min-height: 32px;/);
    // Chip pictures sit on the light plate; the phone shell drops the rule line's first sentence and runs
    // the warnings on after it, so the two take two lines.
    expect(rules).toMatch(/\.research-block-art \{[^}]*background: var\(--color-art-plate\);/);
    expect(shell).toMatch(/\.camp-scrim \.research-block-rule-main \{\s*display: none;/);
    expect(shell).toMatch(/\.camp-scrim \.research-block-notes > p \{\s*display: inline;/);
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.research-block-chip,\s*\.research-block-done,\s*\.research-choose \{\s*min-height: 44px;/,
    );
  });

  it('Auto Salvage (ID-318): the select is 44 px on touch; on the phone shell label and select share one non-shrinking row, 8 px under the stash head, the note small under them', () => {
    expect(rules).toMatch(/\.inv-auto-salvage \{\s*display: flex;\s*flex-wrap: wrap;/);
    expect(rules).toMatch(
      /@media \(pointer: coarse\) \{\s*\.inv-auto-salvage \.inv-auto-salvage-select \{\s*min-height: 44px;/,
    );
    expect(shell).toMatch(
      /\.camp-scrim \.inv-stash-zone > \.inv-auto-salvage \{\s*flex: none;\s*flex-wrap: nowrap;\s*gap: var\(--space-8\);\s*margin-top: var\(--space-4\);/,
    );
    expect(shell).toMatch(
      /\.camp-scrim \.inv-auto-salvage \.inv-auto-salvage-select \{\s*flex: 1 1 0;\s*min-width: 0;\s*max-width: 220px;\s*min-height: 44px;/,
    );
    expect(shell).toMatch(
      /\.camp-scrim \.inv-stash-zone > \.inv-auto-salvage-note \{\s*flex: none;\s*margin: 0;\s*font-size: 10px;/,
    );
    // A patrol gun Auto Salvage took is greyed in the report.
    expect(rules).toMatch(/\.map-found-gun\.map-found-salvaged \{\s*opacity: 0\.55;/);
  });

  it('Logistics (ID-312): its chart has implicit rows (52 px since ID-345, 50 px on an iPad portrait, 54 px with a group folded, 54 since ID-316 and 60 before it, 52 px on the phone) and no tier row; a fourth 112 px pill', () => {
    // The base chart's explicit rows (a tier row and four) must not reach it: none.
    expect(rules).toMatch(
      /\.research-chart\[data-tab='logistics'\] \{\s*--logi-row: 52px;[^}]*grid-auto-rows: var\(--logi-row\);[^}]*grid-template-columns: 56px 72px;[^}]*grid-template-rows: none;/,
    );
    // ID-347: a group button keeps clear of the branch names: 8 px on desktop, 6 px in a 50 px column on the phone.
    expect(rules).toMatch(
      /\.research-chart\[data-tab='logistics'\] \.research-group \{[^}]*margin: 0 var\(--space-8\) 0 0;/,
    );
    expect(rules).toMatch(
      /\.camp-scrim \.research-chart\[data-tab='logistics'\] \{[^}]*grid-template-columns: 50px 62px;/,
    );
    expect(rules).toMatch(
      /\.camp-scrim \.research-chart\[data-tab='logistics'\] \.research-group \{\s*min-height: 44px;\s*margin-inline-end: 6px;/,
    );
    expect(rules).toMatch(
      /@media \(min-width: 700px\) and \(min-height: 600px\) and \(max-height: 800px\) \{\s*\.research-chart\[data-tab='logistics'\],\s*\.research-chart\[data-tab='logistics'\]\[data-folded='true'\] \{\s*--logi-row: 50px;[^}]*\}[^}]*margin-block: 1px;[^}]*padding-block: 0;[^}]*\}[^}]*line-height: 1\.15;[^}]*\}\s*\.research-body:has\(\.research-chart\[data-tab='logistics'\]\) \{/,
    );
    // Twelve rows of 52 px fit a tall window and 50 px rows a window up to 800 px tall (1024x768); a folded group
    // leaves room for the old 54 px in a tall window (ID-345); an iPad portrait window, with the panel under the
    // chart, takes 50 px rows.
    expect(rules).toMatch(
      /\.research-chart\[data-tab='logistics'\]\[data-folded='true'\] \{\s*--logi-row: 54px;/,
    );
    expect(rules).toMatch(
      /@media \(orientation: portrait\) and \(min-width: 700px\) \{\s*\.research-chart\[data-tab='logistics'\],\s*\.research-chart\[data-tab='logistics'\]\[data-folded='true'\] \{\s*--logi-row: 50px;/,
    );
    const chart = rule(".camp-scrim .research-chart[data-tab='logistics']");
    expect(px(chart, '--logi-row')).toBe(52);
    expect(px(chart, '--logi-head')).toBe(52);
    expect(chart).toMatch(/grid-auto-rows: var\(--logi-row\);/);
    expect(chart).toMatch(/grid-template-rows: none;/);
    // One 13 px name over one 13 px face line, 1 + 1 padding, 2 border: 4 px clear above and below
    // in a 52 px row (ID-345), so two nodes stay 8 px apart (the phone's touch spacing).
    const node = rule(".camp-scrim .research-chart[data-tab='logistics'] .research-node");
    expect(node).toMatch(/margin: 4px;[^}]*padding: 1px 2px;/);
    expect(13 + 13 + 2 * Number(/padding: (\d+)px/.exec(node)![1]) + 2).toBeLessThanOrEqual(
      px(chart, '--logi-row') - 2 * px(node, 'margin'),
    );
    // A group button is a 44 px touch target in a 52 px row, a folded group's head row too (ID-345).
    expect(rule(".camp-scrim .research-chart[data-tab='logistics'] .research-group")).toMatch(
      /min-height: 44px;/,
    );
    // A face too long for its quarter-width node ends in an ellipsis (ID-318); the chart's dark pistol and shotgun are lifted.
    expect(rules).toMatch(
      /\.research-chart\[data-tab='logistics'\] \.research-node-face \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/,
    );
    expect(rules).toMatch(
      /\.research-chart\[data-tab='logistics'\] \.research-art\[data-art='weapon-pistol'\] \.research-art-img,\s*\.research-chart\[data-tab='logistics'\] \.research-art\[data-art='weapon-shotgun'\] \.research-art-img \{\s*filter: brightness\(2\.2\)/,
    );
    // A salvaged tile (ID-318) takes a phone row's whole width, its words on a line of their own.
    expect(rules).toMatch(/\.tile\.gun-chip\.gun-chip-salvaged \{\s*grid-column: 1 \/ -1;/);
    // The pill is the other three's: two lines of 11 px, not an ellipsis, 44 px tall like every pill.
    expect(shell).toMatch(
      /\.camp-dialog\[data-tab='grades'\] \.camp-tabs \.camp-tab,\s*\.camp-scrim \.camp-dialog\[data-tab='skills'\] \.camp-tabs \.camp-tab,\s*\.camp-scrim \.camp-dialog\[data-tab='logistics'\] \.camp-tabs \.camp-tab \{\s*width: 112px;/,
    );
    // A sheet under 700 px: four 112 px pills leave the status line about 56 px at 640 and none at
    // 568, so the pills are 100 px and the status takes a line of its own under them.
    const narrow = shell.slice(shell.indexOf('@container (max-width: 700px) {'));
    expect(narrow).toMatch(/flex-wrap: wrap;[^}]*height: auto;/);
    expect(narrow).toMatch(/\.camp-tabs \{\s*flex: 1 1 100%;/);
    expect(narrow).toMatch(/width: 100px;\s*min-width: 100px;/);
    expect(narrow).toMatch(/\.camp-foot \{\s*order: 2;\s*margin-top: 4px;/);
    // A wider sheet keeps the status beside the pills, on up to two 12 px lines (Linux fonts, CI).
    const wide = shell.slice(shell.indexOf('@container (width > 700px) {'));
    expect(wide).toMatch(/\.camp-foot \{\s*height: 24px;\s*margin-top: 28px;/);
    expect(wide).toMatch(/line-height: 12px;\s*white-space: normal;/);
    expect(rule('.camp-tabs .camp-tab,\n  .menu-scrim .menu-tabs .menu-tab')).toMatch(
      /height: 44px;/,
    );
  });

  it('a 568 px phone (ID-312): the Upgrades and kit charts give back width inside a sheet under 500 px', () => {
    const narrow = shell.slice(shell.indexOf('@container (max-width: 500px) {'));
    // Linux fonts (CI): Upgrades scrolls sideways a little rather than put a name on three lines;
    // kit and Logistics names take two lines in 54 px rows (all rows equal, for the connectors).
    expect(narrow).toMatch(
      /data-tab='upgrades'\] \{\s*grid-template-columns: 44px repeat\(4, minmax\(0, 1fr\)\);\s*min-width: 508px;/,
    );
    expect(narrow).toMatch(/data-tab='kit'\] \{\s*grid-template-rows: auto repeat\(8, 54px\);/);
    // Logistics (ID-318): the picture over the name over the state line, 72 px rows, the name across the node's width.
    expect(narrow).toMatch(/data-folded='true'\] \{\s*--logi-row: 72px;/);
    expect(narrow).toMatch(
      /data-tab='logistics'\] \.research-node \{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: auto auto auto;/,
    );
    expect(narrow).toMatch(
      /data-tab='logistics'\] \.research-node-name \{\s*grid-column: 1;\s*grid-row: 2;/,
    );
    expect(narrow).toMatch(/margin-inline: 2px;\s*padding-inline: 2px;/);
    // The picture on the Upgrades nodes stays 18 px: a gun grade's plate is the same size.
    expect(narrow).not.toMatch(/data-tab='upgrades'\] \.research-art/);
  });

  it('World map (ID-278): four areas in a row, a 44 px button, the countdown clear of the name', () => {
    expect(rule('.camp-scrim .map-areas')).toMatch(
      /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
    );
    expect(rule('.camp-scrim .map-send,\n  .camp-scrim .map-open-report')).toMatch(
      /min-height: 44px;/,
    );
    expect(rule('.camp-scrim .map-team')).toMatch(/min-height: 44px;/);
    expect(rule('.camp-scrim .map-time')).toMatch(/top: var\(--space-4\);/);
    // Header 28 + 24 band, 4 + 4 padding, a card of art (68), drops (45), button (44), gaps (21)
    // at 667 px: under the 320 px (and the 303 px of 862).
    expect(52 + 8 + 68 + 45 + 44 + 21 + 1).toBeLessThanOrEqual(303);
  });

  it('the difficulty select is a 44 px box, its label read out only (ID-299)', () => {
    const select = rule('.hud-debrief .hud-mode-select');
    expect(select).toMatch(/box-sizing: border-box;/);
    expect(select).toMatch(/height: 44px;\s*min-height: 44px;/);
    expect(rule('.hud-debrief .hud-mode-pick > .hud-horde-label')).toMatch(
      /clip-path: inset\(50%\);/,
    );
    // The three buttons and their one-line note are gone everywhere (the options say it).
    expect(rules).not.toMatch(/\.hud-mode-(row|note|hint|name)\b|\.hud-mode[ ,:[{]/);
  });

  it('the horde card is tight: 4 px lines, the Power words on one line, its badge by the win cost (ID-278, ID-374)', () => {
    const pick = rule('.hud-debrief .hud-horde-pick');
    expect(pick).toMatch(/gap: var\(--space-4\);/);
    expect(pick).toMatch(/padding: var\(--space-2\) var\(--space-8\);/);
    const power = rule('.hud-debrief .hud-horde-power,\n  .hud-debrief .hud-horde-fit');
    expect(power).toMatch(/white-space: nowrap;/);
    // The line's box steps aside: its words take a whole line, its badge leads the next.
    expect(shell).toMatch(
      /\.hud-debrief \.hud-horde-power:not\(\.hud-horde-injury\) \{\s*display: contents;\s*\}/,
    );
    const words = rule('.hud-debrief .hud-horde-power-text');
    expect(words).toMatch(/flex: 1 0 100%;/);
    expect(words).toMatch(/white-space: nowrap;/);
    expect(rule('.hud-debrief .hud-horde-band')).toMatch(/font-size: 10px;/);
    // No width query: the size follows the viewport's width by a clamp, 10 px to 11 px.
    expect(power).toMatch(/font-size: clamp\(10px, 1\.65vw, 11px\);/);
    // The farm hints are left out of the card (the option says "farm"); the Fit hint stays.
    expect(rule('.hud-debrief .hud-horde-hint:not(.hud-horde-fit-hint)')).toMatch(
      /clip-path: inset\(50%\);/,
    );
  });

  it('the squad panel is opaque on the phone, and the report title takes no ring (ID-278)', () => {
    expect(rule('.hud-result.hud-debrief')).toMatch(/background: var\(--color-panel-solid\);/);
    expect(rule('.camp-scrim .map-area-name:focus')).toMatch(/outline: none;/);
  });

  it('the Menu sheet is opaque, and an empty header keeps 8 px, not 24', () => {
    expect(rule('.menu-scrim .menu')).toMatch(/background: var\(--color-panel-solid\);/);
    expect(tokens.get('--color-panel-solid')).toMatch(/^rgb\(\d+ \d+ \d+\)$/);
    expect(shell).toMatch(/\.camp-head:not\(\s*:has\([\s\S]*?\)\s*\) \{\s*margin-bottom: 8px;/);
  });

  it('the lit rail button is filled with an accent edge toward the sheet', () => {
    const lit = rule(
      ['roster', 'inv', 'map', 'research', 'menu']
        .map((n) => `.${n}-button[aria-expanded='true']`)
        .join(',\n  '),
    );
    expect(lit).toMatch(/background: var\(--color-surface-active\);/);
    // The sheet is to the right of the left rail.
    expect(lit).toMatch(/inset -3px 0 var\(--color-accent\)/);
  });

  it('the sheet rules live only in the phone shell: desktop and iPad are unchanged', () => {
    const outside = rules.replace(shell, '');
    for (const s of [
      '.camp-head > .camp-foot',
      '.menu-scrim .menu-tabs',
      '.menu-scrim .menu-head',
      '.camp-scrim .research-chart',
      '.camp-scrim .research-body',
      '.camp-scrim .map-areas',
      '.hud-debrief .hud-mode-select',
      '.menu-scrim .menu {',
      '.camp-scrim .craft-body',
      ".roster-button[aria-expanded='true']",
      '.camp-tab[hidden]',
    ])
      expect(outside.includes(s), s).toBe(false);
  });
});

describe('Roster and Weapons use the whole sheet on the phone (ID-277)', () => {
  const query = `@media ${SHORT_TOUCH} {`;
  const at = rules.indexOf(query);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** One rule's body inside the shell block (the exact selector text, comma lists included). */
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|\\n)  ${esc(selector)} \\{([^}]*)\\}`).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };
  /** The nested under-700 blocks of the shell, joined. */
  const swap = [
    ...shell.matchAll(/\n {2}@container \(max-width: 699px\) \{([\s\S]*?)\n {2}\}(?:\n|$)/g),
  ]
    .map((m) => m[1]!)
    .join('\n');

  it('every rule of it is in the one shell block: nothing outside names the panes', () => {
    const outside = rules.replace(shell, '');
    expect(outside).not.toMatch(/\.pane-x|data-details|\.inv-scroll|\.inv-squad-zone/);
    expect(swap).not.toBe('');
  });

  it('the close x is one 44 px box in both tabs, shown only while the attribute is off', () => {
    const x = rule('.pane-x:not([hidden])');
    expect(x).toMatch(/width: 44px;/);
    expect(x).toMatch(/height: 44px;/);
    expect(rule('.camp-scrim .rv-box-details > .pane-x:not([hidden])')).toMatch(
      /position: sticky;/,
    );
    expect(rule('.camp-scrim .inv-panel > .pane-x:not([hidden])')).toMatch(/grid-column: 3;/);
  });

  it('Roster: the cards are one row that never wraps, at most 124 px, the portrait capped', () => {
    const row = rule('.camp-scrim .roster-dialog .rv-tabs:not(.rv-bench)');
    expect(row).toMatch(/grid-auto-flow: column;/);
    expect(row).toMatch(/grid-template-columns: none;/);
    expect(row).toMatch(/grid-auto-columns: minmax\(0, 124px\);/);
    expect(rule('.camp-scrim .roster-dialog .rv-tab .roster-avatar-xs')).toMatch(
      /width: min\(100%, 40px\);/,
    );
    expect(rule('.camp-scrim .rv-btn,\n  .camp-scrim .rv-auto,\n  .camp-scrim .rv-fold')).toMatch(
      /min-height: 44px;/,
    );
  });

  it('Roster: the squad controls are in the sheet header beside Best gun, 44 px, one row, no wait line', () => {
    expect(rule('.camp-scrim .camp-tools')).toMatch(/flex-wrap: nowrap;/);
    expect(rule('.camp-scrim .camp-tools > .rv-squad-row')).toMatch(/display: contents;/);
    expect(rule('.camp-scrim .camp-tools .rv-tabs-label')).toMatch(/height: 44px;/);
    expect(rule('.camp-scrim .camp-tools .rv-squad-wait')).toMatch(/display: none;/);
  });

  it('a DPS line wraps by words, never cut, in the Roster gun row and the Weapons details', () => {
    const line = rule('.camp-scrim .rv-slot-line');
    expect(line).toMatch(/white-space: normal;/);
    expect(line).toMatch(/text-overflow: clip;/);
    expect(rule('.camp-scrim .inv-power-sep')).toMatch(/display: none;/);
    expect(rule('.camp-scrim .inv-power-part')).toMatch(/white-space: normal;/);
    expect(rule('.camp-scrim .inv-details-info .inv-power')).toMatch(/flex-direction: column;/);
  });

  it('Roster pane: the gun row follows the name, level and XP; the x shares the name row', () => {
    const top = rule('.camp-scrim .rv-box-details .rv-top');
    expect(top).toMatch(/'pic head'\s+'pic sub'\s+'pic xp'\s+'slot slot'\s+'act act'/);
    expect(rule('.camp-scrim .rv-box-details .rv-who-text')).toMatch(/display: contents;/);
    expect(rule('.camp-scrim .rv-box-details > .pane-x:not([hidden])')).toMatch(
      /margin-bottom: -44px;/,
    );
    expect(
      rule('.camp-scrim .rv-box-details .rv-who-head,\n  .camp-scrim .rv-box-details .rv-phead'),
    ).toMatch(/padding-right: 48px;/);
  });

  it('Roster: the pane is a 260 px column that sticks, scrolls on its own and is a container', () => {
    const grid = rule(".camp-scrim .roster-dialog[data-details='open']:not([hidden])");
    expect(grid).toMatch(/grid-template-columns: minmax\(0, 1fr\) 260px;/);
    // The pane's own row is the last, stretching: it never lengthens the boxes' rows.
    expect(grid).toMatch(/grid-template-rows: repeat\(3, auto\) 1fr;/);
    const pane = rule(".camp-scrim .roster-dialog[data-details='open'] > .rv-box-details");
    expect(pane).toMatch(/grid-row: 1 \/ -1;/);
    expect(pane).toMatch(/position: sticky;/);
    expect(pane).toMatch(/max-height: calc\(100dvh - 64px\);/);
    expect(pane).toMatch(/container-type: inline-size;/);
    expect(pane).toMatch(/overflow-y: auto;/);
    // Shut, the Details box is not there.
    expect(rules).toMatch(
      /\.camp-scrim \.roster-dialog:not\(\[data-details\]\) > \.rv-box-details/,
    );
  });

  it('Roster: with the pane open the cards are compact; under 700 the boxes go and the pane takes the width', () => {
    const tab = rule(".camp-scrim .roster-dialog[data-details='open'] .rv-tab");
    expect(tab).toMatch(/min-height: 44px;/);
    expect(swap).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
    expect(swap).toMatch(/\.rv-box:not\(\.rv-box-details\) \{\s*display: none;/);
    expect(swap).toMatch(/\.rv-box-details \{[^}]*position: static;[^}]*max-height: none;/);
  });

  it('Roster: the gun picker starts at the pane top (the survivor row steps aside)', () => {
    expect(rule('.camp-scrim .rv-box-details:has(.rv-phead) .rv-top')).toMatch(/display: none;/);
  });

  it('Weapons: the sheet is full height; the body steps aside so the squad and stash scroll apart', () => {
    expect(
      rule(
        ".camp-scrim .camp-dialog[data-tab='roster'],\n  .camp-scrim .camp-dialog[data-tab='weapons']",
      ),
    ).toMatch(/height: 100%;/);
    expect(rule('.camp-scrim .inv-body')).toMatch(/display: contents;/);
    const panel = rule('.camp-scrim .inv-panel');
    expect(panel).toMatch(/display: grid;/);
    expect(panel).toMatch(/grid-template-columns: 160px minmax\(0, 1fr\);/);
    expect(panel).toMatch(/grid-template-rows: auto minmax\(0, 1fr\);/);
    expect(rule('.camp-scrim .inv-body > .inv-scroll')).toMatch(/overflow-y: auto;/);
    expect(rule('.camp-scrim .inv-body > .inv-squad-zone')).toMatch(/grid-column: 1;/);
  });

  it('Weapons: details are the third column (240 px), the squad narrows first, the stash keeps three tiles', () => {
    expect(rule(".camp-scrim .inv-panel[data-details='open']")).toMatch(
      /grid-template-columns: 160px minmax\(0, 1fr\) 240px;/,
    );
    // 774 px sheet - 16 padding - 160 - 240 - 2 * 8 gaps: four 64 px tiles; 552 px: still four.
    expect(774 - 16 - 160 - 240 - 16).toBeGreaterThanOrEqual(4 * 64 + 3 * 8);
    expect(rule(".camp-scrim .inv-panel[data-details='open'] > .inv-details")).toMatch(
      /grid-column: 3;/,
    );
    expect(rule('.camp-scrim .inv-panel > .inv-details')).toMatch(/display: none;/);
  });

  it('Weapons: under 700 the left column is 240 px, the details in the squad list place, the stash fixed', () => {
    expect(swap).toMatch(/grid-template-columns: 240px minmax\(0, 1fr\);/);
    expect(swap).toMatch(/\.inv-details,[^}]*\.pane-x:not\(\[hidden\]\) \{\s*grid-column: 1;/);
    expect(swap).toMatch(/\.inv-squad-zone \{\s*display: none;/);
    // The stash and the strip have their column named, so the squad list going moves nothing.
    expect(rule('.camp-scrim .inv-body > .inv-tabs')).toMatch(/grid-column: 2;/);
    expect(rule('.camp-scrim .inv-body > .inv-stash-zone')).toMatch(
      /grid-column: 2;[^}]*grid-row: 1 \/ -1;/,
    );
    expect(rule('.camp-scrim .inv-body > .inv-bench-zone')).toMatch(/grid-column: 2;/);
    // 579 px sheet: 579 - 16 - 240 - 8 leaves four 64 px tiles; 552 px still holds three or more.
    expect(552 - 16 - 240 - 8).toBeGreaterThanOrEqual(3 * 64 + 2 * 8);
  });

  it('Weapons: one chrome row of tabs, count and slots to buy, one of tools; no help line', () => {
    expect(rule('.camp-scrim .inv-body > .inv-tabs')).toMatch(/grid-row: 1;/);
    expect(rule('.camp-scrim .inv-stash-tools')).toMatch(/flex-wrap: nowrap;/);
    expect(rule('.camp-scrim .inv-stash-tools .inv-pick')).toMatch(/min-height: 44px;/);
    expect(rule('.camp-scrim .inv-stash-tools .inv-select')).toMatch(
      /align-items: center;[^}]*justify-content: center;/,
    );
    expect(rule('.camp-scrim .inv-stash-head .inv-buy')).toMatch(/min-height: 44px;/);
    expect(rule('.camp-scrim .inv-stash-zone > .inv-note')).toMatch(/display: none;/);
    // Under the tabs the head gives the word to them, and starts after them.
    expect(rule('.camp-scrim .inv-panel:has(.inv-tabs) .inv-stash-word')).toMatch(
      /clip-path: inset\(50%\);/,
    );
    // 251 px body: two 44 px chrome rows and their gaps leave room for two stash rows.
    expect(251 - 2 * 44 - 2 * 4).toBeGreaterThanOrEqual(2 * 64 + 8);
  });

  it('Weapons: the squad power is small, up to two lines, its band inline; nothing there shrinks', () => {
    const line = rule('.camp-scrim .inv-squad-zone .inv-power-line');
    expect(line).toMatch(/display: block;/);
    expect(line).not.toMatch(/overflow|nowrap/);
    expect(rule('.camp-scrim .inv-squad-zone > *')).toMatch(/flex: none;/);
  });

  it('Weapons: under 560 the type and rarity menus are one Filter button, the slots button short', () => {
    const narrow = [
      ...shell.matchAll(/\n {2}@container \(max-width: 559px\) \{([\s\S]*?)\n {2}\}(?:\n|$)/g),
    ]
      .map((m) => m[1]!)
      .join('\n');
    expect(narrow).toMatch(/\.inv-filter-toggle \{\s*display: inline-flex;[^}]*min-height: 44px;/);
    expect(narrow).toMatch(/\[data-pick='type'\],[^}]*\[data-pick='rarity'\] \{\s*display: none;/);
    expect(narrow).toMatch(/\.camp-tools \.inv-buy-long \{\s*display: none;/);
    // The stash's own column decides its button: a container of its own, 359 px and under.
    expect(rule('.camp-scrim .inv-stash-zone')).toMatch(/container-type: inline-size;/);
    expect(shell).toMatch(
      /@container \(max-width: 359px\) \{\s*\.camp-scrim \.inv-stash-zone \.inv-buy-long \{\s*display: none;/,
    );
    expect(342).toBeLessThanOrEqual(359);
    expect(rule('.camp-scrim .camp-tools .rv-tabs-label')).toMatch(/gap: var\(--space-4\);/);
    // Wider, no button; and the popover rows sit under the row, half a row each.
    expect(rule('.camp-scrim .inv-stash-tools .inv-filter-toggle')).toMatch(/display: none;/);
    expect(narrow).toMatch(/width: calc\(50% - 2px\);/);
  });

  it('Weapons: a gun held says so once (the dock heading); the plain line goes', () => {
    expect(rule('.camp-scrim .inv-where[data-held]')).toMatch(/display: none;/);
  });

  it('Weapons: the DPS line leads the details, and the finger targets are 44 px', () => {
    expect(rule('.camp-scrim .inv-details-info .inv-name')).toMatch(/order: -2;/);
    expect(rule('.camp-scrim .inv-details-info .inv-power')).toMatch(/order: -1;/);
    expect(rule('.camp-scrim .inv-key-toggle')).toMatch(/width: 44px;[^}]*height: 44px;/);
    expect(rule('.camp-scrim .inv-tab')).toMatch(/min-height: 44px;/);
  });
});

describe('Title, How to play and Menu → Settings on the phone (ID-279)', () => {
  const at = rules.indexOf(`@media ${SHORT_TOUCH} {`);
  const shell = rules.slice(at, rules.indexOf('\n}\n', at));
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = (selector: string): string => {
    const m = new RegExp(`(?:^|\\n)  ${esc(selector)} \\{([^}]*)\\}`).exec(shell);
    if (!m) throw new Error(`no rule ${selector} in the phone shell`);
    return m[1]!;
  };

  it('the title Mute is a 44 px corner icon, 12 px or more from the top and right edge', () => {
    const mute = rule('.intro-scrim .intro-mute');
    expect(mute).toMatch(/position: absolute;/);
    expect(mute).toMatch(/top: max\(var\(--space-12\), env\(safe-area-inset-top, 0px\)\);/);
    expect(mute).toMatch(/right: max\(var\(--space-12\), env\(safe-area-inset-right, 0px\)\);/);
    expect(mute).toMatch(/width: 44px;\s*height: 44px;\s*min-height: 44px;/);
    // --space-12 is 12 px: at 320 px tall the box is 12 px from the top and 264 px from the foot.
    expect(tokens.get('--space-12')).toBe('12px');
    expect(12 + 44 + 12).toBeLessThanOrEqual(320);
    // The real checkbox covers the box (the whole icon is the target), its word is read out only.
    expect(rule('.intro-scrim .intro-mute .menu-check-box')).toMatch(/inset: 0;[^}]*opacity: 0;/);
    expect(rule('.intro-scrim .intro-mute-text')).toMatch(/clip-path: inset\(50%\);/);
    // Elsewhere the icon is off and the box and the word show.
    expect(css).toMatch(/\n\.intro-mute-icon \{\s*display: none;\s*\}/);
    expect(rule('.intro-scrim .intro-mute-icon')).toMatch(/display: block;/);
  });

  it('the icon says its state: a slash instead of the waves while the box is ticked', () => {
    expect(
      rule(
        '.intro-scrim .intro-mute-slash,\n  .intro-scrim .intro-mute:has(.menu-check-box:checked) .intro-mute-waves',
      ),
    ).toMatch(/display: none;/);
    expect(rule('.intro-scrim .intro-mute:has(.menu-check-box:checked) .intro-mute-slash')).toMatch(
      /display: inline;/,
    );
    expect(rule('.intro-scrim .intro-mute:has(.menu-check-box:focus-visible)')).toMatch(
      /outline: 2px/,
    );
  });

  it('the how-to-play card is one grid: Got it in the header row, two columns of parts', () => {
    const card = rule('.intro-scrim .intro-card');
    expect(card).toMatch(/display: grid;/);
    expect(card).toMatch(/grid-template-columns: minmax\(0, 1fr\) auto auto;/);
    expect(card).toMatch(/width: 100%;/);
    expect(rule('.intro-scrim .intro-card[hidden]')).toMatch(/display: none;/);
    expect(rule('.intro-scrim .intro-card-head')).toMatch(/display: contents;/);
    expect(rule('.intro-scrim .intro-card-title')).toMatch(/grid-column: 1;\s*grid-row: 1;/);
    expect(rule('.intro-scrim .intro-card .intro-skip')).toMatch(/grid-column: 2;\s*grid-row: 1;/);
    // Got it is last in the DOM and in the row, so Tab runs left to right.
    expect(rule('.intro-scrim .intro-card > .intro-action')).toMatch(
      /grid-column: 3;\s*grid-row: 1;/,
    );
    expect(rule('.intro-scrim .intro-card .intro-how')).toMatch(
      /grid-column: 1 \/ -1;\s*grid-row: 2;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
    );
    expect(rule('.intro-scrim .intro-card .intro-hint')).toMatch(/grid-row: 3;/);
    // The header's 44 px boxes: the skip x and "Got it" (.intro-action), 8 px apart.
    expect(css).toMatch(/\.intro-skip \{\s*width: 44px;\s*height: 44px;/);
    expect(css).toMatch(/\.intro-action \{\s*min-height: 44px;/);
    expect(card).toMatch(/gap: var\(--space-8\);/);
  });

  it('the card fits one view: its height budget at 862 x 303 and at 667 x 320', () => {
    // Header 44 + 8 + two rows of parts (a name line and up to three text lines of 14 px / 20)
    // + 8 + one hint line + 16 padding + 16 around: the worst (667 wide, 313 px columns).
    const part = 18 + 4 + 3 * 20;
    const card = 44 + 8 + (part * 2 + 8) + 8 + 18 + 16 + 16;
    expect(card).toBeLessThanOrEqual(303);
  });

  it('Settings: the repeated heading is hidden; the tab is a two-column grid', () => {
    expect(rule('.menu-scrim .menu-heading-tab')).toMatch(/display: none;/);
    const grid = rule('.menu-scrim #menu-panel-settings:not([hidden])');
    expect(grid).toMatch(/display: grid;/);
    expect(grid).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/);
    expect(rule('.menu-scrim #menu-panel-settings > .menu-sound')).toMatch(
      /grid-column: 2;\s*grid-row: 1 \/ span 2;/,
    );
    expect(rule('.menu-scrim #menu-panel-settings > .menu-settings-note')).toMatch(
      /grid-column: 1;\s*grid-row: 2;/,
    );
  });

  it('Settings: every control is a 44 px row, 8 px from the next, and notes are 11 px', () => {
    expect(rule('.menu-scrim #menu-panel-settings .menu-check')).toMatch(/min-height: 44px;/);
    expect(rule('.menu-scrim #menu-panel-settings .menu-select')).toMatch(/min-height: 44px;/);
    const range = rule('.menu-scrim #menu-panel-settings .menu-range');
    expect(range).toMatch(/min-height: 44px;/);
    expect(rule('.menu-scrim #menu-panel-settings .menu-range-input')).toMatch(/height: 44px;/);
    expect(rule('.menu-scrim #menu-panel-settings .menu-note')).toMatch(
      /font-size: 11px;\s*line-height: 14px;/,
    );
    // The rows' gaps are the section's own (8 px) and the sheet body's.
    expect(css).toMatch(
      /\.menu-section \{\s*display: flex;\s*flex-direction: column;\s*gap: var\(--space-8\);/,
    );
  });

  it('Settings: the height budget at 862 x 303 stays under the screen', () => {
    // Left: Reduce motion (18 + 3 note lines of 14), Chatter (44 + 6 + 2 lines), Full screen 44,
    // the closing note (14), three 8 px gaps. Right: heading 20 + four 44 px rows, four gaps.
    const left = 18 + 3 * 14 + (44 + 6 + 2 * 14) + 44 + 14 + 3 * 8;
    const right = 20 + 4 * 44 + 4 * 8;
    // 52 px header and band, the rows, 8 px under them.
    expect(52 + Math.max(left, right) + 8).toBeLessThanOrEqual(303);
  });
});

describe('the Full screen switch is drawn only in the phone shell (ID-279)', () => {
  it('a base rule hides it; the shell block shows it', () => {
    const at = rules.indexOf('@media (pointer: coarse) and (max-height: 540px) {');
    expect(rules.slice(0, at)).toMatch(/\.menu-check\.menu-fullscreen \{\s*display: none;/);
    expect(rules.slice(at)).toMatch(/\.menu-check\.menu-fullscreen \{\s*display: flex;/);
  });
});

describe('Research node art (ID-298)', () => {
  const block = (from: string, sel: string): string => {
    const at = from.indexOf(sel + ' {');
    expect(at, sel).toBeGreaterThanOrEqual(0);
    return from.slice(at, from.indexOf('}', at));
  };
  const rule = (sel: string): string => block(rules, sel);

  it('dims on the wrapper by state: short a little, locked grey and lifted, done and open not at all', () => {
    expect(rule(".research-art[data-state='short']")).toMatch(/opacity: 0\.75;/);
    const locked = rule(".research-art[data-state='locked']");
    expect(locked).toMatch(/opacity: 0\.6;/);
    expect(locked).toMatch(/filter: grayscale\(1\) brightness\(1\.25\);/);
    expect(rules).not.toMatch(/\.research-art\[data-state='(done|open)'\]/);
  });

  it('dark and thin art has its own rim or lift on the sprite, under the wrapper state filter', () => {
    const rim = rule(
      ".research-art[data-art='card-oil-bomb'] .research-art-img,\n.research-art[data-art='wall-gun'] .research-art-img",
    );
    expect(rim).toMatch(/drop-shadow\(0 0 1px var\(--color-art-rim\)\)/);
    const net = rule(".research-art[data-art='shock-net'] .research-art-img");
    expect(net).toMatch(/object-fit: cover;/);
    expect(net).toMatch(
      /filter: contrast\(1\.4\) brightness\(1\.3\) drop-shadow\(0 0 1px var\(--color-net-rim\)\);/,
    );
    // The tar sprites share the moat card's look: in its selector list, not a copy.
    expect(rules).toMatch(
      /\.research-art\[data-art='tar-moat'\] \.research-art-img,\s*\.research-art\[data-art='tar-slick'\] \.research-art-img \{\s*object-fit: cover;/,
    );
  });

  it('the Research button fills the panel and wraps, so it never spills out of it', () => {
    const go = rule('.research-go');
    expect(go).toMatch(/align-self: stretch;/);
    expect(go).toMatch(/max-width: 100%;/);
    expect(go).toMatch(/white-space: normal;/);
  });

  it('the phone shell: 18 px art beside the name, 20 px on the kit tab, 40 px in the panel', () => {
    const shell = rules.slice(rules.indexOf('@media (pointer: coarse) and (max-height: 540px) {'));
    const px = (sel: string): string => block(shell, sel);
    expect(px('.camp-scrim .research-art')).toMatch(/width: 18px;\s*height: 18px;/);
    expect(px(".camp-scrim .research-chart[data-tab='kit'] .research-art")).toMatch(
      /width: 20px;\s*height: 20px;/,
    );
    expect(px('.camp-scrim .research-detail .research-art')).toMatch(
      /width: 40px;\s*height: 40px;/,
    );
  });
});

describe('the CSS files (ID-380)', () => {
  const styles = resolve(dirname(ENTRY_CSS), 'styles');
  const files = readdirSync(styles, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.css'))
    .map((name) => resolve(styles, name));
  /** Lines holding something other than blanks and comments, as ESLint's `max-lines` counts. */
  const codeLines = (file: string): string[] =>
    readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
      .split('\n')
      .filter((line) => line.trim() !== '');

  it('each file is at most 2,500 lines, blank lines and comments not counted', () => {
    const long = [ENTRY_CSS, ...files].filter((file) => codeLines(file).length > 2500);
    expect(long).toEqual([]);
  });

  it('each file in src/styles is imported exactly once', () => {
    expect(importedCss().sort()).toEqual(files.sort());
  });

  it('page.css holds only imports, no rule of its own', () => {
    const own = codeLines(ENTRY_CSS).filter(
      (line) => !/^@import '\.\/styles\/[\w-]+\.css';$/.test(line),
    );
    expect(own).toEqual([]);
  });
});
