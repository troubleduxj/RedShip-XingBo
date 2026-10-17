/* ============================================================
   StageClient（P5 plan §6.1 / D10）：redship.stage WS 客户端，WebSocket 工厂与定时器可注入（单测用假实现）。
   状态：connecting（首连）→ live；首连 / 掉线后 localAfterMs 内回不到 live → local（后台继续退避重连）；
        live 掉线 → reconnecting → live | local。
   每次连接：onopen 发 hello → 收 hello_ack → 收 snapshot 才转 live；snapshot 之前的增量丢弃；
   之后丢弃 seq ≤ lastSeq 的消息（hello_ack / error / pong / vote_ack 的 seq 恒为 0，不过滤）。
   心跳：live 期间每 pingMs 发 ping；silenceMs 内没有任何消息判断线重连。
   ============================================================ */
import { LIVE, type LiveParams } from './live.config';
import {
  PROTOCOL_VERSION,
  UNSEQUENCED,
  encodeClient,
  parseServerMessage,
  type ClientDirector,
  type ClientMessage,
  type ClientControl,
  type DirectorBody,
  type HelloAckMsg,
  type OptionId,
  type ServerMessage,
} from './protocol';

export type StageConnState = 'connecting' | 'live' | 'reconnecting' | 'local';

/** 浏览器 WebSocket 的最小子集 */
export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

type TimerHandle = unknown;

export interface StageClientDeps {
  wsFactory?: (url: string) => WebSocketLike;
  setTimeout?: (fn: () => void, ms: number) => TimerHandle;
  clearTimeout?: (h: TimerHandle) => void;
  now?: () => number;
}

export interface StageClientOptions extends LiveParams {
  clientName?: string;
}

type SocketPhase = 'opening' | 'hello' | 'live';
type TimerName = 'retry' | 'local' | 'handshake' | 'ping' | 'silence';

export class StageClient {
  state: StageConnState = 'connecting';
  /** 最近一次 hello_ack（每次连接覆盖） */
  hello: HelloAckMsg | null = null;
  /** 已交付的最大 seq（snapshot.seq 起算） */
  lastSeq = 0;
  /** 最近一次关闭（code 为 null 表示客户端主动断开：握手超时 / 心跳超时） */
  lastClose: { code: number | null; reason: string } | null = null;
  /** 累计发起的连接次数 */
  attempts = 0;
  /** 最近一次收到消息的时刻（now()） */
  lastMessageAt = 0;

  private readonly opts: StageClientOptions;
  private readonly wsFactory: (url: string) => WebSocketLike;
  private readonly setT: (fn: () => void, ms: number) => TimerHandle;
  private readonly clearT: (h: TimerHandle) => void;
  private readonly now: () => number;
  private ws: WebSocketLike | null = null;
  private phase: SocketPhase = 'opening';
  /** 自上次进入 live 以来连续失败的连接数（决定退避） */
  private failures = 0;
  private timers: Partial<Record<TimerName, TimerHandle>> = {};
  private started = false;
  private stopped = false;
  private stateFns = new Set<(s: StageConnState) => void>();
  private msgFns = new Set<(m: ServerMessage) => void>();

