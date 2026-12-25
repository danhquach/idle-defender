import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Test helper: the page's CSS as one text. `src/page.css`'s @import lines are the one list. */
const src = resolve(process.cwd(), 'src');

export const ENTRY_CSS = resolve(src, 'page.css');

/** The files `page.css` imports, as full paths, in order. */
export function importedCss(): string[] {
  // An import inside a comment is not one: the build drops it too.
  const entry = readFileSync(ENTRY_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...entry.matchAll(/^@import '(.+)';$/gm)].map((match) => resolve(src, match[1]!));
}

/**
 * The files joined in import order, without their one-line header comments. A `@media` block cut
 * across neighbouring files is joined back into one, as the minifier does in the build.
 */
export function readPageCss(): string {
  let css = '';
  for (const file of importedCss()) {
    const body = readFileSync(file, 'utf8').replace(/^\/\*.*\*\/\n\n/, '');
    const opener = body.slice(0, body.indexOf('\n'));
    const open = css.match(/^\S.*\{$/gm)?.at(-1);
    if (opener.startsWith('@media') && opener === open && css.endsWith('\n}\n')) {
      css = css.slice(0, -2) + '\n' + body.slice(opener.length + 1);
    } else {
      css += (css ? '\n' : '') + body;
    }
  }
  return css;
}
