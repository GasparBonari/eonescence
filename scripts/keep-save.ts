/**
 * Keeps a save of today's engine in src/storage/kept, for upgrade.test.ts to
 * open in every later version: `npm run keep-save -- <what is new>`, one or two
 * words for the file's name. Run it when upgrade.test.ts asks for it: after a
 * new engine version, or when a world comes to hold something new without one.
 * A kept save is never made again, as the engine that made it is gone.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ENGINE_VERSION } from '../src/sim';
import { worldToText } from '../src/storage/kept/format';
import { keptVillage } from '../src/storage/kept/recipe';

const words = process.argv.slice(3).join('-').toLowerCase();
if (!/^[a-z0-9-]+$/.test(words)) {
  console.error('Usage: npm run keep-save -- <what is new, in a word or two>');
  process.exit(1);
}
const file = `src/storage/kept/${ENGINE_VERSION}-${words}.json.gz`;
if (existsSync(file)) {
  console.error(`${file} is there already. Choose another name: kept saves are never made again.`);
  process.exit(1);
}
const packed = gzipSync(worldToText(keptVillage()), { level: 9 });
writeFileSync(file, packed);
console.log(`Kept ${file} (${Math.round(packed.length / 1024)} KB)`);
