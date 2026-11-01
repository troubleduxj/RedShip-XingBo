import { dirname, join } from 'node:path';
import { resolveFrom, runPinned } from './pin-esbuild.mjs';

// Vitest CLI with the project's esbuild binary pinned (see pin-esbuild.mjs).
const vitestCli = join(dirname(resolveFrom('vitest/package.json')), 'vitest.mjs');
runPinned(vitestCli, process.argv.slice(2));
