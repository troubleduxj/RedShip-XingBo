import { describe, expect, it } from 'vitest';
import { CABIN_OF, CREW, CREW_BODY, CREW_SPAWN, PUBLIC_ROOMS } from '../crew.config';
import fxSrc from '../fx.config.ts?raw';
import { FX } from '../fx.config';
import glslSrc from '../scene/fx/glsl.ts?raw';
import materialsSrc from '../scene/fx/materials.ts?raw';
import starfieldSrc from '../scene/Starfield.tsx?raw';
import screenSrc from '../scene/decks/Screen.tsx?raw';
import beaconSrc from '../scene/hull/Beacon.tsx?raw';
import sparksSrc from '../scene/hull/DamageSparks.tsx?raw';
import navLightsSrc from '../scene/hull/NavLights.tsx?raw';
import sectionEdgeSrc from '../scene/hull/SectionEdge.tsx?raw';
import thrustersSrc from '../scene/hull/Thrusters.tsx?raw';
import interiorShadersSrc from '../scene/interior/props/shaders.ts?raw';
import powerPropsSrc from '../scene/interior/props/PowerProps.tsx?raw';
import livingPropsSrc from '../scene/interior/props/LivingProps.tsx?raw';
import sealedPropsSrc from '../scene/interior/props/SealedProps.tsx?raw';
import shaftSrc from '../scene/interior/ElevatorShaft.tsx?raw';
import doorsSrc from '../scene/interior/Doors.tsx?raw';
import monitorWallSrc from '../scene/monitor/MonitorWall.tsx?raw';
import * as cfg from '../ship.config';
import {
  CABINS, CAPSULE, CORRIDOR, DECKS, DOOR_LINE_Z, ELEVATOR, FILLERS, FURNITURE, LIGHTS, MAX_LIGHTS, RIDE_SLOTS, ROOMS, ROOM_IDS,
  SHAFT_BOX, WAIT_SLOTS, WAIT_Z, VIEW_DECKS, canEnter, checkLayout, doorLineClearance, hullHalfWidth, hullInner, roomCamId,
  roomSection, validateShipConfig, type Access, type CrewId, type DeckId, type FurnDef, type RoomId,
} from '../ship.config';

/**
 * 甲板规格（art/ship/xingbo_v4_decks.md v4.3）逐行转写；Y → z 已换算（z = −Y），
 * y 为竖向范围（挑高舱跨两层），deck 为门 / 锚点所在层。
 */
const SPEC: [RoomId, DeckId, [number, number], [number, number], [number, number], CrewId | null, Access][] = [
  ['engine_control', 'A', [1, 5], [-6.5, 4.9], [1.8, 5.0], 'zhou_shenxing', 'open'],
  ['workshop', 'A', [5, 9], [-6.5, 4.9], [1.8, 5.0], 'zhou_shenxing', 'open'],
  ['hydro', 'A', [11, 17.5], [-6.5, 4.9], [1.8, 5.0], 'a_li', 'public'],
  ['security', 'A', [17.5, 21], [-6.5, 4.9], [1.8, 5.0], 'lu_ye', 'open'],
  ['armory', 'A', [21, 23.5], [-6.5, 4.9], [1.8, 5.0], 'lu_ye', 'restricted'],
  ['dome', 'A', [26, 29.5], [-6.5, 4.9], [1.8, 5.0], 'su_yan', 'public'],
  ['nav', 'A', [29.5, 35], [-6.5, 4.9], [1.8, 5.0], 'su_yan', 'open'],
  ['bridge', 'B', [35, 45], [-6.5, 6.5], [-1.4, 5.0], 'su_yan', 'open'],
  ['core', 'B', [1, 9], [-6.5, 4.9], [-4.6, 1.8], 'zhou_shenxing', 'open'],
  ['logistics', 'B', [11, 17.5], [-6.5, 4.9], [-1.4, 1.8], 'chen_mo', 'open'],
  ['medbay', 'B', [17.5, 21], [-6.5, 4.9], [-1.4, 1.8], 'lin_zhiwan', 'open'],
  ['counsel', 'B', [21, 23.5], [-6.5, 4.9], [-1.4, 1.8], 'lin_zhiwan', 'open'],
  ['galley', 'B', [26, 29], [-6.5, 4.9], [-1.4, 1.8], null, 'public'],
  ['mess', 'B', [29, 35], [-6.5, 4.9], [-1.4, 1.8], null, 'public'],
  ['cabin_zhou', 'C', [11, 14.5], [0.9, 4.9], [-4.6, -1.4], 'zhou_shenxing', 'private'],
  ['cabin_lu', 'C', [14.5, 18], [0.9, 4.9], [-4.6, -1.4], 'lu_ye', 'private'],
  ['cabin_lin', 'C', [18, 21.5], [0.9, 4.9], [-4.6, -1.4], 'lin_zhiwan', 'private'],
  ['washroom', 'C', [21.5, 23.5], [0.9, 4.9], [-4.6, -1.4], null, 'public'],
  ['cabin_ali', 'C', [26, 29.1], [0.9, 4.9], [-4.6, -1.4], 'a_li', 'private'],
  ['cabin_su', 'C', [29.1, 32.2], [0.9, 4.9], [-4.6, -1.4], 'su_yan', 'private'],
  ['cabin_chen', 'C', [32.2, 35.3], [0.9, 4.9], [-4.6, -1.4], 'chen_mo', 'private'],
  ['escape_bay', 'C', [13, 18.5], [-6.5, -2.1], [-4.6, -1.4], null, 'sealed'],
  ['vault', 'V', [12, 26], [-4, 4], [-6.8, -4.75], null, 'sealed'],
];

