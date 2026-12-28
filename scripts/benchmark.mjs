/**
 * Performance benchmark (docs/BRIEF.md, milestone 4). Serves the production
 * build, opens it in Chrome at 1920×1080 with the GPU enabled, and measures 60
 * seconds after a 10-second warm-up for: the village at 1×, at 4×, the
 * side-by-side experiment, and crowds of 100, 200 and 400 at 1×. Also times the
 * engine alone, for how long skipping ahead takes. Writes
 * docs/reports/performance.md.
 *
 *   npm run bench               # builds first, headless Chrome with the GPU
 *   npm run bench -- --headed   # a visible window instead
 *   npm run bench -- --quick    # 3 s warm-up, 10 s windows: checks the script, not the numbers
 *
 * Frame times come from requestAnimationFrame in the page. Simulation speed is
 * the change in the world's tick over the measured wall-clock time. The app lets
 * a village have 55 people at most, so a crowd is built with the engine
 * (scripts/crowds.ts) and put in the browser as a saved village.
 */
/* global requestAnimationFrame, document, indexedDB -- used inside page.evaluate, which runs in the browser */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const quick = args.includes('--quick');
const WARMUP_S = quick ? 3 : 10;
const MEASURE_S = quick ? 10 : 60;
const PORT = 4175;
const URL = `http://localhost:${PORT}/?seed=riverbend`;
const VIEWPORT = { width: 1920, height: 1080 };
const TICKS_PER_SECOND = 10;
const CROWDS = [100, 200, 400];
const TICKS_PER_YEAR = 7200;
/** The engine alone: how many days it runs with each number of people, and how often. The middle result counts. */
const ENGINE_RUNS = [
  { people: 50, days: 120 },
  { people: 100, days: 40 },
  { people: 200, days: 20 },
  { people: 400, days: 8 },
];
const ENGINE_ROUNDS = quick ? 1 : 5;
/** Other programs using more of the GPU than this (percent) make the numbers too low. */
const BUSY_GPU = 10;
const OUT = resolve('docs/reports/performance.md');

/** Whether the computer runs on battery, where it is often held to half its speed. Null where that can't be told. */
function onBattery() {
  try {
    const supplies = '/sys/class/power_supply';
    const mains = readdirSync(supplies).filter((d) => readFileSync(`${supplies}/${d}/type`, 'utf8').trim() === 'Mains');
    if (mains.length === 0) return null;
    return mains.every((d) => readFileSync(`${supplies}/${d}/online`, 'utf8').trim() === '0');
  } catch {
    return null;
  }
}

function cpuModel() {
  try {
    const line = readFileSync('/proc/cpuinfo', 'utf8')
      .split('\n')
      .find((l) => l.startsWith('model name'));
    if (line) return line.split(':')[1].trim();
  } catch {
    // Not Linux: fall through.
  }
  return os.cpus()[0]?.model ?? 'unknown';
}

/** GPU render time used so far by each program, in ns, from the Linux kernel's per-client counters. */
function gpuTimes() {
  const times = new Map();
  const read = (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return ''; // Gone, or another user's.
    }
  };
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    let files;
    try {
      files = readdirSync(`/proc/${pid}/fdinfo`);
    } catch {
      continue;
    }
    for (const file of files) {
      const info = read(`/proc/${pid}/fdinfo/${file}`);
      const client = info.match(/drm-client-id:\s*(\d+)/)?.[1];
      const ns = info.match(/drm-engine-render:\s*(\d+)/)?.[1];
      if (client && ns) times.set(client, Number(ns));
    }
  }
  return times;
}

