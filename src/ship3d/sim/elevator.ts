/* ============================================================
   中央电梯：单轿厢「集选控制」（collective control），同向拼梯，容量 ELEVATOR.capacity
   - 目标：沿当前方向最近的「有乘客到站」或「有同向候梯且未满载」楼层；
     前方没有时，空载则去前方最远的反向呼叫，否则反向；全无请求则 idle。
   - 运行中出现顺路的新停靠点，且剩余距离 ≥ v²/(2a)（来得及制动）时改停该层。
   - 到站先下后上：isArrived 只对本层下客者为真；全部 release 后 isBoardable 才对
     本层同向（空载时任意方向，取最早呼叫的方向）、未超载的候梯者为真。
   - 关门：下客完成、上客完成（或超过 boardTimeout 的候梯者被剔除，保留请求），再停留 dwell。
   - 封锁层、同层、重复请求一律拒绝；V（火种库）登记为 locked，轿厢不会下去。
   P3：只换坐标来源（A / B / C 三层，deckFloorY 来自新 DECKS），集选逻辑不变。
   上梯握手：isBoardable → reserve（开始走向轿厢，占用容量，门不会关）→ board（站到位）。
   ============================================================ */
import { ELEVATOR, deckFloorY, isDeckLocked, type CrewId, type DeckId } from '../ship.config';

export type ElevatorPhase = 'idle' | 'moving' | 'doorsOpen' | 'closing';
export type ElevatorDir = 'up' | 'down';
/** waiting 候梯；boarding 已获准、正走向轿厢；onboard 在轿厢内 */
export type RequestState = 'waiting' | 'boarding' | 'onboard';

export interface ElevatorRequest {
  from: DeckId;
  to: DeckId;
  state: RequestState;
}

interface Req extends ElevatorRequest {
  crewId: CrewId;
  dir: ElevatorDir;
  seq: number;
}

const EPS = 1e-4;

function dirOf(from: DeckId, to: DeckId): ElevatorDir {
  return deckFloorY(to) > deckFloorY(from) ? 'up' : 'down';
}

function opposite(d: ElevatorDir): ElevatorDir {
  return d === 'up' ? 'down' : 'up';
}

function sgn(d: ElevatorDir): number {
  return d === 'up' ? 1 : -1;
}

export class Elevator {
  /** 轿厢底面世界 y */
  y: number;
  /** 当前竖直速度（带符号） */
  v = 0;
  phase: ElevatorPhase = 'idle';
  /** 门开合 0..1 */
  door = 0;
  /** 运行 / 服务方向；无请求时为 null */
  dir: ElevatorDir | null = null;
  /** 运行中的目标停靠层；开门时为所在层 */
  stopDeck: DeckId | null = null;
  readonly capacity: number;
  readonly requests = new Map<CrewId, Req>();
  /** 到达 stopDeck 后的服务方向 */
  private arriveDir: ElevatorDir | null = null;
  private seq = 0;
  private boardTimer = 0;
  private dwellTimer = 0;
  /** 本次开门被剔除的候梯者（关门后恢复） */
  private kicked = new Set<CrewId>();

  constructor(startDeck: DeckId = 'C', capacity: number = ELEVATOR.capacity) {
    this.y = deckFloorY(startDeck);
    this.capacity = capacity;
  }

  /** 占用容量的人数（boarding + onboard） */
  get load(): number {
    let n = 0;
    for (const r of this.requests.values()) if (r.state !== 'waiting') n++;
    return n;
  }

  /** 轿厢内乘客 */
  passengers(): CrewId[] {
    return [...this.requests.values()].filter((r) => r.state === 'onboard').map((r) => r.crewId);
  }

  /** 运行目标 / 所在停靠层（用于 UI）；idle 时为 null */
  get targetDeck(): DeckId | null {
    return this.phase === 'idle' ? null : this.stopDeck;
  }

  /** 发起请求；封锁层、同层或重复请求返回 false */
  request(crewId: CrewId, from: DeckId, to: DeckId): boolean {
    if (from === to || isDeckLocked(from) || isDeckLocked(to) || this.requests.has(crewId)) return false;
    this.requests.set(crewId, { crewId, from, to, state: 'waiting', dir: dirOf(from, to), seq: this.seq++ });
    return true;
  }

  private atStop(): boolean {
    return this.phase === 'doorsOpen' && this.door > 0.95 && this.stopDeck !== null;
  }

  private exitsDone(): boolean {
    for (const r of this.requests.values()) if (r.state === 'onboard' && r.to === this.stopDeck) return false;
    return true;
  }

