import { describe, expect, it } from 'vitest';
import { roomCamId, type CrewId, type RoomId } from '@/ship3d/ship.config';
import { CUTAWAY_SHOT, deckShotState, defaultFeeds, followShotState, roomShotState } from '@/ship3d/stage/stageReducer';
import {
  BRIDGE_SHOT, clearManual, directorEnabled, directorStep, initialDirectorMemory, occupiedRooms, setManual, shotFromDirector, shotToDirector,
  syncActual, type CrewRooms, type DirectorInput, type DirectorMemory, type DirectorOutput,
} from '../director';
import { DIRECTOR } from '../live.config';
import type { EventStage } from '../liveStore';

const ROOMS_A: CrewRooms = { zhou_shenxing: 'engine_control', lin_zhiwan: 'medbay', su_yan: 'bridge', a_li: 'hydro', chen_mo: 'hydro', lu_ye: 'briefing' };

interface Ev {
  stage?: EventStage | null;
  eventRoom?: RoomId | null;
  actors?: CrewId[];
  speaker?: CrewId | null;
  crewRooms?: CrewRooms;
  approachActors?: boolean;
}

function inp(mem: DirectorMemory, e: Ev = {}): DirectorInput {
  return { mem, stage: e.stage ?? null, eventRoom: e.eventRoom ?? null, actors: e.actors ?? [], speaker: e.speaker ?? null, crewRooms: e.crewRooms ?? ROOMS_A, approachActors: e.approachActors };
}

const mem0 = (now = 0) => initialDirectorMemory(CUTAWAY_SHOT, defaultFeeds(), now);
const ids = (o: DirectorOutput) => o.feeds.map((f) => f.id);
const distinct = (o: DirectorOutput) => new Set(ids(o)).size === 3;

describe('directorEnabled（D13）', () => {
  it('live / reconnecting 默认开，local / connecting 关；?director=1 强制开', () => {
    expect(directorEnabled('live', false)).toBe(true);
    expect(directorEnabled('reconnecting', false)).toBe(true);
    expect(directorEnabled('local', false)).toBe(false);
    expect(directorEnabled('connecting', false)).toBe(false);
    expect(directorEnabled('local', true)).toBe(true);
  });
});

