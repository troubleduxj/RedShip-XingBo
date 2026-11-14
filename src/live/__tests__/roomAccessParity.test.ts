import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CREW } from '@/ship3d/crew.config';
import { ROOM_IDS, canEnter, type CrewId, type RoomId } from '@/ship3d/ship.config';
import { ENUMS } from '../protocol';

const ROOT = process.cwd();
const access = JSON.parse(readFileSync(path.resolve(ROOT, 'backend/redship_engine/data/room_access.json'), 'utf8')) as {
  sealed: string[];
  private: Record<string, string>;
  restricted: Record<string, string[]>;
};
const paramsYaml = readFileSync(path.resolve(ROOT, 'backend/redship_engine/data/params.yaml'), 'utf8');

/** 后端口径：sealed 谁都不能进；private 只有主人；restricted 只有白名单；其余可进 */
function backendCanEnter(crew: CrewId, room: RoomId): boolean {
  if (access.sealed.includes(room)) return false;
  if (room in access.private) return access.private[room] === crew;
  if (room in access.restricted) return access.restricted[room].includes(crew);
  return true;
}

/** 从 yaml 抽取 `key: [a, b, …]`（可跨行），不引 yaml 库 */
function yamlList(key: string): string[] {
  const m = new RegExp(`^\\s*${key}:\\s*\\[([^\\]]*)\\]`, 'm').exec(paramsYaml);
  if (!m) throw new Error(`params.yaml 缺 ${key}`);
  return m[1].split(',').map((s) => s.trim()).filter(Boolean);
}

describe('禁入表对照（room_access.json ↔ canEnter）', () => {
  it('6 × 20 逐格一致', () => {
    expect(ROOM_IDS).toHaveLength(20);
    expect(CREW).toHaveLength(6);
    const diff: string[] = [];
    for (const c of CREW) for (const r of ROOM_IDS) if (backendCanEnter(c.id, r) !== canEnter(c.id, r)) diff.push(`${c.id} × ${r}`);
    expect(diff).toEqual([]);
  });

  it('禁入表里的舱 / 人都存在', () => {
    const rooms = [...access.sealed, ...Object.keys(access.private), ...Object.keys(access.restricted)];
    for (const r of rooms) expect(ROOM_IDS).toContain(r);
    for (const who of [...Object.values(access.private), ...Object.values(access.restricted).flat()]) expect(CREW.map((c) => c.id)).toContain(who);
  });

  it('params.yaml world.room_ids 集合 = ROOM_IDS = 协议 room_id 枚举', () => {
    const ids = yamlList('room_ids');
    expect(new Set(ids)).toEqual(new Set(ROOM_IDS));
    expect(ids).toHaveLength(ROOM_IDS.length);
    expect(new Set(ENUMS.room_id)).toEqual(new Set(ROOM_IDS));
  });

  it('params.yaml crew_order / activity_intents 与协议枚举一致', () => {
    expect(yamlList('activity_intents')).toEqual([...ENUMS.intent]);
    expect(new Set(ENUMS.crew_id)).toEqual(new Set(CREW.map((c) => c.id)));
  });
});
