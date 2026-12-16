/**
 * Run the Debugging Round frontend logic tests (pure, DOM-free).
 *
 * Mirrors scripts/run-system-design-tests.mjs: bundles the pure TypeScript with
 * esbuild and runs it on Node's built-in test runner. No test framework added.
 */
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tmp', 'debugging-tests');
const SUITES = ['src/app/features/debugging/debugging.test.ts'];

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function runSuite(outFile) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [outFile], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) return reject(new Error(`${path.basename(outFile)} killed by ${signal}`));
      resolve(code ?? 1);
    });
  });
}

let failed = 0;
for (const suite of SUITES) {
  const outFile = path.join(outDir, `${path.basename(suite, '.ts')}.cjs`);
  console.log(`\n=== ${suite} ===`);
  await build({
    entryPoints: [path.join(root, suite)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: outFile,
    external: ['node:test', 'node:assert', 'node:assert/strict'],
    logLevel: 'warning',
  });
  const code = await runSuite(outFile);
  if (code !== 0) failed += 1;
}

if (failed > 0) {
  console.error(`\n${failed} debugging suite(s) FAILED`);
  process.exit(1);
}
console.log('\nall debugging suites passed');
