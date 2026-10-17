/* ============================================================
   船员表演状态（P4 FEAT-003，纯 TS）：信物请求队列、交谈标志、压力值（mock 漂移 + 外部驱动）、
   调试读数（每人当前动作名、每秒 mixer.update 次数）。
   由 ShipStageProvider 创建一份（useState），ShipStageAPI.playToken / setTalking / setStress 写入，
   Crew（每帧）与 CrewTag（4 Hz）读取；不触发 React 渲染。
   压力档位与后端 backend/redship_engine/data/params.yaml 的 stress.bands 一致（下界，左闭右开）。
   ============================================================ */
import { CREW, CREW_ANIM, type StressTier } from '../crew.config';
import type { CrewId } from '../ship.config';

const TIERS: StressTier[] = ['critical', 'high', 'elevated', 'calm'];

/** 压力 → 档位：calm [0, 30)、elevated [30, 60)、high [60, 80)、critical [80, 100] */
export function stressTier(v: number): StressTier {
  for (const t of TIERS) if (v >= CREW_ANIM.stressBands[t]) return t;
  return 'calm';
}

function clamp100(v: number): number {
  return Math.min(100, Math.max(0, Number.isFinite(v) ? v : 0));
}

function perCrew<T>(f: (id: CrewId, i: number) => T): Record<CrewId, T> {
  return Object.fromEntries(CREW.map((c, i) => [c.id, f(c.id, i)])) as Record<CrewId, T>;
}

export class CrewPerfStore {
  private tokens = perCrew(() => 0);
  private talking = new Set<CrewId>();
  private stress = perCrew((id) => CREW_ANIM.stressMock[id]);
  private driven = new Set<CrewId>();
  /** mock 漂移开关（关闭时未驱动的人停在当前值） */
  mock = true;
  /** 调试：每人当前动作名（Crew 写入，DebugPanel 的 anim-<id> 读） */
  debugClip = perCrew(() => '—');
  /** 调试：最近 1 s 内 mixer.update 次数（DebugPanel 的 anim-updates） */
  animRate = 0;
  private animCount = 0;
  private animT0: number | null = null;

  /** 信物请求入队（连点最多排 tokenQueueMax 个） */
  requestToken(id: CrewId) {
    this.tokens[id] = Math.min(CREW_ANIM.tokenQueueMax, this.tokens[id] + 1);
  }
  hasToken(id: CrewId): boolean {
    return this.tokens[id] > 0;
  }
  /** 排队中的信物请求数（调试面板读数 token-queue-<id>） */
  tokenCount(id: CrewId): number {
    return this.tokens[id];
  }
  /** 取出一个请求（开始播放或超时丢弃时调用）；队列为空返回 false */
  takeToken(id: CrewId): boolean {
    if (this.tokens[id] <= 0) return false;
    this.tokens[id]--;
    return true;
  }

  setTalking(id: CrewId, on: boolean) {
    if (on) this.talking.add(id);
    else this.talking.delete(id);
  }
  isTalking(id: CrewId): boolean {
    return this.talking.has(id);
  }

  /** 外部驱动压力：夹到 [0, 100]，该船员退出 mock 漂移 */
  setStress(id: CrewId, v: number) {
    this.stress[id] = clamp100(v);
    this.driven.add(id);
  }
  /** 批量写入（留给 P5 后端快照） */
  applyStress(values: Partial<Record<CrewId, number>>) {
    for (const [id, v] of Object.entries(values) as [CrewId, number][]) if (typeof v === 'number') this.setStress(id, v);
  }
  /** on：全体恢复 mock 漂移（清除外部驱动标记）；off：全体停在当前值 */
  setMock(on: boolean) {
    this.mock = on;
    if (on) this.driven.clear();
  }
  isDriven(id: CrewId): boolean {
    return this.driven.has(id);
  }
  stressOf(id: CrewId): number {
    return this.stress[id];
  }

  /** 每帧调用（t = 场景时钟 s）：未驱动的人绕基线慢正弦漂移；同时结算每秒蒙皮更新次数 */
  tick(t: number) {
    if (this.mock) {
      const { amp, period } = CREW_ANIM.stressDrift;
      CREW.forEach((c, i) => {
        if (this.driven.has(c.id)) return;
        const T = period[0] + ((period[1] - period[0]) * i) / Math.max(1, CREW.length - 1);
        this.stress[c.id] = clamp100(CREW_ANIM.stressMock[c.id] + amp * Math.sin((2 * Math.PI * t) / T + i * 1.7));
      });
    }
    if (this.animT0 === null) this.animT0 = t;
    else if (t - this.animT0 >= 1) {
      this.animRate = Math.round(this.animCount / (t - this.animT0));
      this.animCount = 0;
      this.animT0 = t;
    }
  }

  /** Crew 每次 mixer.update 调用一次 */
  countAnim() {
    this.animCount++;
  }
}
