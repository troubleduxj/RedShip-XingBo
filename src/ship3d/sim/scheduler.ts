/* ============================================================
   演示调度器 + 世界容器（纯 TS，不依赖 React / three）
   每名船员驻留到期后按 CREW_BODY.pools 加权抽一个池：主场 / 公共舱 / 自己的居住舱；
   池内候选全部经 canEnter 过滤（别人的居住舱、sealed 舱永不入选，armory 只有 lu_ye），
   再按近层偏好加权（CREW_BODY.nearBias）抽舱室，减轻单轿厢负载。锚点有占用表。
   抽中的池没有空锚点时，按剩余权重依次退到其它池。
   ============================================================ */
import { CABIN_OF, CREW, CREW_BODY, CREW_SPAWN, PUBLIC_ROOMS } from '../crew.config';
import { DECK_ORDER, ROOMS, canEnter, deckAtY, type CrewId, type DeckId, type RoomId } from '../ship.config';
import { CrewAgent, type AgentState, type AgentTarget } from './crewAgent';
import { Elevator, type ElevatorDir } from './elevator';
import { anchorWorldPos, findRoomAt, type P3 } from './navigation';
import { mulberry32, pick, randRange } from './rng';

export interface CrewSnapshot {
  id: CrewId;
  deck: DeckId;
  /** 所在舱室；在电梯里为 'elevator'，在廊道 / 候梯排为 null */
  room: RoomId | 'elevator' | null;
  state: AgentState;
  targetDeck: DeckId | null;
  /** 脚底世界坐标（ShipMap 画点用） */
  pos: { x: number; y: number; z: number };
}

export interface WorldEvent {
  t: number;
  crew: CrewId;
  text: string;
}

export interface WorldSnapshot {
  t: number;
  crew: Record<CrewId, CrewSnapshot>;
  elevator: { y: number; phase: string; targetDeck: DeckId | null; passengers: CrewId[]; load: number; dir: ElevatorDir | null };
  events: WorldEvent[];
}

const MAX_EVENTS = 40;

export class ShipWorld {
  readonly elevator = new Elevator('C');
  readonly crew: CrewAgent[];
  readonly byId: Record<CrewId, CrewAgent>;
  time = 0;
  events: WorldEvent[] = [];
  /** 锚点占用：`${room}/${anchor}` → crewId */
  private occupied = new Map<string, CrewId>();
  private rng: () => number;

  constructor(seed = 1) {
    this.rng = mulberry32(seed);
    this.crew = CREW.map((c, i) => {
      const sp = CREW_SPAWN[c.id];
      const a = new CrewAgent(c.id, i, sp.room, sp.anchor, randRange(this.rng, CREW_BODY.firstDwell), (ag, prev) => this.onState(ag, prev));
      this.occupied.set(`${sp.room}/${sp.anchor}`, c.id);
      return a;
    });
    this.byId = Object.fromEntries(this.crew.map((a) => [a.id, a])) as Record<CrewId, CrewAgent>;
  }

