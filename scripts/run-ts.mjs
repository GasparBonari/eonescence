// Runs a TypeScript script through Vite's module runner, e.g.
// `node scripts/run-ts.mjs scripts/compare-learning.ts`. No extra dependencies.
import { resolve } from 'node:path';
import { runnerImport } from 'vite';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/run-ts.mjs <script.ts> [args]');
  process.exit(1);
}
await runnerImport(resolve(file), { configFile: false });