  /** 本层可上梯的候梯者（按呼叫先后，截到剩余容量） */
  private boardQueue(): Req[] {
    if (!this.stopDeck || !this.dir) return [];
    const free = this.capacity - this.load;
    if (free <= 0) return [];
    return [...this.requests.values()]
      .filter((r) => r.state === 'waiting' && r.from === this.stopDeck && r.dir === this.dir && !this.kicked.has(r.crewId))
      .sort((a, b) => a.seq - b.seq)
      .slice(0, free);
  }

  /** 门已全开、本层下客完毕、同向且未超载 */
  isBoardable(crewId: CrewId): boolean {
    const r = this.requests.get(crewId);
    if (!r || r.state !== 'waiting' || !this.atStop() || !this.exitsDone()) return false;
    return this.boardQueue().includes(r);
  }

  /** 开始上梯：占用容量，门在其 board 之前不会关闭。返回是否获准 */
  reserve(crewId: CrewId): boolean {
    if (!this.isBoardable(crewId)) return false;
    this.requests.get(crewId)!.state = 'boarding';
    this.boardTimer = 0;
    return true;
  }

  /** 已站到轿厢内（未 reserve 时若可上梯则直接上梯） */
  board(crewId: CrewId): void {
    const r = this.requests.get(crewId);
    if (!r) return;
    if (r.state === 'waiting' && !this.reserve(crewId)) return;
    if (r.state === 'boarding') {
      r.state = 'onboard';
      this.boardTimer = 0;
      this.dwellTimer = 0;
    }
  }

  /** 已到目标层且门全开 */
  isArrived(crewId: CrewId): boolean {
    const r = this.requests.get(crewId);
    return !!r && r.state === 'onboard' && r.to === this.stopDeck && this.atStop();
  }

  /** 已走出轿厢 */
  release(crewId: CrewId): void {
    const r = this.requests.get(crewId);
    if (r && r.state === 'onboard' && r.to === this.stopDeck && this.phase === 'doorsOpen') {
      this.requests.delete(crewId);
      this.dwellTimer = 0;
    }
  }

  /** 沿 d 方向、距 fromY 不小于 minDist 的最近停靠层（到站下客 / 同向未满载上客） */
  private nearestStop(d: ElevatorDir, minDist: number): DeckId | null {
    const full = this.load >= this.capacity;
    let best: DeckId | null = null;
    let bestDist = Infinity;
    for (const r of this.requests.values()) {
      let deck: DeckId | null = null;
      if (r.state === 'onboard') deck = r.to;
      else if (r.state === 'waiting' && r.dir === d && !full) deck = r.from;
      if (!deck) continue;
      const dist = (deckFloorY(deck) - this.y) * sgn(d);
      if (dist > EPS && dist >= minDist - EPS && dist < bestDist) {
        best = deck;
        bestDist = dist;
      }
    }
    return best;
  }

  /** 沿 d 方向前方最远的候梯者（空载时去接反向呼叫） */
  private furthestWaiting(d: ElevatorDir): Req | null {
    let best: Req | null = null;
    let bestDist = EPS;
    for (const r of this.requests.values()) {
      if (r.state !== 'waiting') continue;
      const dist = (deckFloorY(r.from) - this.y) * sgn(d);
      if (dist > bestDist) {
        best = r;
        bestDist = dist;
      }
    }
    return best;
  }

  /** d 方向前方是否有候梯者 */
  private waitingAhead(d: ElevatorDir): boolean {
    return this.furthestWaiting(d) !== null;
  }

  /** 下一停靠点与到站后的服务方向；无请求返回 null */
  private plan(): { deck: DeckId; dir: ElevatorDir } | null {
    if (this.requests.size === 0) return null;
    let d = this.dir;
    if (!d) {
      let oldest: Req | null = null;
      for (const r of this.requests.values()) if (r.state === 'waiting' && (!oldest || r.seq < oldest.seq)) oldest = r;
      if (!oldest) return null;
      const dy = deckFloorY(oldest.from) - this.y;
      if (Math.abs(dy) < EPS) return { deck: oldest.from, dir: oldest.dir };
      d = dy > 0 ? 'up' : 'down';
    }
    for (const dd of [d, opposite(d)]) {
      const s = this.nearestStop(dd, 0);
      if (s) return { deck: s, dir: dd };
      if (this.load === 0) {
        const f = this.furthestWaiting(dd);
        if (f) return { deck: f.from, dir: opposite(dd) };
      }
    }
    // 只剩本层的候梯者（例如上次被剔除）：原地重新开门
    for (const r of [...this.requests.values()].sort((a, b) => a.seq - b.seq)) {
      if (r.state === 'waiting' && Math.abs(deckFloorY(r.from) - this.y) < EPS) return { deck: r.from, dir: r.dir };
    }
    return null;
  }