  constructor(opts: StageClientOptions, deps: StageClientDeps = {}) {
    this.opts = opts;
    this.wsFactory = deps.wsFactory ?? ((url) => new WebSocket(url) as unknown as WebSocketLike);
    this.setT = deps.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clearT = deps.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof globalThis.setTimeout>));
    this.now = deps.now ?? (() => Date.now());
  }

  onState(fn: (s: StageConnState) => void): () => void {
    this.stateFns.add(fn);
    return () => this.stateFns.delete(fn);
  }

  onMessage(fn: (m: ServerMessage) => void): () => void {
    this.msgFns.add(fn);
    return () => this.msgFns.delete(fn);
  }

  /** 开始连接（只生效一次）；url 为 null（?live=0）时直接进入 local、永不连接 */
  start() {
    if (this.started || this.stopped) return;
    this.started = true;
    if (!this.opts.url) {
      this.setState('local');
      return;
    }
    this.setState('connecting');
    this.armLocal();
    this.connect();
  }

  /** 停止：关闭连接、取消全部定时器、不再重连 */
  close() {
    this.stopped = true;
    for (const k of Object.keys(this.timers) as TimerName[]) this.clear(k);
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      detach(ws);
      try {
        ws.close(1000, 'client closed');
      } catch {
        /* 已关闭 */
      }
    }
  }

  sendVote(eventId: string, optionId: OptionId, userId: string): boolean {
    return this.send({ type: 'vote', v: PROTOCOL_VERSION, event_id: eventId, option_id: optionId, user_id: userId });
  }

  sendControl(action: ClientControl['action']): boolean {
    return this.send({ type: 'control', v: PROTOCOL_VERSION, action });
  }

  sendDirector(cmd: DirectorBody & { hold_ms?: number }): boolean {
    const msg: ClientDirector = { type: 'director', v: PROTOCOL_VERSION, ...cmd };
    return this.send(msg);
  }

  /** live 时编码并发送；非 live、编码不合规或发送异常返回 false */
  private send(msg: ClientMessage): boolean {
    if (this.state !== 'live' || !this.ws || this.phase !== 'live') return false;
    return this.raw(msg);
  }

  private raw(msg: ClientMessage): boolean {
    if (!this.ws) return false;
    try {
      this.ws.send(encodeClient(msg));
      return true;
    } catch {
      return false;
    }
  }

  private setState(s: StageConnState) {
    // 初始值 connecting 不重复通知；订阅方先读 client.state
    if (s === this.state) return;
    this.state = s;
    for (const fn of this.stateFns) fn(s);
  }

  private timer(name: TimerName, ms: number, fn: () => void) {
    this.clear(name);
    this.timers[name] = this.setT(() => {
      delete this.timers[name];
      fn();
    }, ms);
  }

  private clear(name: TimerName) {
    const h = this.timers[name];
    if (h !== undefined) {
      this.clearT(h);
      delete this.timers[name];
    }
  }

  /** localAfterMs 后仍未 live → local */
  private armLocal() {
    this.timer('local', LIVE.localAfterMs, () => {
      if (this.state !== 'live') this.setState('local');
    });
  }

  private connect() {
    if (this.stopped || !this.opts.url) return;
    this.attempts++;
    this.phase = 'opening';
    let ws: WebSocketLike;
    try {
      ws = this.wsFactory(this.opts.url);
    } catch {
      this.down(null, 'factory failed');
      return;
    }
    this.ws = ws;
    this.timer('handshake', LIVE.handshakeMs, () => this.drop('handshake timeout'));
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.phase = 'hello';
      const hello: ClientMessage = {
        type: 'hello',
        v: PROTOCOL_VERSION,
        role: this.opts.role,
        client_name: this.opts.clientName ?? LIVE.clientName,
        ...(this.opts.token ? { token: this.opts.token } : {}),
        ...(this.lastSeq > 0 ? { last_seq: this.lastSeq } : {}),
      };
      if (!this.raw(hello)) this.drop('bad hello');
    };
    ws.onmessage = (ev) => {
      if (ws !== this.ws || typeof ev.data !== 'string') return;
      const msg = parseServerMessage(ev.data);
      this.lastMessageAt = this.now();
      if (this.phase === 'live') this.timer('silence', LIVE.silenceMs, () => this.drop('silence'));
      if (msg) this.handle(msg);
    };
    ws.onclose = (ev) => {
      if (ws !== this.ws) return;
      this.down(typeof ev?.code === 'number' ? ev.code : null, ev?.reason ?? '');
    };
    ws.onerror = () => {
      /* 浏览器随后会触发 onclose */
    };
  }

  private handle(msg: ServerMessage) {
    if (this.phase !== 'live') {
      if (msg.type === 'hello_ack') {
        this.hello = msg;
        this.emit(msg);
      } else if (msg.type === 'snapshot') {
        if (!this.hello) return;
        this.lastSeq = msg.seq;
        this.phase = 'live';
        this.failures = 0;
        this.clear('handshake');
        this.clear('local');
        this.emit(msg);
        this.setState('live');
        this.timer('silence', LIVE.silenceMs, () => this.drop('silence'));
        this.schedulePing();
      } else if (msg.type === 'error') {
        this.emit(msg);
      }
      // 其余增量在 snapshot 之前一律丢弃
      return;
    }
    if (UNSEQUENCED.has(msg.type)) {
      this.emit(msg);
      return;
    }
    if (msg.type !== 'snapshot' && msg.seq <= this.lastSeq) return;
    this.lastSeq = msg.seq;
    this.emit(msg);
  }

  private emit(msg: ServerMessage) {
    for (const fn of this.msgFns) fn(msg);
  }

  private schedulePing() {
    this.timer('ping', LIVE.pingMs, () => {
      if (this.phase !== 'live') return;
      this.raw({ type: 'ping', v: PROTOCOL_VERSION });
      this.schedulePing();
    });
  }

  /** 客户端主动断开当前连接（握手超时 / 心跳超时 / hello 发不出） */
  private drop(reason: string) {
    const ws = this.ws;
    if (!ws) return;
    detach(ws);
    try {
      ws.close(4000, reason);
    } catch {
      /* 已关闭 */
    }
    this.down(null, reason);
  }

  /** 当前连接已断：清理、更新状态、按退避安排重连 */
  private down(code: number | null, reason: string) {
    const wasLive = this.phase === 'live';
    if (this.ws) detach(this.ws);
    this.ws = null;
    this.phase = 'opening';
    this.lastClose = { code, reason };
    this.clear('handshake');
    this.clear('ping');
    this.clear('silence');
    if (this.stopped) return;
    if (wasLive) {
      this.setState('reconnecting');
      this.armLocal();
    }
    this.failures++;
    const seq = LIVE.backoffMs;
    const slow = code !== null && LIVE.slowCloseCodes.includes(code);
    const delay = slow ? seq[seq.length - 1] : seq[Math.min(this.failures - 1, seq.length - 1)];
    this.timer('retry', delay, () => this.connect());
  }
}

function detach(ws: WebSocketLike) {
  ws.onopen = null;
  ws.onmessage = null;
  ws.onclose = null;
  ws.onerror = null;
}
