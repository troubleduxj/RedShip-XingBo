/* ============================================================
   联调层配置（P5 plan §6.1）：WS 地址解析、token、重连退避、心跳、队列上限；
   意图 → 锚点偏好与舱室溢出表在 ship3d/crew.config.ts（CREW_DIRECTIVE），这里只 re-export，
   保持 ship3d 不依赖 live。导播 / 打字机 / 叠层矩形常量在 FEAT-005 追加。
   ============================================================ */
import { CREW_DIRECTIVE } from '@/ship3d/crew.config';
import type { StageRole } from './protocol';

export { CREW_DIRECTIVE } from '@/ship3d/crew.config';

export const LIVE = {
  /** 默认端点（backend serve 默认 127.0.0.1:8765，路径 server.path） */
  defaultUrl: 'ws://127.0.0.1:8765/ws/stage',
  /** 首连（或掉线后）这么久还没进入 live → 判本地模式（后台继续重连） */
  localAfterMs: 2500,
  /** 单次连接从创建到收到 snapshot 的上限（服务端 hello 超时 5 s），超时关闭重试 */
  handshakeMs: 6000,
  /** 重连退避序列（ms），用完后停在最后一项 */
  backoffMs: [1000, 2000, 4000, 8000, 15000],
  /** 应用层心跳：每 pingMs 发 ping；silenceMs 内没收到任何消息判断线 */
  pingMs: 10000,
  silenceMs: 25000,
  /** 关闭码 4401（鉴权失败）/ 4429（限流）后直接用最长退避 */
  slowCloseCodes: [4401, 4429],
  /** 播报队列 / 台词队列上限（与 snapshot recent_xin / recent_dialogue 一致） */
  xinMax: 20,
  dialogueMax: 10,
  /** hello.client_name */
  clientName: 'ship3d',
  /** 意图 → 锚点偏好 / 溢出表（定义在 ship3d/crew.config.ts） */
  anchorPrefs: CREW_DIRECTIVE.anchorPrefs,
  overflow: CREW_DIRECTIVE.overflow,
};

/** 自动导播（plan §6.3，FEAT-005） */
export const DIRECTOR = {
  /** 导播步进周期 ms */
  tickMs: 250,
  /** 每个镜头至少保持 ms（防闪切；手动覆盖不受限） */
  minHoldMs: 4000,
  /** 手动覆盖默认保持 ms（调试面板点机位 / 后端 director 指令 hold_ms 缺省） */
  manualHoldMs: 20000,
  /** 空闲轮换间隔 ms */
  idleStepMs: 12000,
};

/** 打字机速率（字 / s）与播报停留（plan §6.6） */
export const TYPEWRITER = {
  xinCps: 24,
  dialogueCps: 18,
  /** 一条播报打完后停留 ms 再出下一条 */
  xinLingerMs: 4000,
  /** 待播播报超过这么多条时跳到最近几条（snapshot 带来的历史播报不全部重播） */
  xinBacklog: 3,
};

export interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 立绘停靠：left = 框内左侧（底边对齐框底 − pad，顶部上探出框）；above = 框外正上方左对齐（x = pad），台词占满框宽 */
export type PortraitDock = 'left' | 'above';

/** 对话框字号（设计像素）：姓名 / 岗位 / 表情 / 台词 */
export interface DialogueFont {
  name: number;
  role: number;
  expr: number;
  text: number;
}

/** 舱室镜头主体区域：画面中心 60%（plan §6.5，叠层不得覆盖） */
export const SUBJECT_FRAC = 0.6;

/** 叠层版面（设计坐标，按 s = box.w / LAYOUT_SIZE.w 缩放；plan §6.5） */
export const OVERLAY = {
  landscape: {
    /** 对话框：左下底带（y ≥ 864，中心 60% 区之外），ShipMap 剖面图（x ≈ 553 起）左侧的空档 */
    dialogue: { x: 24, y: 866, w: 520, h: 206 } as OverlayRect,
    /** 立绘：框外正上方（x 36–196、y 626–866，在中心区左缘 384 以左） */
    portrait: { w: 160, h: 240, pad: 12, dock: 'above' as PortraitDock },
    font: { name: 26, role: 16, expr: 15, text: 22 } as DialogueFont,
    /** 投票面板：右栏，左缘在中心 60% 区（右缘 1536）以外 */
    vote: { x: 1540, y: 84, w: 356, h: 780 } as OverlayRect,
    /** 「观众即船长」角标（单视图左上） */
    badge: { x: 32, y: 84 },
  },
  portrait: {
    /** 对话框：第 3 路画面下半 */
    dialogue: { x: 24, y: 1648, w: 1032, h: 248 } as OverlayRect,
    portrait: { w: 160, h: 240, pad: 4, dock: 'left' as PortraitDock },
    font: { name: 34, role: 20, expr: 18, text: 32 } as DialogueFont,
    /** 投票面板：事件生命周期内替换 ShipMap 区 */
    vote: { x: 0, y: 134, w: 1080, h: 250 } as OverlayRect,
    /** 竖屏单视图（外观）时的角标位置 */
    badge: { x: 24, y: 84 },
  },
};

