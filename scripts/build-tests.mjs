/**
 * Compiles `tests/*.test.ts` into `.test-build/` and runs them with
 * `node --test`.
 *
 * Deliberately built on the esbuild that the plugin already depends on rather
 * than on a test framework: no extra dependencies, and it works on every Node
 * version that Obsidian development targets (no reliance on native TypeScript
 * stripping, which only exists from Node 22.6).
 *
 * The compiled files are handed to `node --test` by name rather than as a glob:
 * glob patterns in positional arguments only work from Node 21, and CI runs on
 * the oldest version the project supports.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import esbuild from 'esbuild';

const TEST_DIR = 'tests';
const OUT_DIR = '.test-build';

const entryPoints = readdirSync(TEST_DIR)
  .filter((file) => file.endsWith('.test.ts'))
  .map((file) => path.join(TEST_DIR, file));

if (entryPoints.length === 0) {
  console.error(`No test files found in ${TEST_DIR}/`);
  process.exit(1);
}

rmSync(OUT_DIR, { recursive: true, force: true });

await esbuild.build({
  entryPoints,
  outdir: OUT_DIR,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  sourcemap: 'inline',
  // `obsidian` is only ever imported for types in testable code; if a test
  // pulls in a module that needs it at runtime, we want a loud failure.
  external: ['obsidian'],
  logLevel: 'warning',
});

if (process.argv.includes('--build-only')) process.exit(0);

const compiled = entryPoints.map((file) =>
  path.join(OUT_DIR, `${path.basename(file, '.ts')}.mjs`)
);

const result = spawnSync(process.execPath, ['--test', ...compiled], { stdio: 'inherit' });
process.exit(result.status ?? 1);
