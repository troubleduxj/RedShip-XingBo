/* ============================================================
   P4 船员 glb 与骨架元数据：public/models/crew.glb（Blender 程序化生成）+ crewRig.gen.ts
   直接解析 GLB 的 JSON 块，不依赖 three 加载器
   ============================================================ */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CREW } from '../crew.config';
import { CREW_RIG, type ClipName } from '../scene/crew/crewRig.gen';

const GLB_PATH = fileURLToPath(new URL('../../../public/models/crew.glb', import.meta.url));
const SHARED: ClipName[] = ['idle', 'walk', 'sit_idle', 'console_operate', 'sleep', 'talk_gesture', 'elevator_idle'];

interface GltfJson {
  meshes: { name: string; primitives: { indices: number; attributes: Record<string, number> }[] }[];
  materials: { name?: string }[];
  skins: { joints: number[] }[];
  nodes: { name?: string }[];
  accessors: { count: number; max?: number[] }[];
  animations: { name: string; samplers: { input: number }[]; channels: unknown[] }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

function readGlb(path: string): { bytes: number; json: GltfJson } {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return { bytes: buf.length, json: JSON.parse(buf.toString('utf8', 20, 20 + len)) as GltfJson };
}

const { bytes, json } = readGlb(GLB_PATH);
const ids = CREW.map((c) => c.id);

describe('crew.glb', () => {
  it('单文件 ≤ 3 MB，不用 Draco', () => {
    expect(bytes).toBeLessThanOrEqual(3_000_000);
    const ext = [...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])];
    expect(ext).not.toContain('KHR_draco_mesh_compression');
  });

  it('1 个材质、6 个网格 crew_<crewId>、至少 1 个 skin（25 骨）', () => {
    expect(json.materials).toHaveLength(1);
    expect(json.meshes.map((m) => m.name).sort()).toEqual(ids.map((id) => `crew_${id}`).sort());
    expect(json.skins.length).toBeGreaterThanOrEqual(1);
    expect(json.skins[0].joints).toHaveLength(25);
    for (const m of json.meshes) {
      const at = Object.keys(m.primitives[0].attributes);
      expect(at).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0']));
    }
  });

  it('动画 = 7 个共用片段 + 6 个 token_<crewId>，时长与元数据一致', () => {
    const want = [...SHARED, ...ids.map((id) => `token_${id}`)].sort();
    expect(json.animations.map((a) => a.name).sort()).toEqual(want);
    expect(Object.keys(CREW_RIG.clips).sort()).toEqual(want);
    for (const a of json.animations) {
      const dur = Math.max(...a.samplers.map((s) => json.accessors[s.input].max?.[0] ?? 0));
      expect(dur).toBeCloseTo(CREW_RIG.clips[a.name as ClipName].duration, 2);
    }
  });

  it('每人三角面与元数据一致且在 [3000, 5000]', () => {
    for (const m of json.meshes) {
      const tris = m.primitives.reduce((s, p) => s + json.accessors[p.indices].count / 3, 0);
      const id = m.name.replace(/^crew_/, '') as keyof typeof CREW_RIG.tris;
      expect(tris).toBe(CREW_RIG.tris[id]);
    }
  });

  it('骨架节点包含道具骨与上半身骨（three 去掉名字里的 "."）', () => {
    const names = new Set(json.skins[0].joints.map((i) => json.nodes[i].name));
    for (const b of [...CREW_RIG.propBones, ...CREW_RIG.upperBodyBones]) {
      expect(names.has(b)).toBe(true);
      expect(CREW_RIG.boneNode[b]).toBe(b.replace(/\./g, ''));
    }
  });
});

describe('crewRig.gen.ts', () => {
  it('臂章色与 crew.config 的 CREW[].color 完全一致', () => {
    for (const c of CREW) expect(CREW_RIG.armband[c.id]).toBe(c.color);
    expect(Object.keys(CREW_RIG.armband).sort()).toEqual([...ids].sort());
  });

  it('身高 ∈ [1.6, 1.85]，三角面 ∈ [3000, 5000]，网格名 crew_<crewId>', () => {
    for (const id of ids) {
      expect(CREW_RIG.height[id]).toBeGreaterThanOrEqual(1.6);
      expect(CREW_RIG.height[id]).toBeLessThanOrEqual(1.85);
      expect(CREW_RIG.tris[id]).toBeGreaterThanOrEqual(3000);
      expect(CREW_RIG.tris[id]).toBeLessThanOrEqual(5000);
      expect(CREW_RIG.meshName[id]).toBe(`crew_${id}`);
    }
  });

  it('片段时长 > 0；共用片段循环、信物片段不循环', () => {
    for (const [name, clip] of Object.entries(CREW_RIG.clips)) {
      expect(clip.duration).toBeGreaterThan(0);
      expect(clip.loop).toBe(!name.startsWith('token_'));
    }
  });

  it('步速 ∈ [1.2, 1.6] m/s，循环位移 = 步速 × walk 时长', () => {
    expect(CREW_RIG.walk.speed).toBeGreaterThanOrEqual(1.2);
    expect(CREW_RIG.walk.speed).toBeLessThanOrEqual(1.6);
    expect(CREW_RIG.walk.cycleDist).toBeCloseTo(CREW_RIG.walk.speed * CREW_RIG.clips.walk.duration, 2);
  });

  it('坐 / 卧 / 台面高度与信物切换时刻', () => {
    expect(CREW_RIG.baseHeight).toBe(1.75);
    expect(CREW_RIG.seatH).toBe(0.45);
    expect(CREW_RIG.bedH).toBe(0.56);
    expect(CREW_RIG.tokenSwap.start).toBeLessThan(CREW_RIG.tokenSwap.end);
    // sleep 头朝 +Z（glTF），console 手在身前（+Z）
    expect(CREW_RIG.pose.sleep.headZ).toBeGreaterThan(0.5);
    expect(CREW_RIG.pose.sleep.footZ).toBeLessThan(-0.5);
    expect(CREW_RIG.pose.consolePalm.R[2]).toBeGreaterThan(0.2);
  });
});
