// The crowd benchmark (ID-328): builds bench/crowd.html with the game's own Vite config, serves
// the build, and times the fight view in Chromium with a full squad, its effects and N enemies.
//
//   npm run bench:crowd                      100/200/400/800 enemies at 1x and 5x
//   npm run bench:crowd -- --enemies 400 --speed 5 --size 1920x1080@1 --cpu 2 --headed
//
// --size WxH@scale  the window (default 1440x900@2, a 2x laptop screen)
// --cpu N           Chrome's CPU slowdown (CDP), e.g. 2 for a slower desktop CPU; default 1
// --chrome          the installed Google Chrome instead of Playwright's Chromium
// --headed          a real window (default: headless)
// --secs N / --warm N  measured and warm-up seconds per run (default 5 / 2)
// --squad N         survivors on the line (default: the most a squad can have)
// --no-cards        leave out the squad's cards (throwables, piercing, ricochet)
// --looks L,L|none  the enemy looks to bench: burn, toxin, bleed (default all three)
// --knock K,K      bench only: skip one kind of draw call to bound its cost (gradient, pattern,
//                   curves, lighter, canvas, ellipse, rect)
// --json FILE       also write the results as JSON
// The frame rate is uncapped (no vsync), so fps above the screen's rate still compare.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from '@playwright/test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = '.cache/crowd-bench';
const PORT = 4398;

function args(argv) {
  const o = {
    enemies: [100, 200, 400, 800],
    speed: [1, 5],
    size: '1440x900@2',
    cpu: 1,
    secs: 5,
    warm: 2,
    bench: {},
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`crowd-bench: ${a} needs a value`);
      return next;
    };
    const list = () => v().split(',').map(Number);
    if (a === '--enemies') o.enemies = list();
    else if (a === '--speed') o.speed = list();
    else if (a === '--size') o.size = v();
    else if (a === '--cpu') o.cpu = Number(v());
    else if (a === '--secs') o.secs = Number(v());
    else if (a === '--warm') o.warm = Number(v());
    else if (a === '--json') o.json = v();
    else if (a === '--chrome') o.chrome = true;
    else if (a === '--squad') o.bench.squad = Number(v());
    else if (a === '--no-cards') o.bench.cards = false;
    else if (a === '--knock') o.bench.knock = v().split(',');
    else if (a === '--looks') {
      const l = v();
      o.bench.looks = l === 'none' ? [] : l.split(',');
    } else if (a === '--headed') o.headed = true;
    else throw new Error(`crowd-bench: unknown option ${a}`);
  }
  const m = /^(\d+)x(\d+)@([\d.]+)$/.exec(o.size);
  if (!m) throw new Error(`crowd-bench: --size is WxH@scale, not ${o.size}`);
  o.view = { width: Number(m[1]), height: Number(m[2]), scale: Number(m[3]) };
  for (const n of [...o.enemies, ...o.speed, o.cpu, o.secs, o.warm]) {
    if (!Number.isFinite(n) || n <= 0) throw new Error('crowd-bench: numbers must be above 0');
  }
  return o;
}

const o = args(process.argv.slice(2));
await build({
  root: ROOT,
  logLevel: 'warn',
  build: { outDir: OUT, emptyOutDir: true, rollupOptions: { input: 'bench/crowd.html' } },
});
const server = await preview({
  root: ROOT,
  logLevel: 'warn',
  build: { outDir: OUT },
  preview: { port: PORT, strictPort: true },
});
const browser = await chromium.launch({
  headless: !o.headed,
  ...(o.chrome ? { channel: 'chrome' } : {}),
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
const results = [];
try {
  for (const speed of o.speed) {
    for (const n of o.enemies) {
      const page = await browser.newPage({
        viewport: { width: o.view.width, height: o.view.height },
        deviceScaleFactor: o.view.scale,
      });
      if (o.cpu !== 1) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.cpu });
      }
      await page.goto(`http://localhost:${PORT}/bench/crowd.html`);
      await page.waitForFunction(() => document.body.dataset.ready === '1', null, {
        timeout: 60_000,
      });
      const r = await page.evaluate(
        ([n, speed, warm, secs, bench]) => window.crowdBench.run(n, speed, warm, secs, bench),
        [n, speed, o.warm, o.secs, o.bench],
      );
      results.push(r);
      console.log(
        `${String(n).padStart(4)} enemies ${speed}x: ${String(r.fps).padStart(6)} fps, frame ${r.frameMean} ms (p95 ${r.frameP95}), JS ${r.jsMean} ms (tick ${r.tickMean}, draw ${r.drawMean}; p95 ${r.jsP95}), crowd ${r.crowd}`,
      );
      await page.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
const setup = `${results[0]?.renderer ?? '?'}, ${o.size}, cpu x${o.cpu}, ${o.chrome ? 'Chrome' : 'Chromium'}${o.headed ? ' headed' : ' headless'}`;
console.log(`\n| Enemies | Speed | fps | Frame ms (p95) | JS ms (p95) |  — ${setup}`);
console.log('|---:|---:|---:|---:|---:|');
for (const r of results) {
  console.log(
    `| ${r.enemies} | ${r.speed}x | ${r.fps} | ${r.frameMean} (${r.frameP95}) | ${r.jsMean} (${r.jsP95}) |`,
  );
}
if (o.json) writeFileSync(o.json, JSON.stringify({ setup, results }, null, 2));