/** 立绘相对对话框左上角的位置（设计坐标）与台词区左缘 */
export function dialogueGeometry(layout: keyof typeof OVERLAY): { portrait: OverlayRect; textLeft: number } {
  const { dialogue: r, portrait: p } = OVERLAY[layout];
  const above = p.dock === 'above';
  return {
    portrait: { x: p.pad, y: above ? -p.h : r.h - p.pad - p.h, w: p.w, h: p.h },
    textLeft: above ? 24 : p.pad + p.w + 20,
  };
}

/** 自动导播开关：live 默认开；local 默认关（P4 行为），?director=1 强制开 */
export function directorForced(search: string): boolean {
  return new URLSearchParams(search).get('director') === '1';
}

/** 模拟观众（plan §6.8） */
export const AUDIENCE = {
  maxCount: 500,
  defaultCount: 20,
  /** 发票时间落在投票窗口前 windowFrac 内 */
  windowFrac: 0.8,
  /** 发送速率上限（条 / s，服务端限流 50 / s，留余量） */
  maxPerSecond: 40,
};

export interface LiveParams {
  /** null = 不连接（?live=0） */
  url: string | null;
  /** #token=… 优先，其次 ?token=（空串视为没有） */
  token: string | null;
  role: StageRole;
}

/**
 * 从 URL fragment 里取 token。
 * fragment（`#token=…`）不会发给服务器，也不进 Referer 与反代访问日志，
 * 比 query string 更适合放密钥；OBS 场景配置里仍然会存明文，这点没变。
 */
export function fragmentToken(hash: string): string | null {
  if (!hash.startsWith('#')) return null;
  const t = new URLSearchParams(hash.slice(1)).get('token');
  return t ? t : null;
}

/**
 * 把 token 从地址栏抹掉（浏览器里调用一次即可）。
 * - `?token=`：会把整条 URL 写进浏览器历史 / 复制分享，读出来后立刻删掉
 * - `#token=`：不会进请求，但同样留在历史里，一并清掉
 */
export function scrubTokenFromUrl(): void {
  if (typeof window === 'undefined') return;
  const u = new URL(window.location.href);
  let changed = false;
  if (u.searchParams.has('token')) {
    u.searchParams.delete('token');
    changed = true;
  }
  if (u.hash.startsWith('#')) {
    const h = new URLSearchParams(u.hash.slice(1));
    if (h.has('token')) {
      h.delete('token');
      const rest = h.toString();
      u.hash = rest ? `#${rest}` : '';
      changed = true;
    }
  }
  if (changed) window.history.replaceState(null, '', u.toString());
}

/**
 * WS 地址：?live=0 → null（强制本地）；?ws=ws(s)://… 优先；其次 VITE_STAGE_WS_URL；否则默认端点。
 * 非 ws:// / wss:// 的值忽略。
 */
export function resolveStageUrl(search: string, env?: string | null): string | null {
  const p = new URLSearchParams(search);
  if (p.get('live') === '0') return null;
  const ok = (u: string | null | undefined): u is string => !!u && /^wss?:\/\/[^\s]+$/i.test(u);
  const q = p.get('ws');
  if (ok(q)) return q;
  if (ok(env)) return env;
  return LIVE.defaultUrl;
}

export function readLiveParams(
  search: string,
  env: string | null | undefined,
  debug: boolean,
  hash: string = typeof window !== 'undefined' ? window.location.hash : '',
): LiveParams {
  const fromHash = fragmentToken(hash);
  const fromQuery = new URLSearchParams(search).get('token');
  const token = fromHash ?? (fromQuery ? fromQuery : null);
  return { url: resolveStageUrl(search, env), token, role: debug ? 'debug' : 'stage' };
}
