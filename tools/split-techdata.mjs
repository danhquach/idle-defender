// Moves the Research Center tables out of src/core/data.ts into src/core/techdata.ts (ID-368),
// word for word, and points every importer of the moved names at the new module.
//   node tools/split-techdata.mjs   then: npx prettier --write src e2e bench
// Uses the TypeScript compiler API (already a dev dependency) for the import rewrite.
// Re-runnable on a checkout from before the move: the split step is skipped once done.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = resolve(ROOT, 'src/core/data.ts');
const TECH = resolve(ROOT, 'src/core/techdata.ts');
const BANNER = '// --- Research Center (ID-263). Design §11 "Research Center". ---';
const HEADER = "import type { HigherMode } from './data.ts';\n\n";
const MOVED = new Set([
  'TECH_IDS',
  'TechId',
  'TechBranch',
  'TECH_BRANCHES',
  'TECH_TABS',
  'TechTab',
  'TechGroup',
  'TECH_GROUPS',
  'TechNode',
  'TECH',
  'CARD_BLOCK',
  'TECH_CARD',
  'TECH_FX',
]);

// 1. The split: the banner to the end of data.ts becomes techdata.ts below its import header.
const data = readFileSync(DATA, 'utf8');
const at = data.indexOf(BANNER);
if (at >= 0) {
  if (existsSync(TECH)) throw new Error('techdata.ts exists and data.ts still has the banner');
  writeFileSync(TECH, HEADER + data.slice(at));
  writeFileSync(DATA, data.slice(0, at).replace(/\n+$/, '\n'));
}

// 2. The importers: each import of a moved name from data.ts is split into its own import of techdata.ts.
const files = execFileSync('git', ['ls-files', '*.ts', '*.mts', '*.mjs', '*.js'], { cwd: ROOT })
  .toString()
  .split('\n')
  .filter(Boolean)
  .map((f) => resolve(ROOT, f));
const changed = [];
const review = [];
for (const path of files) {
  if (path === TECH) continue;
  const text = readFileSync(path, 'utf8');
  if (!text.includes('data')) continue;
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const edits = [];
  const toData = (spec) =>
    resolve(dirname(path), spec).replace(/\.ts$/, '') === DATA.replace(/\.ts$/, '');
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      if (toData(spec)) {
        const clause = node.importClause;
        const named = clause?.namedBindings;
        if (named && ts.isNamespaceImport(named))
          review.push(`${relative(ROOT, path)}: namespace import`);
        if (named && ts.isNamedImports(named)) {
          const name = (e) => (e.propertyName ?? e.name).text;
          const moved = named.elements.filter((e) => MOVED.has(name(e)));
          if (moved.length) {
            const kept = named.elements.filter((e) => !MOVED.has(name(e)));
            const type = clause.isTypeOnly ? 'type ' : '';
            let techSpec = relative(dirname(path), TECH).split('\\').join('/');
            if (!techSpec.startsWith('.')) techSpec = './' + techSpec;
            if (!spec.endsWith('.ts'))
              techSpec = techSpec.replace(/\.ts$/, spec.endsWith('.js') ? '.js' : '');
            const list = (els) => els.map((e) => e.getText(sf)).join(', ');
            const out = [];
            const def = clause.name ? clause.name.getText(sf) : '';
            if (kept.length || def) {
              const parts = [def, kept.length ? `{ ${list(kept)} }` : '']
                .filter(Boolean)
                .join(', ');
              out.push(`import ${type}${parts} from '${spec}';`);
            }
            out.push(`import ${type}{ ${list(moved)} } from '${techSpec}';`);
            edits.push([node.getStart(sf), node.getEnd(), out.join('\n')]);
          }
        }
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (toData(node.moduleSpecifier.text))
        review.push(`${relative(ROOT, path)}: re-export from data`);
    } else if (ts.isCallExpression(node) || ts.isImportTypeNode(node)) {
      const arg = ts.isCallExpression(node) ? node.arguments[0] : node.argument?.literal;
      if (arg && ts.isStringLiteral(arg) && toData(arg.text))
        review.push(
          `${relative(ROOT, path)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}: ${node.getText(sf).slice(0, 60)}`,
        );
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  let next = text;
  for (const [s, e, t] of edits.sort((a, b) => b[0] - a[0]))
    next = next.slice(0, s) + t + next.slice(e);
  writeFileSync(path, next);
  changed.push(relative(ROOT, path));
}
console.log(`changed ${changed.length} files\n${changed.join('\n')}`);
if (review.length) console.log(`\ncheck by hand:\n${review.join('\n')}`);
