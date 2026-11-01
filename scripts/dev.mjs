import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

// OhMyGame can prepend a binary override for its shared esbuild install. Prefer
// this project's lockfile-matched native binary so Vite's JS host stays paired.
const require = createRequire(import.meta.url);
const packageName = `@esbuild/${process.platform}-${process.arch}`;
try {
  const packageJson = require.resolve(`${packageName}/package.json`);
  const executable = join(dirname(packageJson), process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild');
  process.env.ESBUILD_BINARY_PATH = executable;
} catch {
  // Let esbuild use its normal resolver on unsupported/missing platform packages.
}

const viteEntry = require.resolve('vite');
const viteCli = join(dirname(viteEntry), '../../bin/vite.js');
const result = spawnSync(process.execPath, [viteCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