/** 门中心 x（p3-plan §3） */
const DOOR_X: Partial<Record<RoomId, number>> = {
  engine_control: 3.0, workshop: 7.6, hydro: 14.2, security: 19.6, armory: 21.9, dome: 28.4, nav: 31.0, core: 6.8, logistics: 15.8,
  medbay: 19.4, counsel: 21.9, galley: 28.2, mess: 30.4, cabin_zhou: 12.0, cabin_lu: 15.5, cabin_lin: 19.0, washroom: 22.2,
  cabin_ali: 28.3, cabin_su: 30.0, cabin_chen: 33.1, bridge: 35,
};

function withExtra(room: RoomId, f: FurnDef): Partial<Record<RoomId, FurnDef[]>> {
  return { ...FURNITURE, [room]: [...(FURNITURE[room] ?? []), f] };
}

describe('ship.config · 甲板规格逐项一致（v4.3）', () => {
  it('配置校验无错误', () => {
    expect(validateShipConfig()).toEqual([]);
  });

  it('RoomId 全集 = 规格表（22 + 火种库）', () => {
    expect([...ROOM_IDS].sort()).toEqual(SPEC.map((s) => s[0]).sort());
    expect(ROOM_IDS).toHaveLength(23);
  });

  it.each(SPEC)('%s：层 %s、x %j、z %j、y %j、主人 %s、%s', (id, deck, x, z, y, owner, access) => {
    const r = ROOMS[id];
    expect(r.deck).toBe(deck);
    expect(r.x).toEqual(x);
    expect(r.z).toEqual(z);
    expect(r.y).toEqual(y);
    expect(r.owner ?? null).toBe(owner);
    expect(r.access).toBe(access);
    if (DOOR_X[id] !== undefined) expect(r.door?.x).toBe(DOOR_X[id]);
    else expect(r.door).toBeNull();
  });

  it('三层 y 范围、门线 / 候梯排 / 廊道', () => {
    expect(DECKS.A.y).toEqual([1.8, 5.0]);
    expect(DECKS.B.y).toEqual([-1.4, 1.8]);
    expect(DECKS.C.y).toEqual([-4.6, -1.4]);
    expect(DECKS.V.y).toEqual([-6.8, -4.75]);
    // A 由 5.35 微调 −0.1（船壳净空，见 FEAT-001 findings）
    expect(DOOR_LINE_Z).toEqual({ A: 5.25, B: 6.05, C: 5.25 });
    expect(WAIT_Z).toEqual({ A: 5.25, B: 5.3, C: 5.25 });
    expect(CORRIDOR).toEqual({ A: { x: [1, 35] }, B: { x: [1, 35] }, C: { x: [11, 35.3] } });
  });

  it('井道 x 23.5 → 26、z 2.4 → 4.9；爬梯 x 9 → 11 贯通三层', () => {
    expect(SHAFT_BOX.x).toEqual([23.5, 26]);
    expect(SHAFT_BOX.z).toEqual([2.4, 4.9]);
    const ladder = FILLERS.find((f) => f.id === 'ladder')!;
    expect(ladder.x).toEqual([9, 11]);
    expect(ladder.y[0]).toBeLessThanOrEqual(DECKS.C.y[0]);
    expect(ladder.y[1]).toBeGreaterThanOrEqual(DECKS.A.y[1]);
  });

  it('居住舱：船尾 3 间 3.5 × 4，船首 3 间 3.1 × 4（v4.3）', () => {
    for (const c of CABINS) {
      const r = ROOMS[c.id];
      const w = r.x[1] - r.x[0];
      expect(w).toBeCloseTo(r.x[0] < 24 ? 3.5 : 3.1, 9);
      expect(r.z[1] - r.z[0]).toBeCloseTo(4, 9);
    }
    expect(CABINS.filter((c) => ROOMS[c.id].x[0] < 24)).toHaveLength(3);
  });

  it('前起落架舱位于舰桥地板之下、居住舱之前（v4.3）', () => {
    const bay = FILLERS.find((f) => f.id === 'nose_gear_bay')!;
    // 甲板规格 v4.3（10-05 实测）：收起舱体 X 35.43 → 41.11、Y ±1.6 → ±4.8、舱顶 Z −1.6
    expect(bay.x).toEqual([35.43, 41.11]);
    expect(bay.z).toEqual([1.6, 4.8]);
    expect(bay.y[1]).toBe(-1.6);
    expect(bay.x[0]).toBeGreaterThan(ROOMS.cabin_chen.x[1]);
  });
});