/** Share of the GPU other programs use, in percent, measured while the benchmark's browser is closed. Null where unknown. */
async function gpuUsedByOthers() {
  if (os.platform() !== 'linux') return null;
  const seconds = 5;
  const before = gpuTimes();
  await new Promise((done) => setTimeout(done, seconds * 1000));
  const after = gpuTimes();
  if (after.size === 0) return null;
  let ns = 0;
  for (const [client, t] of after) ns += Math.max(0, t - (before.get(client) ?? t));
  return ns / 1e7 / seconds;
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(URL)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not start on port ${PORT}`);
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/** Warms up, then records every frame time for MEASURE_S seconds and the ticks run meanwhile. */
async function measure(page, readTicks) {
  await page.waitForTimeout(WARMUP_S * 1000);
  const tick0 = await readTicks();
  const t0 = Date.now();
  const deltas = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        const out = [];
        let last = performance.now();
        const start = last;
        const frame = (now) => {
          out.push(now - last);
          last = now;
          if (now - start < ms) requestAnimationFrame(frame);
          else done(out);
        };
        requestAnimationFrame(frame);
      }),
    MEASURE_S * 1000,
  );
  const tick1 = await readTicks();
  const seconds = (Date.now() - t0) / 1000;
  const sorted = [...deltas].sort((a, b) => a - b);
  const total = deltas.reduce((s, d) => s + d, 0);
  return {
    frames: deltas.length,
    medianFps: 1000 / quantile(sorted, 0.5),
    meanFps: (deltas.length * 1000) / total,
    p95Ms: quantile(sorted, 0.95),
    worstMs: sorted[sorted.length - 1],
    ticksPerSecond: (tick1 - tick0) / seconds,
  };
}

/** The engine as the app ships it: bundled and minified. Run unbundled it is slower. */
async function bundledEngine() {
  const outDir = resolve('node_modules/.cache/bench');
  await build({
    configFile: false,
    logLevel: 'error',
    build: {
      ssr: resolve('scripts/crowds.ts'),
      outDir,
      emptyOutDir: true,
      minify: true,
      rollupOptions: { output: { entryFileNames: 'crowds.mjs' } },
    },
  });
  return import(pathToFileURL(resolve(outDir, 'crowds.mjs')).href);
}

/** Opens a page whose saved village is this world. */
async function openSaved(browser, world, engineVersion) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await context.newPage();
  // A file of the same site, so that the save is in place before the app starts.
  await page.goto(new globalThis.URL('/favicon.svg', URL).href);
  const json = JSON.stringify(world, (_, value) => (value instanceof Uint8Array ? { bytes: [...value] } : value));
  await page.evaluate(
    ({ json, engineVersion }) =>
      new Promise((done, failed) => {
        const world = JSON.parse(json, (_, value) => (value?.bytes ? Uint8Array.from(value.bytes) : value));
        const request = indexedDB.open('eonescence', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('saves');
        request.onerror = () => failed(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction('saves', 'readwrite');
          tx.objectStore('saves').put({ engineVersion, savedAt: 0, world }, 'autosave');
          tx.onerror = () => failed(tx.error);
          tx.oncomplete = () => {
            request.result.close();
            done();
          };
        };
      }),
    { json, engineVersion },
  );
  await page.goto(URL);
  await page.getByTestId('population').waitFor();
  const people = Number(await alive(page));
  if (people !== world.villagers.length)
    throw new Error(`The crowd of ${world.villagers.length} didn't load: ${people} people are there.`);
  return page;
}

async function openVillage(browser, speed) {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  await page.goto(URL);
  await page.getByTestId('population').waitFor();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption(String(speed));
  return page;
}

const mainTicks = (page) => async () => Number(await page.getByTestId('day').getAttribute('data-tick'));
const alive = async (page) => (await page.getByTestId('population').textContent())?.match(/\d+/)?.[0] ?? '?';

// Vite itself, not through npx: killing npx would leave the server running.
const server = spawn(
  process.execPath,
  [resolve('node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'],
  {
    stdio: 'ignore',
  },
);
const results = [];
const engine = [];
let gpu = 'unknown';
let browserVersion;
let othersGpu;
let battery = onBattery() === true;
if (battery) console.warn('On battery: these numbers will be too low.');
try {
  const crowds = await bundledEngine();
  crowds.engineSpeed('riverbend', 50, 60); // Warms the engine up.
  const speeds = new Map(ENGINE_RUNS.map(({ people }) => [people, []]));
  for (let round = 0; round < ENGINE_ROUNDS; round++)
    for (const { people, days } of ENGINE_RUNS) speeds.get(people).push(crowds.engineSpeed('riverbend', people, days));
  for (const [people, all] of speeds) {
    const ticksPerSecond = all.sort((a, b) => a - b)[Math.floor(all.length / 2)];
    engine.push({ people, ticksPerSecond });
    console.log(`Engine alone, ${people} people: ${all.map((x) => x.toFixed(0)).join(', ')} ticks/s`);
  }

  await waitForServer();
  othersGpu = await gpuUsedByOthers();
  if (othersGpu > BUSY_GPU)
    console.warn(`Other programs are using ${othersGpu.toFixed(0)}% of the GPU: these numbers will be too low.`);
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    headless: !headed,
    args: ['--enable-gpu', '--ignore-gpu-blocklist'],
  });
  browserVersion = browser.version();

  for (const speed of [1, 4]) {
    const page = await openVillage(browser, speed);
    if (gpu === 'unknown') {
      gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
      });
    }
    console.log(`Village at ${speed}×…`);
    const r = await measure(page, mainTicks(page));
    results.push({
      scenario: `Village, 50 villagers, ${speed}×`,
      target: TICKS_PER_SECOND * speed,
      ...r,
      note: `${await alive(page)} alive at the end`,
    });
    await page.close();
  }

  {
    const page = await openVillage(browser, 1);
    await page.getByRole('button', { name: 'Compare worlds' }).click();
    const progress = page.getByRole('progressbar', { name: 'Days run' });
    await progress.waitFor();
    console.log('Side-by-side experiment at 1×…');
    const r = await measure(page, async () => Number(await progress.getAttribute('data-ticks')));
    const fellBack = await page.getByText('Showing one world at a time').isVisible();
    results.push({
      scenario: 'Experiment, two worlds side by side, 1×',
      target: TICKS_PER_SECOND * 2,
      ...r,
      // Both branches step each tick, so simulation work is twice the ticks shown.
      ticksPerSecond: r.ticksPerSecond * 2,
      note: `${fellBack ? 'fell back to one view (below 30 FPS)' : 'stayed side by side'}; ticks counted for both worlds`,
    });
    await page.close();
  }

  for (const people of CROWDS) {
    const page = await openSaved(browser, crowds.crowd('riverbend', people), crowds.ENGINE_VERSION);
    console.log(`Crowd of ${people} at 1×…`);
    const r = await measure(page, mainTicks(page));
    results.push({
      scenario: `Crowd of ${people}, 1×`,
      target: TICKS_PER_SECOND,
      ...r,
      note: `${await alive(page)} alive at the end`,
    });
    await page.context().close();
  }
  await browser.close();
  // Again: a hidden tab costs nothing until someone brings it back.
  if (othersGpu !== null) othersGpu = Math.max(othersGpu, (await gpuUsedByOthers()) ?? 0);
  battery ||= onBattery() === true;
} finally {
  server.kill();
}

