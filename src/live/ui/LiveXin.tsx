/* ============================================================
   「薪」播报条的联调文本区（plan §6.6），经 XinTicker 的 renderCenter / renderClock 接入：
   - 播报队列（state.xin，同 stream_id 已原位合并）逐条打字机播出，播完停留 TYPEWRITER.xinLingerMs 再出下一条；
     事件预告流式文本（state.event.narration.broadcast）在对应 xin（stream_id preview-<round>）到达前作为虚拟条目先播，
     到达后同一条接着打（公共前缀不重打），final 后整条替换。
   - 四种样式：system 磷光绿 / preview 琥珀「◆ 事件预告」/ result 誓约红底白字「■ 决议」/ alert 红字闪烁（减少动态时不闪）。
   - 队列空、local / connecting 时显示原机位标签（P4 行为）。
   - 打字机在 rAF 里直接写 textContent，不按字触发 React 渲染；读屏只播报完整条（逐字区 aria-hidden）。
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { PALETTE } from '@/ship3d/ship.config';
import type { XinBody } from '../protocol';
import { visibleText } from '../typewriter';
import { createXinRun, isLiveConn, xinTick, type XinShown } from '../xinSchedule';
import { useLiveState } from '../LiveBridge';

export { isLiveConn, xinItems } from '../xinSchedule';

const PREFIX: Record<XinBody['kind'], string> = { system: '', preview: '◆ 事件预告 ', result: '■ 决议 ', alert: '▲ 警报 ' };

export function LiveXinText({ label }: { label: string }) {
  const s = useLiveState();
  const live = isLiveConn(s.connection);
  const stRef = useRef(s);
  stRef.current = s;
  const [cur, setCur] = useState<XinShown | null>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // 排期在 xinSchedule.xinTick（纯逻辑，有单测）；这里只负责 rAF、setState 与逐字写 DOM
    const run = createXinRun();
    let last = performance.now();
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t = performance.now();
      const shown = xinTick(run, stRef.current, t, t - last);
      last = t;
      if (shown !== undefined) setCur(shown);
      if (run.id) {
        const el = textRef.current;
        const txt = visibleText(run.tw);
        if (el && el.textContent !== txt) el.textContent = txt;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!live || !cur) return <>{label}</>;
  const style: React.CSSProperties =
    cur.kind === 'system'
      ? { color: PALETTE.crtGreen, textShadow: `0 0 0.25em ${PALETTE.crtGreen}aa` }
      : cur.kind === 'preview'
        ? { color: PALETTE.amber }
        : cur.kind === 'result'
          ? { color: '#fff', background: PALETTE.oathRed, padding: '0.08em 0.5em', textShadow: 'none' }
          : { color: '#ff4d5e', textShadow: '0 0 0.3em #ff4d5e' };
  return (
    <span className={cur.kind === 'alert' ? 'xin-alert' : undefined} style={style} data-testid="xin-live" data-kind={cur.kind}>
      <style>{`@keyframes xin-alert{0%,100%{opacity:1}50%{opacity:.35}}.xin-alert{animation:xin-alert .9s steps(2) infinite}@media (prefers-reduced-motion: reduce){.xin-alert{animation:none}}`}</style>
      <span aria-hidden="true">
        {PREFIX[cur.kind]}
        <span ref={textRef} data-testid="xin-text" />
      </span>
      <span className="sr-only">{cur.spoken ? PREFIX[cur.kind] + cur.spoken : ''}</span>
    </span>
  );
}

/** 右侧舰时：live 时后端 ship_time（D<日> HH:MM），否则本机时间 */
export function LiveClock({ local }: { local: string }) {
  const s = useLiveState();
  return <>{isLiveConn(s.connection) && s.shipTime ? `D${s.shipTime.day} ${s.shipTime.time}` : local}</>;
}

/** XinTicker 的两个 render prop（ShipStage 传入） */
export const renderXinCenter = (label: string) => <LiveXinText label={label} />;
export const renderXinClock = (local: string) => <LiveClock local={local} />;