describe('directorStep 优先级', () => {
  it('事件预告：单视图 = 事件舱 cams[0]；墙 = [事件舱, 涉事第一位所在舱, 舰桥 B-11]', () => {
    const o = directorStep(inp(mem0(), { stage: 'preview', eventRoom: 'mess', actors: ['a_li', 'lu_ye'] }), 1000);
    expect(o.mode).toBe('preview');
    expect(o.single.id).toBe(roomCamId('mess', 0));
    expect(ids(o)).toEqual([roomCamId('mess', 0), roomCamId('hydro', 0), BRIDGE_SHOT.id]);
    expect(o.highlightSlot).toBeNull();
    expect(o.badge).toBe(false);
  });

  it('预告：涉事者就在事件舱 → 第 2 路用事件舱 cams[1]；在廊道 → 跟随', () => {
    const a = directorStep(inp(mem0(), { stage: 'preview', eventRoom: 'medbay', actors: ['lin_zhiwan'] }), 1000);
    expect(ids(a)[1]).toBe(roomCamId('medbay', 1));
    const b = directorStep(inp(mem0(), { stage: 'preview', eventRoom: 'medbay', actors: ['lin_zhiwan'], crewRooms: { ...ROOMS_A, lin_zhiwan: null } }), 1000);
    expect(ids(b)[1]).toBe(followShotState('lin_zhiwan').id);
  });

  it('观众模式跟拍所有尚未抵达的涉事者，全员进入事件舱后切入现场', () => {
    for (const stage of ['preview', 'result'] as const) {
      const enRoute = directorStep(inp(mem0(), {
        stage, eventRoom: 'medbay', actors: ['lin_zhiwan'], approachActors: true,
        crewRooms: { ...ROOMS_A, lin_zhiwan: 'elevator' },
      }), 1000);
      expect(enRoute.single.id).toBe(followShotState('lin_zhiwan').id);

      const stillInCabin = directorStep(inp(mem0(), {
        stage, eventRoom: 'medbay', actors: ['lin_zhiwan'], approachActors: true,
        crewRooms: { ...ROOMS_A, lin_zhiwan: 'briefing' },
      }), 1000);
      expect(stillInCabin.single.id).toBe(followShotState('lin_zhiwan').id);

      const nextActor = directorStep(inp(mem0(), {
        stage, eventRoom: 'medbay', actors: ['lin_zhiwan', 'a_li'], approachActors: true,
        crewRooms: { ...ROOMS_A, lin_zhiwan: 'medbay', a_li: 'elevator' },
      }), 1000);
      expect(nextActor.single.id).toBe(followShotState('a_li').id);

      const arrived = directorStep(inp(mem0(), {
        stage, eventRoom: 'medbay', actors: ['lin_zhiwan', 'a_li'], approachActors: true,
        crewRooms: { ...ROOMS_A, lin_zhiwan: 'medbay', a_li: 'medbay' },
      }), 1000);
      expect(arrived.single.id).toBe(roomCamId('medbay', 0));
    }
  });

  it('投票中 / 缓冲 / 结算中：单视图 = 舰桥 B-11 + 角标；墙 = [事件舱, B-11（高亮）, 涉事舱]，highlightSlot = 1', () => {
    for (const stage of ['voting', 'buffer', 'resolving'] as EventStage[]) {
      const o = directorStep(inp(mem0(), { stage, eventRoom: 'mess', actors: ['a_li'] }), 1000);
      expect(o.mode).toBe('voting');
      expect(o.single.id).toBe(BRIDGE_SHOT.id);
      expect(BRIDGE_SHOT.id).toBe('CAM-B-11');
      expect(ids(o)).toEqual([roomCamId('mess', 0), 'CAM-B-11', roomCamId('hydro', 0)]);
      expect(o.highlightSlot).toBe(1);
      expect(o.badge).toBe(true);
    }
  });

  it('事件就在舰桥：投票时墙仍 3 路不重复、B-11 在第 2 路', () => {
    const o = directorStep(inp(mem0(), { stage: 'voting', eventRoom: 'bridge', actors: ['su_yan'] }), 1000);
    expect(distinct(o)).toBe(true);
    expect(o.feeds[1].id).toBe('CAM-B-11');
    expect(o.highlightSlot).toBe(1);
  });

  it('结果：单视图 = 事件舱；墙同预告；无角标', () => {
    const o = directorStep(inp(mem0(), { stage: 'result', eventRoom: 'mess', actors: ['a_li'] }), 1000);
    expect(o.mode).toBe('result');
    expect(o.single.id).toBe(roomCamId('mess', 0));
    expect(ids(o)).toEqual([roomCamId('mess', 0), roomCamId('hydro', 0), 'CAM-B-11']);
    expect(o.badge).toBe(false);
    expect(o.highlightSlot).toBeNull();
  });

  it('事件结果播放台词时切到说话者所在舱', () => {
    const o = directorStep(inp(mem0(), { stage: 'result', eventRoom: 'mess', actors: ['a_li'], speaker: 'lu_ye' }), 1000);
    expect(o.single.id).toBe(roomCamId('briefing', 0));
  });

  it('台词：单视图 = 说话者所在舱，墙第 1 路 = 说话者舱、其余保留；在廊道 / 电梯就跟随', () => {
    const o = directorStep(inp(mem0(), { speaker: 'lu_ye' }), 1000);
    expect(o.mode).toBe('dialogue');
    expect(o.single.id).toBe(roomCamId('briefing', 0));
    expect(ids(o)).toEqual([roomCamId('briefing', 0), defaultFeeds()[1].id, defaultFeeds()[2].id]);
    const f = directorStep(inp(mem0(), { speaker: 'lu_ye', crewRooms: { ...ROOMS_A, lu_ye: 'elevator' } }), 1000);
    expect(f.single.id).toBe('CAM-TRK-lu_ye');
  });

  it('事件优先于台词', () => {
    const o = directorStep(inp(mem0(), { stage: 'voting', eventRoom: 'mess', speaker: 'lu_ye' }), 1000);
    expect(o.mode).toBe('voting');
  });

  it('手动覆盖 > 事件：保持 hold_ms，过期回到自动；clearManual（cmd auto）立即解除', () => {
    const dome = roomShotState('gym', 0);
    const m = setManual(mem0(), dome, 1000, 20000);
    const a = directorStep(inp(m, { stage: 'voting', eventRoom: 'mess' }), 1000);
    expect(a.mode).toBe('manual');
    expect(a.single.id).toBe(dome.id);
    expect(a.feeds[0].id).toBe(dome.id);
    expect(distinct(a)).toBe(true);
    const b = directorStep(inp(a.mem, { stage: 'voting', eventRoom: 'mess' }), 20999);
    expect(b.mode).toBe('manual');
    const c = directorStep(inp(b.mem, { stage: 'voting', eventRoom: 'mess' }), 21000);
    expect(c.mode).toBe('voting');
    expect(c.single.id).toBe('CAM-B-11');
    const d = directorStep(inp(clearManual(setManual(c.mem, dome, 22000)), { stage: 'voting', eventRoom: 'mess' }), 22000);
    expect(d.mode).toBe('voting');
  });

  it('手动覆盖默认 20 s，可指定墙的某一路', () => {
    const m = setManual(mem0(), deckShotState('C'), 0, 0, 2);
    expect(m.manual!.until).toBe(DIRECTOR.manualHoldMs);
    const o = directorStep(inp(m), 0);
    expect(o.feeds[2].id).toBe('CAM-C-00');
  });
});