const fmt = (x, d = 1) => x.toFixed(d);
const verdict = (r) =>
  r.medianFps >= 59 && r.p95Ms <= 1000 / 50
    ? '60 FPS (stretch goal)'
    : r.medianFps >= 30 && r.p95Ms <= 1000 / 30
      ? 'stable 30 FPS'
      : 'below the 30 FPS target';

const lines = [
  '# Performance',
  '',
  `Generated by \`npm run bench\`${quick ? ' **in quick mode (short windows): not a valid measurement**' : ''} on ${new Date().toISOString().slice(0, 10)}. Numbers vary between runs and machines; rerun rather than edit.`,
  '',
  '## Setup',
  '',
  `- CPU: ${cpuModel()}, ${os.cpus().length} threads, ${Math.round(os.totalmem() / 2 ** 30)} GB RAM`,
  `- GPU (WebGL renderer): ${gpu}`,
  ...(battery ? ['- Power: battery — **the numbers below are too low; plug the computer in and rerun**'] : []),
  `- GPU used by other programs just before or after the run, whichever is more: ${
    othersGpu === null
      ? 'unknown'
      : `${othersGpu.toFixed(0)}%${othersGpu > BUSY_GPU ? ' — **the numbers below are too low; close the other programs and rerun**' : ''}`
  }`,
  `- OS: ${os.type()} ${os.release()}`,
  `- Browser: Chrome ${browserVersion}, ${headed ? 'visible window' : 'headless'} with GPU acceleration`,
  `- Resolution: ${VIEWPORT.width}×${VIEWPORT.height}, device pixel ratio 1`,
  `- Method: production build, seed \`riverbend\`, ${WARMUP_S} s warm-up then ${MEASURE_S} s of frames timed with requestAnimationFrame. Simulation speed is ticks run per wall-clock second (target: 10 per second at 1×).`,
  '',
  '## Results',
  '',
  '| Scenario | Median FPS | Mean FPS | 95th-percentile frame time | Worst frame | Simulation ticks/s (target) | Result | Notes |',
  '|---|---|---|---|---|---|---|---|',
  ...results.map(
    (r) =>
      `| ${r.scenario} | ${fmt(r.medianFps)} | ${fmt(r.meanFps)} | ${fmt(r.p95Ms)} ms | ${fmt(r.worstMs)} ms | ${fmt(r.ticksPerSecond)} (${r.target}) | ${verdict(r)} | ${r.note}; ${r.frames} frames |`,
  ),
  '',
  '"Stable 30 FPS" means a median of at least 30 FPS with 95% of frames within 33.3 ms. The display refresh rate caps the frame rate (60 Hz here).',
  '',
  '## The engine alone',
  '',
  `How fast the simulation runs without a browser, bundled as in the app. This is what sets how long skipping ahead would take. The crowds never run out of berries, so nobody starves while they are measured. The middle of ${ENGINE_ROUNDS} runs.`,
  '',
  '| People | Ticks/s | One year | 100 years |',
  '|---|---|---|---|',
  ...engine.map(
    ({ people, ticksPerSecond }) =>
      `| ${people} | ${Math.round(ticksPerSecond).toLocaleString('en')} | ${fmt(TICKS_PER_YEAR / ticksPerSecond)} s | ${fmt((TICKS_PER_YEAR * 100) / ticksPerSecond / 60, 0)} min |`,
  ),
  '',
  '## Untested',
  '',
  '- Phones and tablets (no device available)',
  '- Other GPUs, including discrete graphics and older integrated chips',
  '- Firefox and Safari',
  '- Resolutions above 1080p and device pixel ratios above 1 (the renderer caps pixel ratio at 1.75)',
  '',
];
writeFileSync(OUT, lines.join('\n'));
console.log(lines.join('\n'));
console.log(`Wrote ${OUT}`);
