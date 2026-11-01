import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/* 架构边界：主路径（3D 舞台 + 实时协议层 + 控制台）不得依赖 Mock 原型壳。
   原型壳模块会在阶段 2 逐页删除；这里保证删除时主路径不受牵连，也防止新代码重新耦合。 */

const SRC = path.resolve(process.cwd(), 'src');

/** 主路径目录 / 文件（相对 src） */
const STAGE_ROOTS = ['ship3d', 'live', 'console', 'pages/ShipStagePage.tsx'];

/** 原型壳模块（相对 src，不含扩展名；目录以 / 结尾） */
const PROTOTYPE_MODULES = ['PrototypeApp', 'components/Shell', 'components/ui', 'data/', 'sim/', 'types', 'pages/DirectorPage', 'pages/DeveloperPage'];

function sourceFiles(rel: string): string[] {
  const abs = path.join(SRC, rel);
  if (/\.tsx?$/.test(rel)) return [abs];
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(path.join(rel, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(abs, e.name)] : [],
  );
}

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

/** 把 import 说明符解析成相对 src 的模块路径（无扩展名）；包名返回 null */
function resolveSpecifier(file: string, spec: string): string | null {
  let abs: string;
  if (spec.startsWith('@/')) abs = path.join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) abs = path.resolve(path.dirname(file), spec);
  else return null;
  return path.relative(SRC, abs).split(path.sep).join('/').replace(/\.tsx?$/, '');
}

function isPrototype(mod: string): boolean {
  return PROTOTYPE_MODULES.some((p) => (p.endsWith('/') ? mod.startsWith(p) : mod === p));
}

describe('架构边界：主路径不依赖原型壳', () => {
  const files = STAGE_ROOTS.flatMap(sourceFiles);

  it('扫描到主路径源码', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('ship3d / live / console / ShipStagePage 不 import 原型壳模块', () => {
    const violations: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2];
        const mod = resolveSpecifier(file, spec);
        if (mod && isPrototype(mod)) violations.push(`${path.relative(SRC, file)} → ${spec}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('检测器能识别违规（自检）', () => {
    const fake = path.join(SRC, 'ship3d', 'fake.ts');
    expect(isPrototype(resolveSpecifier(fake, '@/sim/engine')!)).toBe(true);
    expect(isPrototype(resolveSpecifier(fake, '../types')!)).toBe(true);
    expect(isPrototype(resolveSpecifier(fake, '../components/ui')!)).toBe(true);
    expect(isPrototype(resolveSpecifier(fake, './stage/types')!)).toBe(false);
    expect(isPrototype(resolveSpecifier(fake, '@/live/protocol')!)).toBe(false);
    expect(resolveSpecifier(fake, 'three')).toBeNull();
  });
});