describe('最短保持 4 s', () => {
  it('切镜后 4 s 内不再切单视图与墙的同一路；手动覆盖不受限', () => {
    let o = directorStep(inp(mem0(), { speaker: 'lu_ye' }), 1000);
    expect(o.single.id).toBe(roomCamId('briefing', 0));
    o = directorStep(inp(o.mem, { stage: 'preview', eventRoom: 'mess', actors: ['a_li'] }), 2000);
    expect(o.single.id).toBe(roomCamId('briefing', 0));
    expect(o.feeds[0].id).toBe(roomCamId('briefing', 0));
    o = directorStep(inp(o.mem, { stage: 'preview', eventRoom: 'mess', actors: ['a_li'] }), 4999);
    expect(o.single.id).toBe(roomCamId('briefing', 0));
    o = directorStep(inp(o.mem, { stage: 'preview', eventRoom: 'mess', actors: ['a_li'] }), 5000);
    expect(o.single.id).toBe(roomCamId('mess', 0));
    expect(ids(o)).toEqual([roomCamId('mess', 0), roomCamId('hydro', 0), 'CAM-B-11']);
    o = directorStep(inp(setManual(o.mem, roomShotState('gym', 0), 5500)), 5500);
    expect(o.single.id).toBe(roomCamId('gym', 0));
  });

  it('保持中的一路与新机位重复时，新机位让位（墙始终不重复）', () => {
    // 第 0 路刚换成舰桥 B-11，随后投票要把 B-11 放第 1 路：第 0 路仍在保持期
    let o = directorStep(inp(setManual(mem0(), BRIDGE_SHOT, 0, 1000)), 0);
    expect(o.feeds[0].id).toBe('CAM-B-11');
    o = directorStep(inp(o.mem, { stage: 'voting', eventRoom: 'mess', actors: ['a_li'] }), 1500);
    expect(distinct(o)).toBe(true);
    expect(o.feeds[0].id).toBe('CAM-B-11');
    expect(o.highlightSlot).toBe(0);
  });

  it('syncActual：外部改了机位 → 以实际为准并重新计时', () => {
    const m = syncActual(mem0(0), roomShotState('bridge', 0), defaultFeeds(), 10000);
    expect(m.single.id).toBe(roomCamId('bridge', 0));
    expect(m.singleAt).toBe(10000);
    const o = directorStep(inp(m, { speaker: 'lu_ye' }), 12000);
    expect(o.single.id).toBe(roomCamId('bridge', 0));
  });
});

