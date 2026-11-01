import { dirname, join } from 'node:path';
import { resolveFrom, runPinned } from './pin-esbuild.mjs';

// Vite CLI with the project's esbuild binary pinned (see pin-esbuild.mjs).
const viteCli = join(dirname(resolveFrom('vite')), '../../bin/vite.js');
runPinned(viteCli, process.argv.slice(2));
