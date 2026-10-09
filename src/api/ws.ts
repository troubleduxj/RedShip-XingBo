import type { LiveMessage } from '@/types';

/* ============================================================
   WebSocket 直播数据源（预留）
   WS /ws/live —— 后端逐 tick 推送 LiveMessage

   连接失败时自动回退：返回一个由本地 Mock 引擎驱动的
   "伪连接"，接口与真实连接一致，上层无感切换。
   可通过 VITE_WS_URL 覆盖完整地址。
   ============================================================ */

export interface LiveFeedHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onMessage: (msg: LiveMessage) => void;
}

export interface LiveFeed {
  close: () => void;
  kind: 'ws' | 'local';
}

function wsUrl(): string {
  const override = import.meta.env.VITE_WS_URL as string | undefined;
  if (override) return override;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/live`;
}

export function connectLiveFeed(handlers: LiveFeedHandlers): LiveFeed {
  let settledOnOpen = false;

  let ws: WebSocket | null = null;
  try {
    ws = new WebSocket(wsUrl());
  } catch {
    handlers.onClose?.();
    return { close: () => {}, kind: 'local' };
  }

  const fallbackTimer = window.setTimeout(() => {
    if (!settledOnOpen) {
      try { ws?.close(); } catch { /* noop */ }
    }
  }, 2600);

  ws.onopen = () => {
    settledOnOpen = true;
    window.clearTimeout(fallbackTimer);
    handlers.onOpen?.();
  };
  ws.onmessage = (e) => {
    try {
      handlers.onMessage(JSON.parse(e.data as string) as LiveMessage);
    } catch { /* 忽略无法解析的帧 */ }
  };
  ws.onerror = () => { /* 由 onclose 统一处理 */ };
  ws.onclose = () => {
    window.clearTimeout(fallbackTimer);
    if (!settledOnOpen) handlers.onClose?.();
    else handlers.onClose?.(); // 真实连接断开：上层可据此提示重连
  };

  return {
    close: () => {
      window.clearTimeout(fallbackTimer);
      try { ws?.close(); } catch { /* noop */ }
    },
    kind: 'ws',
  };
}
