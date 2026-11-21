#!/usr/bin/env node
/**
 * Generates the block-randomized arm × shop-order list BEFORE data collection.
 * The experimenter never chooses an arm: TechBuy looks the arm up from this
 * file by Participant_ID.
 *
 * Usage
 *   node study/generate_randomization.mjs --n 26 --start 3 --force              # current design: none vs adaptive, from P003
 *   node study/generate_randomization.mjs --n 66 --arms none,static,adaptive    # three-arm variant
 *   node study/generate_randomization.mjs --pilot --n 6                        # PILOT01..PILOT06
 *
 * Options
 *   --n <count>        number of participant IDs (rounded up to whole blocks)
 *   --arms <list>      comma-separated arms (default none,adaptive; decided 18 Nov 2026)
 *   --orders <list>    shop orders to balance (default bag_first,protein_first).
 *                      bag_first: PaperNook in Phase 1, NutriNova in Phase 3;
 *                      protein_first: the reverse. TechBuy is always Phase 2.
 *                      Pass --orders bag_first for the old fixed order.
 *   --start <k>        number of the first ID (default 1). P001/P002 were test runs and are retired.
 *   --seed <int>       PRNG seed (default: random; always written to the file)
 *   --prefix <str>     ID prefix (default P, or PILOT with --pilot)
 *   --pilot            write randomization_pilot.csv instead of randomization.csv
 *   --force            overwrite an existing list (refused by default)
 *
 * Every arm × order cell appears once per block (audit D2: the baseline and
 * transfer shops are counterbalanced within each arm). Blocks are permuted with
 * randomly varying sizes (1× or 2× the number of cells) so the next allocation
 * cannot be predicted from the previous ones. n is rounded up to whole blocks.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const STUDY_DIR = path.dirname(fileURLToPath(import.meta.url));
const VALID_ARMS = new Set(['none', 'static', 'adaptive']);
const VALID_ORDERS = new Set(['bag_first', 'protein_first']);

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

const pilot = flag('pilot');
const n = Number.parseInt(option('n', pilot ? '6' : '26'), 10);
const start = Number.parseInt(option('start', '1'), 10);
const arms = option('arms', 'none,adaptive').split(',').map((a) => a.trim()).filter(Boolean);
const orders = option('orders', 'bag_first,protein_first').split(',').map((o) => o.trim()).filter(Boolean);
const seed = Number.parseInt(option('seed', String(crypto.randomInt(1, 2 ** 31 - 1))), 10);
const prefix = option('prefix', pilot ? 'PILOT' : 'P');
const outPath = path.join(STUDY_DIR, pilot ? 'randomization_pilot.csv' : 'randomization.csv');

if (!Number.isInteger(n) || n < 1) throw new Error('--n must be a positive integer');
if (!Number.isInteger(start) || start < 1) throw new Error('--start must be a positive integer');
if (arms.length < 2 || arms.some((a) => !VALID_ARMS.has(a))) {
  throw new Error(`--arms must list at least two of: ${[...VALID_ARMS].join(', ')}`);
}
if (orders.length < 1 || orders.some((o) => !VALID_ORDERS.has(o))) {
  throw new Error(`--orders must list one or both of: ${[...VALID_ORDERS].join(', ')}`);
}
if (fs.existsSync(outPath) && !flag('force')) {
  console.error(`${outPath} already exists. Allocation lists must not be regenerated once in use.`);
  console.error('Pass --force only if no participant has been run with the current list.');
  process.exit(1);
}

// mulberry32 — small seeded PRNG so the list is reproducible from the seed
let state = seed >>> 0;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const shuffle = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const cells = arms.flatMap((arm) => orders.map((order) => ({ arm, order })));
const rows = [];
let block = 0;
while (rows.length < n) {
  block += 1;
  const multiplier = random() < 0.5 ? 1 : 2;
  const blockCells = shuffle(Array.from({ length: multiplier }, () => cells).flat());
  blockCells.forEach((cell) => rows.push({ block, blockSize: blockCells.length, ...cell }));
}

const width = Math.max(3, String(rows.length + start - 1).length);
const lines = ['participant_id,block,block_size,arm,shop_order,seed,generated_at'];
const generatedAt = new Date().toISOString();
rows.forEach((row, index) => {
  const id = `${prefix}${String(index + start).padStart(pilot ? 2 : width, '0')}`;
  lines.push([id, row.block, row.blockSize, row.arm, row.order, seed, generatedAt].join(','));
});

fs.writeFileSync(outPath, `${lines.join('\n')}\n`);
const counts = rows.reduce((acc, r) => ({ ...acc, [`${r.arm}/${r.order}`]: (acc[`${r.arm}/${r.order}`] ?? 0) + 1 }), {});
console.log(`Wrote ${rows.length} allocations in ${block} blocks to ${outPath}`);
console.log(`Seed ${seed}. Per arm/order: ${JSON.stringify(counts)}`);
