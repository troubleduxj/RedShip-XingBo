/* ============================================================
   构建预算检查：打包体积 + 模型资产总量。
   目的不是"越小越好"，而是防止某次改动悄悄把首屏推大一个数量级
   （这个项目的首屏瓶颈是 19 个 GLB，不是 JS）。

   用法：node scripts/check-bundle.mjs      （先 npm run build）
   退出码 1 = 超预算。超了就调阈值或者查是谁加的。
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_ASSETS = path.join(ROOT, 'dist', 'assets');
const MODELS = path.join(ROOT, 'public', 'models');

/** 单文件 gzip 之后的上限（kB） */
const JS_GZIP_TOTAL_KB = 480;
const JS_ENTRY_GZIP_KB = 380; // ShipScene 这一块是首屏 3D 主体
const CSS_GZIP_TOTAL_KB = 30;
/** 运行时模型总量（MB）：19 个 GLB 都在首屏加载 */
const MODELS_MB = 60;

function gzipKb(buf) {
  return zlib.gzipSync(buf, { level: 9 }).length / 1024;
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const files = walk(DIST_ASSETS);
if (!files.length) {
  console.error('dist/assets 不存在，先跑 npm run build');
  process.exit(1);
}

const rows = files.map((p) => {
  const buf = fs.readFileSync(p);
  const ext = path.extname(p);
  return { name: path.relative(DIST_ASSETS, p), ext, kb: buf.length / 1024, gz: gzipKb(buf) };
});

const js = rows.filter((r) => r.ext === '.js');
const css = rows.filter((r) => r.ext === '.css');
const jsTotal = js.reduce((n, r) => n + r.gz, 0);
const cssTotal = css.reduce((n, r) => n + r.gz, 0);
const biggest = js.reduce((a, b) => (a && a.gz > b.gz ? a : b), null);

const modelFiles = fs.existsSync(MODELS) ? walk(MODELS).filter((p) => p.endsWith('.glb')) : [];
const modelsMb = modelFiles.reduce((n, p) => n + fs.statSync(p).size, 0) / 1024 / 1024;

console.log('JS（gzip）');
for (const r of js.sort((a, b) => b.gz - a.gz)) console.log(`  ${r.gz.toFixed(1).padStart(7)} kB  ${r.name}`);
console.log(`  合计 ${jsTotal.toFixed(1)} kB / 上限 ${JS_GZIP_TOTAL_KB} kB`);
console.log(`CSS（gzip）合计 ${cssTotal.toFixed(1)} kB / 上限 ${CSS_GZIP_TOTAL_KB} kB`);
console.log(`模型 ${modelFiles.length} 个，共 ${modelsMb.toFixed(1)} MB / 上限 ${MODELS_MB} MB`);

const fails = [];
if (jsTotal > JS_GZIP_TOTAL_KB) fails.push(`JS 合计 ${jsTotal.toFixed(1)} kB > ${JS_GZIP_TOTAL_KB} kB`);
if (biggest && biggest.gz > JS_ENTRY_GZIP_KB) fails.push(`最大 chunk ${biggest.name} ${biggest.gz.toFixed(1)} kB > ${JS_ENTRY_GZIP_KB} kB`);
if (cssTotal > CSS_GZIP_TOTAL_KB) fails.push(`CSS 合计 ${cssTotal.toFixed(1)} kB > ${CSS_GZIP_TOTAL_KB} kB`);
if (modelsMb > MODELS_MB) fails.push(`模型总量 ${modelsMb.toFixed(1)} MB > ${MODELS_MB} MB`);

if (fails.length) {
  console.error(`\n✗ 构建预算超限：\n  - ${fails.join('\n  - ')}`);
  process.exit(1);
}
console.log('\n✓ 构建预算通过');
