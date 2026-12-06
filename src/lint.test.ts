import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// The ESLint config is the guard that keeps markup out of the page; push each
// way of writing an HTML or code sink through it and expect a refusal.
const eslint = new ESLint();

async function errors(code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: 'src/ui/sink-probe.ts' });
  return (result?.messages ?? []).filter(
    (m) =>
      m.ruleId === 'no-restricted-syntax' ||
      m.ruleId === 'no-implied-eval' ||
      m.ruleId === 'no-new-func',
  ).length;
}

describe('HTML and code sinks', () => {
  it.each([
    "document.body.innerHTML = '<img src=x onerror=alert(1)>';",
    "document.body.outerHTML = '<b>x</b>';",
    "document.body['innerHTML'] = '<b>x</b>';",
    "document.body.insertAdjacentHTML('beforeend', '<b>x</b>');",
    "document.write('<b>x</b>');",
    "document.body.setHTMLUnsafe('<b>x</b>');",
    "new DOMParser().parseFromString('<b>x</b>', 'text/html');",
    "document.createRange().createContextualFragment('<b>x</b>');",
    "eval('alert(1)');",
    "window.eval('alert(1)');",
    "setTimeout('alert(1)', 0);",
    "new Function('alert(1)')();",
  ])('refuses %s', async (code) => {
    expect(await errors(code)).toBeGreaterThan(0);
  });

  it('allows text through textContent', async () => {
    expect(await errors("document.body.textContent = '<b>x</b>';")).toBe(0);
  });
});

// The code map is read before every ticket, so its size costs every ticket time and context.
// A module row names its owner file, its job and its key exports; history goes in git or the issue.
const MAP_LINE_MAX = 800;
// About 12% over the size when it was trimmed back to module level (ID-369).
const MAP_SIZE_MAX = 60_000;

describe('the code map stays at module level', () => {
  const map = readFileSync(new URL('../docs/architecture.md', import.meta.url), 'utf8');

  it(`has no line over ${MAP_LINE_MAX} characters`, () => {
    const long = map
      .split('\n')
      .map((line, i) => ({ line: i + 1, length: line.length }))
      .filter((l) => l.length > MAP_LINE_MAX);
    expect(
      long,
      `docs/architecture.md lines over ${MAP_LINE_MAX} characters: ${long.map((l) => `${l.line} (${l.length})`).join(', ')}; history goes in git or the issue, not the code map`,
    ).toEqual([]);
  });

  it(`is under ${MAP_SIZE_MAX} characters`, () => {
    expect(
      map.length,
      `docs/architecture.md is ${map.length} characters, over ${MAP_SIZE_MAX}; history goes in git or the issue, not the code map`,
    ).toBeLessThanOrEqual(MAP_SIZE_MAX);
  });
});