describe('空闲轮换', () => {
  it('有人舱按人数降序、id 字母序', () => {
    expect(occupiedRooms(ROOMS_A)).toEqual(['hydro', 'bridge', 'briefing', 'engine_control', 'medbay']);
    expect(occupiedRooms({ a_li: 'elevator', lu_ye: null })).toEqual([]);
  });

  it('每 12 s 一格：[全景, A 层, 有人舱#1, B 层, 有人舱#2, C 层, 有人舱#3]，下一圈有人舱指针前进', () => {
    let o = directorStep(inp(mem0(0)), 0);
    const seen: string[] = [o.single.id];
    for (let i = 1; i <= 9; i++) {
      o = directorStep(inp(o.mem), i * DIRECTOR.idleStepMs - 1);
      expect(o.single.id).toBe(seen[i - 1]);
      o = directorStep(inp(o.mem), i * DIRECTOR.idleStepMs);
      seen.push(o.single.id);
    }
    expect(seen).toEqual([
      'CAM-SEC-01', 'CAM-A-00', roomCamId('hydro', 0), 'CAM-B-00', roomCamId('bridge', 0), 'CAM-C-00', roomCamId('briefing', 0),
      'CAM-SEC-01', 'CAM-A-00', roomCamId('engine_control', 0),
    ]);
  });

  it('墙：第 1 路在 [全景, A, B, C] 间轮换，第 2 / 3 路在有人舱里轮换且不重复', () => {
    let o = directorStep(inp(mem0(0)), 0);
    const lead: string[] = [];
    for (let i = 0; i < 6; i++) {
      if (i > 0) o = directorStep(inp(o.mem), i * DIRECTOR.idleStepMs);
      lead.push(o.feeds[0].id);
      expect(distinct(o)).toBe(true);
      expect(['hydro', 'bridge', 'engine_control', 'medbay', 'briefing'].map((r) => roomCamId(r as RoomId, 0))).toEqual(expect.arrayContaining([o.feeds[1].id, o.feeds[2].id]));
    }
    expect(lead).toEqual(['CAM-SEC-01', 'CAM-A-00', 'CAM-B-00', 'CAM-C-00', 'CAM-SEC-01', 'CAM-A-00']);
  });

  it('离开空闲再回来：从当前格重新计时，不立即前进', () => {
    let o = directorStep(inp(mem0(0)), 0);
    o = directorStep(inp(o.mem, { speaker: 'lu_ye' }), 11000);
    o = directorStep(inp(o.mem), 30000);
    expect(o.mem.idleIndex).toBe(0);
    expect(o.mode).toBe('idle');
  });

  it('同一格内船员走动不换舱：有人舱排序在进入该格时定下，下一格才按新位置（FEAT-006 接缝修复）', () => {
    let o = directorStep(inp(mem0(0)), 0);
    o = directorStep(inp(o.mem), 12000);
    o = directorStep(inp(o.mem), 24000); // 第 3 格：有人舱#1 = hydro
    expect(o.single.id).toBe(roomCamId('hydro', 0));
    const wall = ids(o);
    // 阿荔、陈默离开水培舱：本格保持到 36 s 不换
    const moved: CrewRooms = { ...ROOMS_A, a_li: 'mess', chen_mo: 'mess' };
    for (const t of [28000, 32000, 35999]) {
      o = directorStep(inp(o.mem, { crewRooms: moved }), t);
      expect(o.single.id).toBe(roomCamId('hydro', 0));
      expect(ids(o)).toEqual(wall);
    }
    o = directorStep(inp(o.mem, { crewRooms: moved }), 36000);
    expect(o.single.id).toBe('CAM-B-00');
    expect(o.mem.idleOcc?.[0]).toBe('mess');
  });

  it('没人在舱里：有人舱格退回全景，墙用默认舱且不重复', () => {
    const rooms: CrewRooms = { a_li: null, lu_ye: 'elevator' };
    let o = directorStep(inp(mem0(0), { crewRooms: rooms }), 0);
    o = directorStep(inp(o.mem, { crewRooms: rooms }), 12000);
    o = directorStep(inp(o.mem, { crewRooms: rooms }), 24000);
    expect(o.single.id).toBe('CAM-SEC-01');
    expect(distinct(o)).toBe(true);
  });
});

describe('墙 3 路互不重复（随机状态）', () => {
  it('500 步随机事件 / 台词 / 手动序列', () => {
    const rooms: RoomId[] = ['mess', 'bridge', 'hydro', 'medbay', 'cold_store', 'engine_control', 'vault', 'cabin_lu'];
    const crew: CrewId[] = ['zhou_shenxing', 'lin_zhiwan', 'su_yan', 'a_li', 'chen_mo', 'lu_ye'];
    const stages: (EventStage | null)[] = [null, 'preview', 'voting', 'buffer', 'result'];
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    let mem = mem0(0);
    for (let i = 1; i <= 500; i++) {
      const crewRooms: CrewRooms = Object.fromEntries(crew.map((c) => [c, rnd() < 0.2 ? null : pick(rooms)]));
      if (rnd() < 0.05) mem = setManual(mem, roomShotState(pick(rooms), 0), i * 900, 3000, pick([0, 1, 2] as const));
      const o = directorStep(inp(mem, { stage: pick(stages), eventRoom: pick(rooms), actors: [pick(crew)], speaker: rnd() < 0.3 ? pick(crew) : null, crewRooms }), i * 900);
      expect(distinct(o)).toBe(true);
      mem = o.mem;
    }
  });
});

describe('director 指令 ↔ 机位', () => {
  it('shotFromDirector / shotToDirector 往返', () => {
    expect(shotFromDirector({ cmd: 'auto' })).toBeNull();
    expect(shotFromDirector({ cmd: 'focus_room', room: 'mess', cam_index: 1 })!.id).toBe(roomCamId('mess', 1));
    expect(shotFromDirector({ cmd: 'follow', crew: 'a_li' })!.id).toBe('CAM-TRK-a_li');
    expect(shotFromDirector({ cmd: 'deck', deck: 'B' })!.id).toBe('CAM-B-00');
    expect(shotFromDirector({ cmd: 'cutaway' })!.id).toBe('CAM-SEC-01');
    for (const s of [roomShotState('bridge', 2), followShotState('lu_ye'), deckShotState('A'), CUTAWAY_SHOT]) {
      expect(shotFromDirector(shotToDirector(s)!)!.id).toBe(s.id);
    }
  });
});
