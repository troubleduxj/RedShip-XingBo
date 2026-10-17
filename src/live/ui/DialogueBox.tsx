/* ============================================================
   立绘对话框（plan §6.4 / §6.5 / D12）：读台词队列（DialogueEntry 的 startAt / endAt 排期，replay 不播），
   调试面板的立绘预览优先。横屏左下底带、立绘在框上方 / 竖屏第 3 路下半、立绘在框内左侧（OVERLAY），按 s 缩放。
   立绘先 probePortrait：命中显示 <img alt="<姓名> · <表情中文>">，否则 SVG 占位。
   姓名、角色色条、打字机台词（rAF 写 textContent）；endAt 后淡出，下一条接上；
   prefers-reduced-motion 时不做淡入位移。live / reconnecting 才播后端台词（local 时只有预览）。
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { CREW_BY_ID } from '@/ship3d/crew.config';
import type { CrewId, StageLayout } from '@/ship3d/ship.config';
import { EXPRESSION_STYLE, type Expression } from '../expression.config';
import { expressionFor } from '../expression';
import { dialogueGeometry, OVERLAY, TYPEWRITER } from '../live.config';
import type { LiveState } from '../liveStore';
import { portraitKnown, portraitUrl, probePortrait } from '../portrait';
import { createTypewriter, step, visibleText } from '../typewriter';
import { useLiveState } from '../LiveBridge';
import { isLiveConn } from './LiveXin';
import { PortraitPlaceholder } from './PortraitPlaceholder';
import { portraitPreview, type PreviewLine } from './portraitPreview';

export interface ShownLine {
  id: string;
  crew: CrewId;
  expr: Expression;
  line: string;
}

/** 此刻该显示的台词：预览优先，其次 live 台词（startAt ≤ now < endAt，非 replay） */
export function currentLine(s: LiveState, preview: PreviewLine | null, now: number): ShownLine | null {
  if (preview && preview.startAt <= now && now < preview.endAt) return { id: `p${preview.key}`, crew: preview.crew, expr: preview.expr, line: preview.line };
  if (!isLiveConn(s.connection)) return null;
  const d = s.dialogue.find((x) => !x.replay && x.startAt <= now && now < x.endAt);
  if (!d) return null;
  const ev = s.event && d.event_id && s.event.info.event_id === d.event_id ? s.event.info : null;
  const expr = expressionFor({ tier: d.stress_tier, tokenEdge: d.token_edge, eventId: d.event_id, isActor: !!ev && ev.actors.includes(d.speaker), intent: d.intent });
  return { id: `d${d.key}`, crew: d.speaker, expr, line: d.line };
}

function usePortraitHit(url: string): boolean | undefined {
  const [hit, setHit] = useState(() => portraitKnown(url));
  useEffect(() => {
    let alive = true;
    setHit(portraitKnown(url));
    probePortrait(url).then((ok) => alive && setHit(ok));
    return () => {
      alive = false;
    };
  }, [url]);
  return hit;
}

function Portrait({ crew, expr, w, h }: { crew: CrewId; expr: Expression; w: number; h: number }) {
  const url = portraitUrl(crew, expr);
  const hit = usePortraitHit(url);
  const style: React.CSSProperties = { width: w, height: h, display: 'block' };
  if (hit) return <img src={url} alt={`${CREW_BY_ID[crew].name} · ${EXPRESSION_STYLE[expr].zh}`} style={{ ...style, objectFit: 'contain' }} data-testid="portrait-img" />;
  return <PortraitPlaceholder crew={crew} expr={expr} style={style} />;
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function DialogueBox({ layout, s }: { layout: StageLayout; s: number }) {
  const st = useLiveState();
  const stRef = useRef(st);
  stRef.current = st;
  const [shown, setShown] = useState<{ line: ShownLine; visible: boolean } | null>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [reduced] = useState(reducedMotion);

  useEffect(() => {
    let raf = 0;
    let curId: string | null = null;
    let visible = false;
    let tw = createTypewriter();
    let t0 = performance.now();
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t = performance.now();
      const dt = t - t0;
      t0 = t;
      const line = currentLine(stRef.current, portraitPreview.get(), Date.now());
      if (line && line.id !== curId) {
        curId = line.id;
        visible = true;
        tw = createTypewriter(line.line);
        if (textRef.current) textRef.current.textContent = '';
        setShown({ line, visible: true });
      } else if (!line && visible) {
        visible = false;
        curId = null;
        setShown((v) => (v ? { ...v, visible: false } : v));
      }
      if (visible) {
        tw = step(tw, dt, TYPEWRITER.dialogueCps);
        const el = textRef.current;
        const txt = visibleText(tw);
        if (el && el.textContent !== txt) el.textContent = txt;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!shown) return null;
  const o = OVERLAY[layout];
  const r = o.dialogue;
  const p = o.portrait;
  const c = CREW_BY_ID[shown.line.crew];
  const e = EXPRESSION_STYLE[shown.line.expr];
  const f = o.font;
  const { portrait: pr, textLeft } = dialogueGeometry(layout);
  const motion = reduced ? {} : { transition: 'opacity 320ms ease, transform 320ms ease', transform: shown.visible ? 'none' : `translateY(${12 * s}px)` };
  return (
    <div
      className="pointer-events-none absolute z-[25]"
      style={{ left: r.x * s, top: r.y * s, width: r.w * s, height: r.h * s, opacity: shown.visible ? 1 : 0, ...motion }}
      data-testid="dialogue-box"
      data-crew={shown.line.crew}
      data-expr={shown.line.expr}
      data-visible={shown.visible ? '1' : '0'}
      role="group"
      aria-label={`${c.name}的台词`}
    >
      <div
        className="absolute inset-0 rounded-sm"
        style={{ background: 'linear-gradient(90deg, rgba(4,7,12,0.92) 0%, rgba(4,7,12,0.8) 100%)', border: `${Math.max(1, 2 * s)}px solid ${c.color}88`, borderLeft: `${Math.max(3, 8 * s)}px solid ${c.color}` }}
      />
      <div className="absolute" style={{ left: pr.x * s, top: pr.y * s }} data-testid="dialogue-portrait" data-dock={p.dock}>
        <Portrait crew={shown.line.crew} expr={shown.line.expr} w={p.w * s} h={p.h * s} />
      </div>
      <div className="absolute flex flex-col font-sans" style={{ left: textLeft * s, right: 24 * s, top: 18 * s, bottom: 18 * s, gap: 10 * s }}>
        <div className="flex items-baseline" style={{ gap: 14 * s }}>
          <span className="font-bold" style={{ color: c.color, fontSize: f.name * s, textShadow: `0 0 ${8 * s}px ${c.color}66` }}>
            {c.name}
          </span>
          <span className="text-ash-300" style={{ fontSize: f.role * s }}>
            {c.role}
          </span>
          <span className="ml-auto font-mono" style={{ color: e.tint, fontSize: f.expr * s }}>
            {e.zh}
          </span>
        </div>
        <p className="m-0 text-white" style={{ fontSize: f.text * s, lineHeight: 1.45 }}>
          <span aria-hidden="true" ref={textRef} data-testid="dialogue-text" />
          <span className="sr-only">{shown.line.line}</span>
        </p>
      </div>
    </div>
  );
}
