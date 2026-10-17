/* 测试辅助：读取后端共享样例 backend/tests/fixtures/ws/**（node:fs，cwd = 仓库根） */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { ServerMessage } from '../protocol';

export const ROOT = process.cwd();
export const FIXTURE_DIR = path.resolve(ROOT, 'backend/tests/fixtures/ws');

export function fixtureFiles(kind: 'server' | 'client' | 'invalid'): { name: string; text: string }[] {
  const dir = path.join(FIXTURE_DIR, kind);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((name) => ({ name, text: readFileSync(path.join(dir, name), 'utf8') }));
}

/** 服务端样例（按文件名 = type），可覆盖字段 */
export function serverFixture<T extends ServerMessage['type']>(type: T, patch: Record<string, unknown> = {}): Extract<ServerMessage, { type: T }> {
  const base = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'server', `${type}.json`), 'utf8'));
  return { ...base, ...patch } as Extract<ServerMessage, { type: T }>;
}
