/**
 * Runs a comparison's seeds in several processes at once. The script starts
 * itself again for one seed at a time and collects what `runSeed` returned
 * (plain data). Each run depends only on its seed, so the numbers are the same
 * as one after another.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';

/** Leaves some of the computer free for whoever is using it. */
const PROCESSES = Math.max(1, Math.min(8, availableParallelism() - 4));

export async function perSeed<T>(seeds: readonly string[], runSeed: (seed: string) => T): Promise<T[]> {
  const { ONE_SEED: seed, ONE_SEED_OUT: file } = process.env;
  if (seed && file) {
    writeFileSync(file, serialize(runSeed(seed)));
    process.exit(0);
  }
  const dir = mkdtempSync(join(tmpdir(), 'per-seed-'));
  const results = new Array<T>(seeds.length);
  let next = 0;
  const worker = async () => {
    while (next < seeds.length) {
      const i = next++;
      const out = join(dir, `${i}`);
      const env = { ...process.env, ONE_SEED: seeds[i], ONE_SEED_OUT: out };
      await new Promise<void>((done, fail) => {
        const child = spawn(process.execPath, process.argv.slice(1), { env, stdio: ['ignore', 'ignore', 'inherit'] });
        child.on('error', fail);
        child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`${seeds[i]} failed (exit code ${code})`))));
      });
      results[i] = deserialize(readFileSync(out)) as T;
    }
  };
  try {
    await Promise.all(Array.from({ length: PROCESSES }, worker));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return results;
}