  private log(crew: CrewId, text: string) {
    this.events.push({ t: this.time, crew, text });
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  private onState(a: CrewAgent, prev: AgentState) {
    if (a.state === 'waitingElevator') this.log(a.id, `候梯 ${a.deck} → ${a.target?.deck}`);
    else if (a.state === 'riding') this.log(a.id, `乘梯 ${a.deck} → ${a.target?.deck} · 轿厢 ${this.elevator.passengers().length} 人`);
    else if (a.state === 'exiting') this.log(a.id, `出梯 ${a.deck}`);
    else if (a.state === 'idle' && prev === 'walking') this.log(a.id, `到达 ${ROOMS[a.room].zh}`);
  }

  /** 为船员挑选下一个目标锚点；无可用锚点时返回 null */
  /** 舱室内可去的空锚点（未被他人占用、不是当前所在锚点） */
  private freeAnchors(a: CrewAgent, roomId: RoomId): string[] {
    return ROOMS[roomId].anchors
      .filter((an) => {
        const who = this.occupied.get(`${roomId}/${an.id}`);
        if (who && who !== a.id) return false;
        return !(roomId === a.room && an.id === a.anchor);
      })
      .map((an) => an.id);
  }

  /** 为船员挑选下一个目标锚点；无可用锚点时返回 null */
  private chooseTarget(a: CrewAgent): { room: RoomId; anchor: string } | null {
    const def = CREW[a.index];
    const w = CREW_BODY.pools;
    const pools: { w: number; rooms: RoomId[] }[] = [
      { w: w.home, rooms: def.homeRooms },
      { w: w.public, rooms: PUBLIC_ROOMS },
      { w: w.cabin, rooms: [CABIN_OF[a.id]] },
    ];
    // 按权重无放回抽取池的顺序
    while (pools.length) {
      let u = this.rng() * pools.reduce((s, p) => s + p.w, 0);
      let i = 0;
      while (i < pools.length - 1 && (u -= pools[i].w) >= 0) i++;
      const [pool] = pools.splice(i, 1);
      const rooms = pool.rooms.filter((r) => canEnter(a.id, r) && this.freeAnchors(a, r).length > 0);
      if (!rooms.length) continue;
      const roomId = this.pickNear(rooms, a.deck);
      return { room: roomId, anchor: pick(this.rng, this.freeAnchors(a, roomId)) };
    }
    return null;
  }

  /** 锚点当前占用者 */
  occupantOf(room: RoomId, anchor: string): CrewId | undefined {
    return this.occupied.get(`${room}/${anchor}`);
  }

  private release(key: string, id: CrewId) {
    if (this.occupied.get(key) === id) this.occupied.delete(key);
  }

  /** 派船员前往目标：释放原锚点、占用目标锚点并出发 */
  sendTo(a: CrewAgent, t: AgentTarget) {
    this.release(`${a.room}/${a.anchor}`, a.id);
    this.occupied.set(`${t.room}/${t.anchor}`, a.id);
    a.startTrip(t);
    this.log(a.id, `出发 → ${t.deck} ${ROOMS[t.room].zh}`);
  }

  /** 按近层偏好加权抽取舱室：权重 = 1 / (1 + nearBias · 相隔甲板数) */
  private pickNear(rooms: RoomId[], deck: DeckId): RoomId {
    const at = DECK_ORDER.indexOf(deck);
    const w = rooms.map((r) => 1 / (1 + CREW_BODY.nearBias * Math.abs(DECK_ORDER.indexOf(ROOMS[r].deck) - at)));
    let u = this.rng() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < rooms.length; i++) {
      u -= w[i];
      if (u < 0) return rooms[i];
    }
    return rooms[rooms.length - 1];
  }

  update(dt: number) {
    this.time += dt;
    this.elevator.update(dt);
    for (const a of this.crew) {
      if (a.state === 'idle' && a.dwell <= 0) {
        const t = this.chooseTarget(a);
        if (!t) {
          a.dwell = randRange(this.rng, CREW_BODY.dwell) * 0.3;
          continue;
        }
        this.sendTo(a, { room: t.room, anchor: t.anchor, deck: ROOMS[t.room].deck, pos: anchorWorldPos(t.room, t.anchor) });
      }
      const target = a.target;
      const res = a.update(dt, this.elevator);
      if (res === 'arrived') a.dwell = randRange(this.rng, CREW_BODY.dwell);
      else if (res === 'aborted' && target) {
        this.release(`${target.room}/${target.anchor}`, a.id);
        this.log(a.id, `呼梯被拒，放弃前往 ${target.deck}`);
      }
    }
  }

  /** 原地驻留（P4：播信物动作时不被派走）：只对 idle 船员生效，dwell = max(dwell, seconds)；返回是否生效 */
  holdCrew(id: CrewId, seconds: number): boolean {
    const a = this.byId[id];
    if (a.state !== 'idle') return false;
    a.dwell = Math.max(a.dwell, seconds);
    return true;
  }

  /** 船员当前所在舱室 */
  roomOf(a: CrewAgent): RoomId | 'elevator' | null {
    if (a.state === 'riding') return 'elevator';
    return findRoomAt(a.deck, a.pos.x, a.pos.z);
  }

  /** 渲染端读取的实时位置 */
  positionOf(id: CrewId): P3 {
    return this.byId[id].pos;
  }

  getSnapshot(): WorldSnapshot {
    const crew = {} as Record<CrewId, CrewSnapshot>;
    for (const a of this.crew) {
      const deck = a.state === 'riding' ? deckAtY(a.pos.y + 0.01) : a.deck;
      crew[a.id] = { id: a.id, deck, room: this.roomOf(a), state: a.state, targetDeck: a.target?.deck ?? null, pos: { ...a.pos } };
    }
    return {
      t: this.time,
      crew,
      elevator: {
        y: this.elevator.y,
        phase: this.elevator.phase,
        targetDeck: this.elevator.targetDeck,
        passengers: this.elevator.passengers(),
        load: this.elevator.load,
        dir: this.elevator.dir,
      },
      events: this.events.slice(-12),
    };
  }
}
