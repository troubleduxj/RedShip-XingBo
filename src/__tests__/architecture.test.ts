import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/* 架构边界：
   1. 舞台（OBS 源）的依赖里不能有控制台代码——控制台出问题不得影响开播页，也不进舞台 bundle。
   2. 已删除的 2.0 Mock 原型壳不得回来：只有一套数据源（WS /ws/stage），只有一套船员 ID（拼音 CrewId）。 */

const SRC = path.resolve(process.cwd(), 'src');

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

function importsOf(file: string): { spec: string; mod: string | null }[] {
  return [...readFileSync(file, 'utf8').matchAll(IMPORT_RE)].map((m) => {
    const spec = m[1] ?? m[2];
    return { spec, mod: resolveSpecifier(file, spec) };
  });
}

/** 已删除的原型壳模块（相对 src，不含扩展名；目录以 / 结尾） */
const REMOVED = ['PrototypeApp', 'components/', 'data/', 'sim/', 'types', 'pages/LivePage', 'pages/WorldMonitorPage', 'pages/DirectorPage', 'pages/DeveloperPage'];
const isRemoved = (mod: string) => REMOVED.some((p) => (p.endsWith('/') ? mod.startsWith(p) : mod === p));

/** 英文 Mock 轨船员 ID（已删除），出现在源码里说明有人把 Mock 写回来了 */
const MOCK_CREW_IDS = ['kai', 'zhao', 'mira', 'sora', 'juna', 'elias'];

const notTest = (f: string) => !f.includes(`${path.sep}__tests__${path.sep}`);
const ALL = sourceFiles('.').filter(notTest);
const STAGE = [...sourceFiles('ship3d'), ...sourceFiles('live'), path.join(SRC, 'pages', 'ShipStagePage.tsx')].filter(notTest);

describe('架构边界', () => {
  it('扫描到源码', () => {
    expect(STAGE.length).toBeGreaterThan(50);
    expect(ALL.length).toBeGreaterThan(STAGE.length);
  });

  it('舞台（ship3d / live / ShipStagePage）不 import 控制台', () => {
    const violations = STAGE.flatMap((f) =>
      importsOf(f)
        .filter((i) => i.mod?.startsWith('console/'))
        .map((i) => `${path.relative(SRC, f)} → ${i.spec}`),
    );
    expect(violations).toEqual([]);
  });

  it('没有源码 import 已删除的原型壳模块', () => {
    const violations = ALL.flatMap((f) =>
      importsOf(f)
        .filter((i) => i.mod && isRemoved(i.mod))
        .map((o) => `${path.relative(SRC, f)} → ${o.spec}`),
    );
    expect(violations).toEqual([]);
  });

  it('静态配置只从 ship.config（barrel）引入，不直接 import 拆分后的子模块', () => {
    const SPLIT = ['ship3d/ship.base', 'ship3d/ship.rooms', 'ship3d/ship.glb', 'ship3d/ship.cameras', 'ship3d/ship.validate'];
    // 子模块之间互相 import 是正常的（依赖方向由拆分顺序保证），barrel 也要 re-export
    const INTERNAL = new Set([...SPLIT, 'ship3d/ship.config'].map((m) => path.join(SRC, `${m}.ts`)));
    const violations = ALL.filter((f) => !INTERNAL.has(f)).flatMap((f) =>
      importsOf(f)
        .filter((i) => i.mod && SPLIT.includes(i.mod))
        .map((o) => `${path.relative(SRC, f)} → ${o.spec}`),
    );
    expect(violations).toEqual([]);
  });

  it('已删除的原型壳文件没有被加回来', () => {
    const back = REMOVED.filter((p) => (p.endsWith('/') ? existsSync(path.join(SRC, p)) : ['.ts', '.tsx'].some((x) => existsSync(path.join(SRC, p + x)))));
    expect(back).toEqual([]);
  });

  it('源码不含英文 Mock 船员 ID 字面量', () => {
    const re = new RegExp(`['"\`](${MOCK_CREW_IDS.join('|')})['"\`]`);
    const hits = ALL.filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => path.relative(SRC, f));
    expect(hits).toEqual([]);
  });

  it('检测器能识别违规（自检）', () => {
    const fake = path.join(SRC, 'ship3d', 'fake.ts');
    expect(isRemoved(resolveSpecifier(fake, '@/sim/engine')!)).toBe(true);
    expect(isRemoved(resolveSpecifier(fake, '../types')!)).toBe(true);
    expect(isRemoved(resolveSpecifier(fake, '../components/ui')!)).toBe(true);
    expect(isRemoved(resolveSpecifier(fake, './stage/types')!)).toBe(false);
    expect(resolveSpecifier(fake, '../console/model')).toBe('console/model');
    expect(resolveSpecifier(fake, 'three')).toBeNull();
  });
});
