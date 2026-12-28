// Bundles a TypeScript script with Vite, as the app is, and runs it, e.g.
// `node scripts/run-ts.mjs scripts/compare-learning.ts`. No extra dependencies.
// Bundled, the engine runs about twice as fast as module by module.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const [node, , file, ...args] = process.argv;
if (!file) {
  console.error('Usage: node scripts/run-ts.mjs <script.ts> [args]');
  process.exit(1);
}
const outDir = mkdtempSync(join(tmpdir(), 'run-ts-'));
process.on('exit', () => rmSync(outDir, { recursive: true, force: true }));
await build({
  configFile: false,
  logLevel: 'error',
  build: {
    ssr: resolve(file),
    outDir,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'script.mjs' } },
  },
});
const script = join(outDir, 'script.mjs');
// As if it had been started itself: per-seed.ts starts the same script again for each seed.
process.argv = [node, script, ...args];
await import(pathToFileURL(script).href);
