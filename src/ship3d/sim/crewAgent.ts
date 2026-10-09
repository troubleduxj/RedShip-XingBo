/* ============================================================
   船员行为状态机
   idle → walking → [跨层] waitingElevator → boarding → riding → exiting → walking → idle
   跨层流程严格为：门—廊道寻路到本层候梯位 → 呼梯 → 门开后走入轿厢站位 → 随轿厢运行
                  → 到层开门后走出到门线 → 层内寻路到目标锚点。
   候梯位 / 轿厢站位按船员序号固定分配（WAIT_SLOTS / RIDE_SLOTS）：
   - 候梯：门线 → WAIT_SLOTS[deck][i]（A / C 候梯排就在门线上）。
   - 上梯：(ride.x, WAIT_Z) → (ride.x, ride.z)；后排（i < 3）先上，前排延迟 boardStagger。
   - 出梯：(ride.x, DOOR_LINE_Z)；前排先走，后排延迟 boardStagger。
   呼梯被拒（如目标为封锁层）时回到 idle，短暂驻留后由调度器重新选目标。
   ============================================================ */
import { CREW_BODY } from '../crew.config';
import { DOOR_LINE_Z, ELEVATOR, RIDE_SLOTS, ROOMS, WAIT_SLOTS, WAIT_Z, deckFloorY, type CrewId, type DeckId, type RoomId, type ViewDeck } from '../ship.config';
import type { Elevator } from './elevator';
import { anchorWorldPos, dist, p3, planWalk, type P3 } from './navigation';

export type AgentState = 'idle' | 'walking' | 'waitingElevator' | 'boarding' | 'riding' | 'exiting';

/** update 的结果：到达目标锚点 / 呼梯失败放弃本次行程 / 无事件 */
export type AgentUpdateResult = 'arrived' | 'aborted' | null;

export interface AgentTarget {
  room: RoomId;
  anchor: string;
  deck: DeckId;
  pos: P3;
}

export class CrewAgent {
  readonly id: CrewId;
  /** 在 CREW 中的序号，决定候梯位与轿厢站位 */
  readonly index: number;
  pos: P3;
  heading = 0;
  state: AgentState = 'idle';
  deck: DeckId;
  /** 当前（或最近一次到达的）锚点 */
  room: RoomId;
  anchor: string;
  target: AgentTarget | null = null;
  dwell: number;
  /** 本帧是否在移动（渲染端用于行走摆动） */
  moving = false;
  /** 已完成的移动次数 */
  trips = 0;
  private path: P3[] = [];
  private walkPhase: 'toStop' | 'final' = 'final';
  /** 上下梯错峰的剩余等待 s */
  private delay = 0;
  private onState?: (a: CrewAgent, prev: AgentState) => void;

  constructor(id: CrewId, index: number, room: RoomId, anchor: string, dwell: number, onState?: (a: CrewAgent, prev: AgentState) => void) {
    this.id = id;
    this.index = index;
    this.room = room;
    this.anchor = anchor;
    this.deck = ROOMS[room].deck;
    this.pos = anchorWorldPos(room, anchor);
    this.dwell = dwell;
    this.onState = onState;
  }

  private setState(s: AgentState) {
    if (s === this.state) return;
    const prev = this.state;
    this.state = s;
    this.onState?.(this, prev);
  }

  /** 前排乘梯（后上先下） */
  private get frontRow(): boolean {
    return this.index >= 3;
  }

  /** 本层候梯位（世界坐标） */
  waitSlot(deck: DeckId): P3 {
    const s = WAIT_SLOTS[deck as ViewDeck][this.index];
    return p3(s[0], s[1], s[2]);
  }

  /** 轿厢内站位（世界 x / z） */
  rideSlot(): { x: number; z: number } {
    const r = RIDE_SLOTS[this.index];
    return { x: r[0], z: r[2] };
  }