describe('ship.config · 结构约束', () => {
  it('舱室互不重叠（三维）', () => {
    for (let i = 0; i < ROOM_IDS.length; i++)
      for (let j = i + 1; j < ROOM_IDS.length; j++) {
        const a = ROOMS[ROOM_IDS[i]];
        const b = ROOMS[ROOM_IDS[j]];
        const o = (p: number[], q: number[]) => p[0] < q[1] - 1e-9 && p[1] > q[0] + 1e-9;
        expect(o(a.x, b.x) && o(a.y, b.y) && o(a.z, b.z), `${a.id} × ${b.id}`).toBe(false);
      }
  });

  it('门在前脸上、离 x 边界 ≥ 0.6，候梯区 x 22.75 → 27.5 内没有门', () => {
    for (const id of ROOM_IDS) {
      const d = ROOMS[id].door;
      if (!d || d.axis !== 'z') continue;
      expect(d.z).toBe(4.9);
      expect(d.x - ROOMS[id].x[0]).toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(ROOMS[id].x[1] - d.x).toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(d.x + 0.5 <= 22.75 || d.x - 0.5 >= 27.5, id).toBe(true);
    }
    expect(ROOMS.bridge.door).toMatchObject({ x: 35, z: DOOR_LINE_Z.B, axis: 'x' });
  });

  it('roomSection 的多边形顶点都在 hullInner 之内（火种库在腹部装甲内，按矩形）', () => {
    for (const id of ROOM_IDS) {
      const r = ROOMS[id];
      const pts = roomSection(r);
      if (r.deck === 'V') {
        expect(pts).toHaveLength(4);
        continue;
      }
      expect(pts.length, id).toBeGreaterThanOrEqual(4);
      const xs = [r.x[0], r.x[1], (r.x[0] + r.x[1]) / 2];
      for (const [z, y] of pts) {
        expect(z).toBeGreaterThanOrEqual(r.z[0] - 1e-9);
        expect(z).toBeLessThanOrEqual(r.z[1] + 1e-9);
        for (const x of xs) expect(Math.abs(z), `${id} (${z}, ${y}) @x ${x}`).toBeLessThanOrEqual(hullInner(x, y) + 1e-9);
      }
    }
  });

  it('船壳截面与实测表一致（x 24.75）', () => {
    expect(hullHalfWidth(24.75, 0)).toBeCloseTo(7.0, 2);
    expect(hullHalfWidth(24.75, 3.6)).toBeCloseTo(5.73, 2);
    expect(hullHalfWidth(24.75, -4.2)).toBeCloseTo(6.05, 2);
    expect(hullInner(24.75, 0)).toBeCloseTo(7.0 - 0.15, 2);
    // 双线性插值：站位之间 / 高度之间线性
    expect(hullHalfWidth(26.375, 0.1)).toBeCloseTo((7.0 + 6.99 + 7.01 + 7.0) / 4, 6);
  });

  it('门线 ± 胶囊净空：三层门线 / 候梯排在 hullInner 内', () => {
    for (const d of VIEW_DECKS) {
      const c = doorLineClearance(d);
      expect(c.ok, `${d} worst x ${c.worst.x} margin ${c.worst.margin}`).toBe(true);
    }
    // 对照：A 层用原计划值 5.35 会伸出船壳（x ≈ 16 处）
    const r = CAPSULE.radius;
    expect(5.35 + r * Math.sqrt(1 - (0.2 / r) ** 2)).toBeGreaterThan(hullInner(16, DECKS.A.y[0] + 1.65));
  });

  it('光源不超过 8 盏', () => {
    expect(LIGHTS.length).toBeLessThanOrEqual(MAX_LIGHTS);
  });

  it('舱室机位编号按层内顺序；火种库 CAM-V-01 / 02', () => {
    expect(roomCamId('engine_control', 0)).toBe('CAM-A-01');
    expect(roomCamId('core', 1)).toBe('CAM-B-02');
    expect(roomCamId('vault', 0)).toBe('CAM-V-01');
    expect(roomCamId('vault', 1)).toBe('CAM-V-02');
    expect(roomCamId('mess', 0)).toBe('CAM-B-09');
    expect(roomCamId('cabin_zhou', 1)).toBe('CAM-C-02');
    expect(roomCamId('bridge', 0)).toBe('CAM-B-11');
    expect(roomCamId('hydro', 0)).toBe('CAM-A-04');
    const ids = ROOM_IDS.flatMap((r) => ROOMS[r].cams.map((_, i) => roomCamId(r, i)));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('船员与禁入规则', () => {
  it('主场、公共池、居住舱、出生点', () => {
    const home = Object.fromEntries(CREW.map((c) => [c.id, c.homeRooms]));
    expect(home).toEqual({
      zhou_shenxing: ['engine_control', 'workshop', 'core'],
      lin_zhiwan: ['medbay', 'counsel'],
      su_yan: ['nav', 'bridge', 'dome'],
      a_li: ['hydro'],
      chen_mo: ['logistics'],
      lu_ye: ['security', 'armory'],
    });
    expect(PUBLIC_ROOMS).toEqual(['mess', 'hydro', 'dome', 'galley', 'washroom']);
    expect(CREW_BODY.pools).toEqual({ home: 0.5, public: 0.3, cabin: 0.2 });
    for (const c of CREW) {
      expect(ROOMS[CABIN_OF[c.id]].owner).toBe(c.id);
      expect(CREW_SPAWN[c.id].room).toBe(CABIN_OF[c.id]);
      expect(CREW_SPAWN[c.id].anchor).toMatch(/^cabin_[a-z]+_bed$/);
      expect(ROOMS[CABIN_OF[c.id]].anchors.some((a) => a.id === CREW_SPAWN[c.id].anchor)).toBe(true);
      for (const r of [...c.homeRooms, ...PUBLIC_ROOMS]) expect(canEnter(c.id, r), `${c.id} → ${r}`).toBe(true);
    }
  });

  it('canEnter：别人的居住舱、vault、escape_bay 不可进；armory 只有 lu_ye', () => {
    for (const c of CREW) {
      for (const cab of CABINS) expect(canEnter(c.id, cab.id)).toBe(cab.who === c.id);
      expect(canEnter(c.id, 'vault')).toBe(false);
      expect(canEnter(c.id, 'escape_bay')).toBe(false);
      expect(canEnter(c.id, 'armory')).toBe(c.id === 'lu_ye');
    }
  });
});

describe('家具布局 checkLayout', () => {
  it('正例：当前配置无冲突；sealed 舱不登记家具', () => {
    expect(checkLayout(ROOMS, FURNITURE, WAIT_SLOTS)).toEqual([]);
    expect(FURNITURE.vault).toBeUndefined();
    expect(FURNITURE.escape_bay).toBeUndefined();
  });

  it('反例：锚点被家具覆盖', () => {
    const errs = checkLayout(ROOMS, withExtra('galley', { id: 'bad_box', pos: [27.2, -1.4, -2.4], size: [1, 1, 1] }), WAIT_SLOTS);
    expect(errs.some((e) => e.includes('galley_stove') && e.includes('锚点位于'))).toBe(true);
  });

  it('反例：锚点到门口的通道被挡', () => {
    const errs = checkLayout(ROOMS, withExtra('mess', { id: 'bad_crate', pos: [31.0, -1.4, 1.6], size: [0.8, 1, 0.6] }), WAIT_SLOTS);
    expect(errs.some((e) => e.includes('通道被家具 mess/bad_crate'))).toBe(true);
  });

  it('反例：家具伸出舱室 / 船壳', () => {
    const out = checkLayout(ROOMS, withExtra('workshop', { id: 'bad_wide', pos: [8.8, 1.8, 0], size: [1, 1, 1] }), WAIT_SLOTS);
    expect(out.some((e) => e.includes('超出舱室'))).toBe(true);
    // A 层天花附近的后墙角已被船壳削掉
    const hull = checkLayout(ROOMS, withExtra('hydro', { id: 'bad_tall', pos: [14, 1.8, -5.8], size: [1, 3.0, 1] }), WAIT_SLOTS);
    expect(hull.some((e) => e.includes('伸出船壳'))).toBe(true);
  });

  it('反例：候梯位被占用', () => {
    const slots = { ...WAIT_SLOTS, B: WAIT_SLOTS.B.map((w, i) => (i === 0 ? ([28.6, w[1], 0.4] as typeof w) : w)) };
    const errs = checkLayout(ROOMS, FURNITURE, slots);
    expect(errs.some((e) => e.includes('候梯位 0'))).toBe(true);
  });
});

describe('电梯站位', () => {
  it('电梯参数（§5）', () => {
    expect(ELEVATOR).toMatchObject({ speed: 1.2, accel: 0.8, dwell: 1.5, doorRate: 1.25, boardTimeout: 6, boardStagger: 0.5, capacity: 6 });
    expect(ELEVATOR.car).toEqual({ w: 2.4, h: 3.0, d: 2.4, x: 24.75, z: 3.65 });
  });

  it('轿厢在井道内；RIDE_SLOTS 胶囊整体在轿厢内，两两间距 ≥ 0.8', () => {
    const c = ELEVATOR.car;
    expect(c.x - c.w / 2).toBeGreaterThanOrEqual(SHAFT_BOX.x[0]);
    expect(c.x + c.w / 2).toBeLessThanOrEqual(SHAFT_BOX.x[1]);
    expect(c.z - c.d / 2).toBeGreaterThanOrEqual(SHAFT_BOX.z[0]);
    expect(c.z + c.d / 2).toBeLessThanOrEqual(SHAFT_BOX.z[1]);
    expect(RIDE_SLOTS).toHaveLength(ELEVATOR.capacity);
    const R = CREW_BODY.radius;
    for (const [x, , z] of RIDE_SLOTS) {
      expect(Math.abs(x - c.x) + R).toBeLessThanOrEqual(c.w / 2 + 1e-9);
      expect(Math.abs(z - c.z) + R).toBeLessThanOrEqual(c.d / 2 + 1e-9);
    }
    for (let i = 0; i < 6; i++) {
      expect(RIDE_SLOTS[i][2]).toBeCloseTo(i < 3 ? 3.25 : 4.05, 9);
      for (let j = i + 1; j < 6; j++) expect(Math.hypot(RIDE_SLOTS[i][0] - RIDE_SLOTS[j][0], RIDE_SLOTS[i][2] - RIDE_SLOTS[j][2])).toBeGreaterThanOrEqual(0.8 - 1e-9);
    }
  });

  it('WAIT_SLOTS：x = 24.75 + [−0.8, 0, 0.8, −1.6, 1.6, 2.4]，z = WAIT_Z，两两 ≥ 0.8，在廊道里', () => {
    for (const d of VIEW_DECKS) {
      const s = WAIT_SLOTS[d];
      expect(s.map((w) => +(w[0] - 24.75).toFixed(6))).toEqual([-0.8, 0, 0.8, -1.6, 1.6, 2.4]);
      for (const w of s) {
        expect(w[2]).toBe(WAIT_Z[d]);
        expect(w[1]).toBe(DECKS[d].y[0]);
        expect(w[2] - CREW_BODY.radius).toBeGreaterThanOrEqual(4.9 - 1e-9);
      }
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) expect(Math.abs(s[i][0] - s[j][0])).toBeGreaterThanOrEqual(0.8 - 1e-9);
    }
  });
});

describe('fx.config', () => {
  it('FX 只由 fx.config 导出，fx.config 不 import 任何模块', () => {
    expect('FX' in cfg).toBe(false);
    expect(fxSrc).not.toMatch(/^\s*import\s/m);
    expect(FX.bloom.intensity).toBe(0.95);
    expect('radiator' in FX).toBe(false);
  });

  it('P3 新增字段（§4）', () => {
    expect(FX.cutaway).toMatchObject({ revealTime: 1.2, innerShade: 0.22 });
    expect(FX.sparks).toMatchObject({ burstInterval: [0.5, 2.4], burstDuration: 0.22, count: 48, speed: 2.5, spread: 0.9, color: '#bfe4ff' });
    expect(FX.glb).toMatchObject({ emissiveGain: 1, intake: 2.4 });
    expect(FX.gear).toEqual({ duration: 2.5 });
    expect(FX.exteriorCam).toEqual({ orbitPeriod: 40, flybyPeriod: 24 });
    expect(FX.monitorWall.jitter).toMatchObject({ interval: [6, 14], duration: [0.08, 0.2], strength: 0.012 });
  });

  it('保留的 P2 着色器参数（FEAT-002 / 003 迁移用）数值不变', () => {
    expect(FX.xin).toEqual({ base: 2.2, amp: 0.6, freq: 1.6, eyeSpin: 0.6 });
    expect(FX.medMonitor).toEqual({ sweep: 0.22 });
    expect(FX.gauge).toEqual({ swingAmp: 0.22, swingFreq: 0.8, swingFreqVar: 1.4, jitterAmp: 0.04, jitterFreq: 9.0 });
    expect(FX.hydro.mistSway).toEqual({ freqX: 0.6, freqZ: 0.45, amp: 0.18 });
    expect(FX.core.churn).toEqual([0.4, 0.7]);
  });

  it('现存着色器源码里没有 uTime × 数字字面量的动效速率', () => {
    const srcs = [
      glslSrc, materialsSrc, starfieldSrc, screenSrc, thrustersSrc, sparksSrc, beaconSrc, navLightsSrc, sectionEdgeSrc,
      interiorShadersSrc, powerPropsSrc, livingPropsSrc, sealedPropsSrc, shaftSrc, doorsSrc, monitorWallSrc,
    ];
    for (const src of srcs) expect(src).not.toMatch(/uTime\s*\*\s*\(?\s*\d/);
    // 外观 / 舱内动效着色器确实用到场景时钟（扫描范围没有空转）
    for (const src of [thrustersSrc, beaconSrc, navLightsSrc, interiorShadersSrc]) expect(src).toMatch(/uTime/);
    // 舱内动效速率全部来自 FX（新增：长明灯呼吸、逃生舱故障灯）
    expect(interiorShadersSrc).toMatch(/FX\.eternalLamp/);
    expect(interiorShadersSrc).toMatch(/FX\.faultLamp/);
    // 监控墙合成着色器：抖动 / 暗角 / 噪点参数来自 FX.monitorWall，噪点用场景时钟
    expect(monitorWallSrc).toMatch(/FX\.monitorWall/);
    expect(monitorWallSrc).toMatch(/uTime/);
    expect(FX.eternalLamp.period).toBeGreaterThan(0);
    expect(FX.faultLamp.duty).toBeGreaterThan(0);
    expect(FX.faultLamp.duty).toBeLessThan(1);
  });

  it('FEAT-002 外观动效参数', () => {
    expect(FX.thruster).toMatchObject({ freq: 7.5, lengthJitter: 0.12, baseLength: 7, machCount: 4, machSpacing: 1.3 });
    expect(FX.navLights).toMatchObject({ period: 1.4, duty: 0.18 });
    expect(FX.oathLight).toMatchObject({ period: 3, min: 1.2, max: 6 });
    // 烘焙版底色已乘 AO：aoMapIntensity ≤ 0.5
    expect(FX.glb.aoIntensity).toBeLessThanOrEqual(0.5);
    // 03 号损毁：不生成尾焰；其余 3 台 + 主喷口都有，轴向 −x
    expect(cfg.THRUSTERS.map((t) => t.id).sort()).toEqual(['01', '02', '04', 'main']);
    expect(cfg.THRUSTERS.every((t) => t.axis[0] === -1 && t.axis[1] === 0 && t.axis[2] === 0)).toBe(true);
    expect(cfg.GLB.engineIds[cfg.GLB.damagedEngine]).toBe('upper_stbd');
    for (const t of cfg.THRUSTERS) expect(cfg.GLB.anchors[t.anchor]).toBeDefined();
    // 材质别名覆盖 v4 全部 E_* 名
    for (const n of ['E_Beacon', 'E_Intake', 'E_NavRed', 'E_NavGreen', 'E_Ember', 'E_Exhaust', 'E_ExhaustCone']) expect(cfg.GLB.materialAlias[n]).toMatch(/^EMIT_/);
  });
});