  private go(p: { deck: DeckId; dir: ElevatorDir }) {
    this.stopDeck = p.deck;
    this.arriveDir = p.dir;
    const dy = deckFloorY(p.deck) - this.y;
    if (Math.abs(dy) < EPS) this.arrive();
    else {
      this.dir = dy > 0 ? 'up' : 'down';
      this.phase = 'moving';
    }
  }

  private arrive() {
    this.y = deckFloorY(this.stopDeck!);
    this.v = 0;
    this.dir = this.arriveDir;
    this.phase = 'doorsOpen';
    this.boardTimer = 0;
    this.dwellTimer = 0;
  }

  private settle() {
    const p = this.plan();
    if (p) this.go(p);
    else {
      this.phase = 'idle';
      this.dir = null;
      this.stopDeck = null;
    }
  }

  update(dt: number): void {
    // 门动画
    const doorTarget = this.phase === 'doorsOpen' ? 1 : 0;
    const step = ELEVATOR.doorRate * dt;
    this.door = doorTarget > this.door ? Math.min(doorTarget, this.door + step) : Math.max(doorTarget, this.door - step);

    switch (this.phase) {
      case 'idle':
        this.settle();
        break;
      case 'moving': {
        // 顺路改停：更近、同向、来得及制动的停靠点
        const travel = this.dir!;
        const brake = (this.v * this.v) / (2 * ELEVATOR.accel);
        const near = this.nearestStop(travel, brake);
        const curDist = (deckFloorY(this.stopDeck!) - this.y) * sgn(travel);
        if (near && (deckFloorY(near) - this.y) * sgn(travel) < curDist - EPS) {
          this.stopDeck = near;
          this.arriveDir = travel;
        }
        const ty = deckFloorY(this.stopDeck!);
        const remain = Math.abs(ty - this.y);
        if (remain < EPS) {
          this.arrive();
          break;
        }
        // 梯形速度曲线：加速、匀速、按剩余距离减速
        const speed = Math.min(Math.abs(this.v) + ELEVATOR.accel * dt, ELEVATOR.speed, Math.sqrt(2 * ELEVATOR.accel * remain) + ELEVATOR.accel * dt);
        const move = Math.min(speed * dt, remain);
        this.y += sgn(travel) * move;
        this.v = sgn(travel) * Math.min(speed, ELEVATOR.speed);
        if (move >= remain - 1e-9) this.arrive();
        break;
      }
      case 'doorsOpen': {
        if (this.door < 0.95) break;
        if (!this.exitsDone()) {
          this.boardTimer = 0;
          this.dwellTimer = 0;
          break;
        }
        // 空载时：本层没有同向候梯者、且当前方向前方也没有呼叫，才改为本层最早呼叫者的方向
        // （前方仍有呼叫时先去服务，避免前方候梯者被反复插队而饿死）
        if (this.load === 0 && this.dir && !this.waitingAhead(this.dir)) {
          const here = [...this.requests.values()]
            .filter((r) => r.state === 'waiting' && r.from === this.stopDeck && !this.kicked.has(r.crewId))
            .sort((a, b) => a.seq - b.seq);
          if (here.length && !here.some((r) => r.dir === this.dir)) this.dir = here[0].dir;
        }
        let boarding = false;
        for (const r of this.requests.values()) if (r.state === 'boarding') boarding = true;
        const queue = this.boardQueue();
        this.boardTimer += dt;
        if (queue.length && !boarding && this.boardTimer >= ELEVATOR.boardTimeout) {
          for (const r of queue) this.kicked.add(r.crewId);
        }
        const done = !boarding && this.boardQueue().length === 0;
        if (done) {
          this.dwellTimer += dt;
          if (this.dwellTimer >= ELEVATOR.dwell) this.phase = 'closing';
        } else this.dwellTimer = 0;
        break;
      }
      case 'closing': {
        // 关门途中本层出现可上梯的新候梯者 → 重新开门
        if (this.boardQueue().length > 0) {
          this.phase = 'doorsOpen';
          this.boardTimer = 0;
          this.dwellTimer = 0;
          break;
        }
        if (this.door <= 0.02) {
          this.kicked.clear();
          this.settle();
        }
        break;
      }
    }
  }
}