  /** 由调度器调用：出发去目标锚点 */
  startTrip(target: AgentTarget) {
    this.target = target;
    if (target.deck === this.deck) {
      this.path = planWalk(this.pos, target.pos, this.deck);
      this.walkPhase = 'final';
    } else {
      this.path = planWalk(this.pos, this.waitSlot(this.deck), this.deck);
      this.walkPhase = 'toStop';
    }
    this.setState('walking');
  }

  /** 沿路径前进，返回是否走完 */
  private advance(dt: number): boolean {
    let budget = CREW_BODY.walkSpeed * dt;
    while (budget > 0 && this.path.length) {
      const next = this.path[0];
      const d = dist(this.pos, next);
      if (d > 1e-6) this.heading = Math.atan2(next.x - this.pos.x, next.z - this.pos.z);
      if (d <= budget) {
        this.pos = p3(next.x, next.y, next.z);
        budget -= d;
        this.path.shift();
      } else {
        const k = budget / d;
        this.pos = p3(this.pos.x + (next.x - this.pos.x) * k, this.pos.y + (next.y - this.pos.y) * k, this.pos.z + (next.z - this.pos.z) * k);
        budget = 0;
      }
    }
    this.moving = true;
    return this.path.length === 0;
  }

  /** 每帧推进；'arrived' 表示到达目标锚点，'aborted' 表示呼梯被拒、已回到 idle */
  update(dt: number, elevator: Elevator): AgentUpdateResult {
    this.moving = false;
    switch (this.state) {
      case 'idle':
        this.dwell -= dt;
        return null;
      case 'walking': {
        if (!this.advance(dt)) return null;
        if (this.walkPhase === 'toStop') {
          if (!elevator.request(this.id, this.deck, this.target!.deck)) {
            // 呼梯失败：放弃本次行程，原地短暂驻留（1–2 s，按序号与行程数错开）
            this.target = null;
            this.path = [];
            this.walkPhase = 'final';
            this.dwell = 1 + ((this.index * 0.37 + this.trips * 0.61) % 1);
            this.setState('idle');
            return 'aborted';
          }
          this.setState('waitingElevator');
          return null;
        }
        this.room = this.target!.room;
        this.anchor = this.target!.anchor;
        this.target = null;
        this.trips++;
        this.setState('idle');
        return 'arrived';
      }
      case 'waitingElevator': {
        if (elevator.reserve(this.id)) {
          const y = deckFloorY(this.deck);
          const r = this.rideSlot();
          const pts = [p3(r.x, y, WAIT_Z[this.deck as ViewDeck]), p3(r.x, y, r.z)];
          this.path = pts.filter((p) => dist(p, this.pos) > 1e-6);
          this.delay = this.frontRow ? ELEVATOR.boardStagger : 0;
          this.setState('boarding');
        }
        return null;
      }
      case 'boarding': {
        if (this.delay > 0) {
          this.delay -= dt;
          return null;
        }
        if (!this.advance(dt)) return null;
        elevator.board(this.id);
        this.heading = 0;
        this.setState('riding');
        return null;
      }
      case 'riding': {
        const r = this.rideSlot();
        this.pos = p3(r.x, elevator.y, r.z);
        this.heading = 0;
        if (elevator.isArrived(this.id)) {
          this.deck = this.target!.deck;
          this.pos = p3(r.x, deckFloorY(this.deck), r.z);
          this.path = [p3(r.x, this.pos.y, DOOR_LINE_Z[this.deck as ViewDeck])];
          this.delay = this.frontRow ? 0 : ELEVATOR.boardStagger;
          this.setState('exiting');
        }
        return null;
      }
      case 'exiting': {
        if (this.delay > 0) {
          this.delay -= dt;
          return null;
        }
        if (!this.advance(dt)) return null;
        elevator.release(this.id);
        this.path = planWalk(this.pos, this.target!.pos, this.deck);
        this.walkPhase = 'final';
        this.setState('walking');
        return null;
      }
    }
  }
}
