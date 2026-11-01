import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

// OhMyGame can prepend a binary override for its shared esbuild install (it patches
// node_modules/esbuild/lib/main.js with a hard-coded ESBUILD_BINARY_PATH). The env var
// wins over that line, so point it at this project's lockfile-matched native binary
// to keep the esbuild JS host and binary versions paired.
const require = createRequire(import.meta.url);

export function pinEsbuild() {
  const packageName = `@esbuild/${process.platform}-${process.arch}`;
  try {
    const packageJson = require.resolve(`${packageName}/package.json`);
    process.env.ESBUILD_BINARY_PATH = join(dirname(packageJson), process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild');
  } catch {
    // Let esbuild use its normal resolver on unsupported/missing platform packages.
  }
}

/** Run a package's CLI with the pinned esbuild and exit with its status. */
export function runPinned(cliPath, args) {
  pinEsbuild();
  const result = spawnSync(process.execPath, [cliPath, ...args], { stdio: 'inherit', env: process.env });
  process.exit(result.status ?? 1);
}

export function resolveFrom(specifier) {
  return require.resolve(specifier);
}
