import React, { useEffect, useRef, useState } from 'react';
import { ROOM_MAP } from '@/data/mock';
import { randomAmbient } from '@/sim/engine';
import { useSim } from '@/sim/SimulationContext';
import type { ActivityState, Character, DanmakuMessage, LegacyRoomId } from '@/types';

/* ============================================================
   3D SHIP VIEWPORT —— RED-01 直播视口（占位级 3D）
   2.5D 舞台：透视地面 + 景深缩放 + 房间美术 + 角色动画。
   组件边界清晰，未来可无缝替换为 Three.js / R3F 渲染器：
   只要实现 <ViewportRenderer room chars focus> 同形接口。
   ============================================================ */

/* ---------- 深度映射：x/z(0-100) → 舞台几何 ---------- */

function depthGeom(x: number, z: number) {
  return {
    left: `${x}%`,
    bottom: `${5 + z * 0.42}%`,
    scale: 0.55 + z * 0.0062,
    zIndex: 10 + Math.round(z),
  };
}

/* ---------- 房间美术 ---------- */

function Starfield() {
  return (
    <div
      className="absolute inset-0"
      style={{
        background:
          'radial-gradient(1.4px 1.4px at 12% 30%, #cfe3ff55 50%, transparent 51%), radial-gradient(1px 1px at 34% 66%, #9db8dd44 50%, transparent 51%), radial-gradient(1.6px 1.6px at 58% 24%, #e8f2ff66 50%, transparent 51%), radial-gradient(1px 1px at 76% 58%, #9db8dd44 50%, transparent 51%), radial-gradient(1.2px 1.2px at 90% 36%, #cfe3ff44 50%, transparent 51%)',
      }}
    />
  );
}

function RoomBack({ room }: { room: LegacyRoomId }) {
  switch (room) {
    case 'bridge':
      return (
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #0a1220 0%, #0c1524 55%, #0e1a2c 100%)' }}>
          <Starfield />
          {/* 前向舷窗 */}
          <div className="absolute left-[18%] top-[10%] h-[62%] w-[64%] rounded-[2px] border-2 border-[#24354e] overflow-hidden"
            style={{ background: 'linear-gradient(180deg, #060b16 0%, #0a1526 100%)', boxShadow: 'inset 0 0 40px #0009, 0 0 30px #1b3a5a33' }}>
            <Starfield />
            {/* 远行星 */}
            <div className="absolute rounded-full" style={{ left: '62%', top: '38%', width: '26%', aspectRatio: '1', background: 'radial-gradient(circle at 35% 32%, #7fb2d8 0%, #274a68 55%, #0a1522 100%)', boxShadow: '0 0 24px #3d6a8f66' }} />
          </div>
          {/* 侧壁光带 */}
          <div className="absolute left-0 top-0 h-full w-[3%]" style={{ background: 'linear-gradient(90deg, #16233a, transparent)' }} />
          <div className="absolute right-0 top-0 h-full w-[3%]" style={{ background: 'linear-gradient(270deg, #16233a, transparent)' }} />
        </div>
      );
    case 'reactor':
      return (
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #150d0c 0%, #1a0f0d 60%, #200f0b 100%)' }}>
          {/* 反应堆芯柱 */}
          <div className="absolute left-1/2 top-[6%] h-[76%] w-[13%] -translate-x-1/2 rounded-t-full"
            style={{ background: 'linear-gradient(180deg, #2a1a14 0%, #3a2318 60%, #241511 100%)', boxShadow: '0 0 60px #ff6a3c55' }}>
            <div className="absolute left-1/2 top-[18%] h-[46%] w-[46%] -translate-x-1/2 rounded-full"
              style={{ background: 'radial-gradient(circle, #ffd9a8 0%, #ff8a4d 45%, #b33d1e99 100%)', animation: 'vp-core 3.2s ease-in-out infinite' }} />
          </div>
          {/* 管道柱 */}
          {[16, 30, 70, 84].map((x) => (
            <div key={x} className="absolute top-[12%] h-[74%] w-[2.2%] rounded-t-sm" style={{ left: `${x}%`, background: 'linear-gradient(180deg, #241812, #38251a)', boxShadow: 'inset 2px 0 0 #00000055' }} />
          ))}
          {/* 警示条纹 */}
          <div className="absolute bottom-[24%] left-0 h-[2.5%] w-full opacity-60"
            style={{ background: 'repeating-linear-gradient(115deg, #f0b429 0 14px, #1a120c 14px 28px)' }} />
        </div>
      );
    case 'habitat':
      return (
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #0b1510 0%, #0d1a12 60%, #102015 100%)' }}>
          {/* 生长架 */}
          {[10, 32, 56, 80].map((x, i) => (
            <div key={x} className="absolute rounded-sm" style={{ left: `${x}%`, top: `${18 + (i % 2) * 6}%`, width: '13%', height: '56%', background: 'linear-gradient(180deg, #14231a, #0d1811)', boxShadow: '0 0 18px #4d7a3a22' }}>
              {Array.from({ length: 6 }).map((_, k) => (
                <span key={k} className="absolute rounded-full" style={{
                  left: `${12 + (k % 3) * 30}%`, top: `${14 + Math.floor(k / 3) * 46}%`,
                  width: '18%', aspectRatio: '1',
                  background: `radial-gradient(circle at 35% 35%, ${k % 2 ? '#9fe066' : '#6fc04a'} 0%, #2f5c22 100%)`,
                  boxShadow: '0 0 8px #86d94e66',
                }} />
              ))}
            </div>
          ))}
          {/* 生长灯带 */}
          {[22, 48, 74].map((x) => (
            <div key={x} className="absolute top-[4%] h-[1.2%] w-[18%] rounded-full" style={{ left: `${x}%`, background: 'linear-gradient(90deg, transparent, #eaf6d8cc, transparent)', boxShadow: '0 8px 30px #d8f0b055' }} />
          ))}
        </div>
      );
    case 'mess':
      return (
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #171208 0%, #1a1509 60%, #1e170b 100%)' }}>
          {/* 配餐台 */}
          <div className="absolute left-[8%] top-[26%] h-[38%] w-[26%] rounded-sm" style={{ background: 'linear-gradient(180deg, #3a2f1a, #241c0e)', boxShadow: '0 0 22px #f0b42918' }}>
            <div className="absolute left-[10%] top-[16%] h-[12%] w-[80%] rounded-sm" style={{ background: '#f0b429aa', boxShadow: '0 0 14px #f0b42988' }} />
          </div>
          {/* 吊灯 */}
          {[36, 52, 68].map((x) => (
            <div key={x}>
              <div className="absolute top-0 w-px h-[16%]" style={{ left: `${x}%`, background: '#3a2f1a' }} />
              <div className="absolute rounded-full" style={{ left: `${x - 3}%`, top: '15%', width: '6%', height: '2.6%', background: 'radial-gradient(#ffe9b8, #f0b429)', boxShadow: '0 0 30px 14px #f0b42933' }} />
            </div>
          ))}
          {/* 舷窗 */}
          {[80, 90].map((x) => (
            <div key={x} className="absolute rounded-full border border-[#3a2f1a]" style={{ left: `${x}%`, top: '30%', width: '5.5%', aspectRatio: '1', background: '#0a1526', boxShadow: 'inset 0 0 12px #000' }}>
              <Starfield />
            </div>
          ))}
        </div>
      );
    case 'medbay':
      return (
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #0b1418 0%, #0d171c 60%, #101c22 100%)' }}>
          {/* 医疗柜 + 十字灯 */}
          <div className="absolute left-[6%] top-[20%] h-[46%] w-[14%] rounded-sm" style={{ background: 'linear-gradient(180deg, #16323a, #0e1e24)', boxShadow: 'inset 3px 0 0 #35d0ba22' }}>
            <div className="absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2" style={{ color: '#6ee7d8', textShadow: '0 0 12px #6ee7d8', fontSize: '20px', fontWeight: 700 }}>+</div>
          </div>
          {/* 监护仪 */}
          {[30, 56, 78].map((x) => (
            <div key={x} className="absolute rounded-sm" style={{ left: `${x}%`, top: '24%', width: '10%', height: '24%', background: '#0b1a1f', border: '1px solid #1d3a42', boxShadow: '0 0 16px #35d0ba14' }}>
              <svg viewBox="0 0 40 24" className="h-full w-full p-[8%]">
                <polyline points="0,16 10,16 14,6 18,22 22,10 26,16 40,16" fill="none" stroke="#35d0ba" strokeWidth="1.6" opacity="0.9">
                  <animate attributeName="opacity" values="0.9;0.5;0.9" dur="2.4s" repeatCount="indefinite" />
                </polyline>
              </svg>
            </div>
          ))}
          {/* 顶灯 */}
          <div className="absolute left-[30%] top-0 h-[1%] w-[40%]" style={{ background: 'linear-gradient(90deg, transparent, #d7f4eeaa, transparent)', boxShadow: '0 10px 40px #6ee7d81c' }} />
        </div>
      );
  }
}

/** 地面道具（随房间变化） */
function RoomProps({ room }: { room: LegacyRoomId }) {
  const prop = (x: number, z: number, w: number, h: number, hue: string, glow?: string) => (
    <div key={`${x}-${z}`} className="absolute" style={depthGeom(x, z)}>
      <div
        className="relative -translate-x-1/2 rounded-[3px]"
        style={{ width: `${w}px`, height: `${h}px`, background: hue, boxShadow: glow ? `0 0 18px ${glow}` : '0 8px 18px #0008', border: '1px solid #ffffff12' }}
      />
      <div className="absolute left-1/2 top-full h-[6px] w-[130%] -translate-x-1/2 rounded-[50%] bg-black/50 blur-[3px]" />
    </div>
  );
  switch (room) {
    case 'bridge':
      return (<>
        {prop(22, 30, 120, 46, 'linear-gradient(180deg,#182a40,#0e1a29)', '#35d0ba22')}
        {prop(74, 30, 120, 46, 'linear-gradient(180deg,#182a40,#0e1a29)', '#35d0ba22')}
        {prop(50, 14, 90, 60, 'linear-gradient(180deg,#1d2c42,#10192a)')}
      </>);
    case 'reactor':
      return (<>
        {prop(24, 44, 46, 34, 'linear-gradient(180deg,#3a2318,#241511)', '#ff8a4d33')}
        {prop(72, 40, 52, 30, 'linear-gradient(180deg,#33221a,#201510)')}
      </>);
    case 'habitat':
      return (<>
        {prop(20, 42, 100, 38, 'linear-gradient(180deg,#1c2f22,#101c14)', '#a3e63518')}
        {prop(76, 46, 110, 36, 'linear-gradient(180deg,#1c2f22,#101c14)', '#a3e63518')}
      </>);
    case 'mess':
      return (<>
        {prop(50, 36, 260, 30, 'linear-gradient(180deg,#3f341c,#2a2010)')}
        {prop(18, 60, 60, 40, 'linear-gradient(180deg,#332817,#241c0e)')}
      </>);
    case 'medbay':
      return (<>
        {prop(30, 40, 130, 26, 'linear-gradient(180deg,#1e3a42,#122229)', '#35d0ba22')}
        {prop(68, 44, 130, 26, 'linear-gradient(180deg,#1e3a42,#122229)', '#35d0ba22')}
      </>);
  }
}

/* ---------- 角色（纪录片观察风，无血条） ---------- */

const STATE_ANIM: Record<ActivityState, string> = {
  walking: 'vp-walk 0.9s ease-in-out infinite',
  working: 'vp-work 1.6s ease-in-out infinite',
  talking: 'vp-talk 2.4s ease-in-out infinite',
  observing: 'vp-idle 4.5s ease-in-out infinite',
};

function Figure({ c, dim }: { c: Character; dim: boolean }) {
  return (
    <div
      className="relative"
      style={{ animation: STATE_ANIM[c.activityState], filter: dim ? 'blur(0.7px) saturate(0.7) brightness(0.85)' : undefined, transition: 'filter 0.8s' }}
    >
      <svg width="64" height="124" viewBox="0 0 64 124" className="block">
        {/* 腿 */}
        <rect x="22" y="86" width="8" height="34" rx="3" fill={c.color} opacity="0.75" />
        <rect x="34" y="86" width="8" height="34" rx="3" fill={c.color} opacity="0.55" />
        {/* 躯干（作业服） */}
        <rect x="16" y="44" width="32" height="46" rx="9" fill={c.color} opacity="0.88" />
        <rect x="16" y="44" width="32" height="46" rx="9" fill="url(#figShade)" />
        {/* 胸前指示灯 */}
        <circle cx="32" cy="58" r="2.2" fill="#fff" opacity="0.9">
          <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2.8s" repeatCount="indefinite" />
        </circle>
        {/* 手臂 */}
        <rect x="8" y="48" width="8" height="32" rx="4" fill={c.color} opacity="0.62" />
        <rect x="48" y="48" width="8" height="32" rx="4" fill={c.color} opacity="0.5" />
        {/* 背包 */}
        <rect x="12" y="46" width="40" height="12" rx="4" fill="#0b0e14" opacity="0.85" />
        {/* 头盔 */}
        <circle cx="32" cy="28" r="14" fill="#12161f" stroke={c.color} strokeWidth="2.4" />
        {/* 面罩反光 */}
        <path d="M 24 24 Q 32 18 40 24 Q 38 32 32 33 Q 26 32 24 24" fill={c.color} opacity="0.32" />
        <circle cx="27" cy="26" r="1.8" fill="#eaf6ff" opacity="0.85" />
        <defs>
          <linearGradient id="figShade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="55%" stopColor="#000000" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.42" />
          </linearGradient>
        </defs>
      </svg>
      {/* 工作火花 */}
      {c.activityState === 'working' && (
        <span className="absolute rounded-full" style={{ left: 58, top: 66, width: 5, height: 5, background: '#ffe9b8', boxShadow: '0 0 10px #f0b429', animation: 'vp-spark 0.7s steps(2) infinite' }} />
      )}
      {/* 地面阴影 */}
      <div className="absolute left-1/2 top-[118px] h-[9px] w-[74%] -translate-x-1/2 rounded-[50%] bg-black/60 blur-[4px]" />
    </div>
  );
}

function EmotionBubble({ c, fx }: { c: Character; fx: number }) {
  const inner = c.speaking!.inner;
  const xShift = fx < 0.28 ? 'translateX(-12%)' : fx > 0.72 ? 'translateX(-88%)' : 'translateX(-50%)';
  const tailX = fx < 0.28 ? '14%' : fx > 0.72 ? '86%' : '50%';
  return (
    <div
      className={`bubble-in pointer-events-none absolute z-40 max-w-64 rounded-md border px-2.5 py-1.5 shadow-xl backdrop-blur ${
        inner
          ? 'border-dashed border-ash-600/60 bg-hull-950/80 italic'
          : 'border-line-strong bg-hull-950/95'
      }`}
      style={{ left: 0, width: 'max-content', transform: xShift, bottom: 'calc(100% + 14px)' }}
    >
      {inner ? (
        <>
          <p className="text-[11.5px] italic leading-snug text-ash-300">“{c.speaking!.text}”</p>
          <span className="micro-label mt-0.5 block !text-[9px] text-ash-600">inner voice · {c.name.split(' ')[0]}</span>
        </>
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
            <span className="text-[11px] font-medium" style={{ color: c.color }}>{c.name}</span>
          </div>
          <p className="mt-0.5 text-[12px] leading-snug text-ash-100">{c.speaking!.text}</p>
        </>
      )}
      <span
        className="absolute h-2 w-2 rotate-45 bg-hull-950"
        style={{ left: tailX, marginLeft: -4, top: '100%', marginTop: -4, borderRight: '1px solid #2c3849', borderBottom: inner ? '1px dashed #56657c' : '1px solid #2c3849' }}
      />
    </div>
  );
}

function FocusBracket() {
  return (
    <div className="pointer-events-none absolute -inset-4 z-30">
      {[
        'left-0 top-0 border-l-2 border-t-2',
        'right-0 top-0 border-r-2 border-t-2',
        'left-0 bottom-0 border-b-2 border-l-2',
        'right-0 bottom-0 border-b-2 border-r-2',
      ].map((cls) => (
        <span key={cls} className={`absolute h-3.5 w-3.5 border-signal/90 ${cls}`} />
      ))}
      <span className="chip absolute -top-6 left-0 !border-signal/50 bg-signal-soft text-signal !text-[9px]">DIRECTOR FOCUS</span>
    </div>
  );
}

/* ---------- 弹幕浮层 ---------- */

interface FloatDanmaku { id: string; text: string; lane: number; duration: number; self?: boolean }

function DanmakuLayer({ danmaku, enabled }: { danmaku: DanmakuMessage[]; enabled: boolean }) {
  const [floats, setFloats] = useState<FloatDanmaku[]>([]);
  const lastId = useRef<string | null>(null);
  const laneCursor = useRef(0);
  useEffect(() => {
    if (!enabled || !danmaku.length) return;
    const newest = danmaku[0];
    if (newest.id === lastId.current) return;
    lastId.current = newest.id;
    const arrivals = danmaku.filter((d) => d.at > Date.now() - 4000).slice(0, 2);
    const spawned = arrivals.map((d, i) => ({
      id: d.id, text: `${d.user}: ${d.text}`,
      lane: (laneCursor.current + i) % 4,
      duration: 11 + Math.random() * 4 + i * 0.8,
      self: d.self,
    }));
    laneCursor.current = (laneCursor.current + arrivals.length) % 4;
    if (!spawned.length) return;
    setFloats((prev) => [...prev, ...spawned].slice(-8));
    const ids = spawned.map((s) => s.id);
    const timer = window.setTimeout(() => setFloats((prev) => prev.filter((f) => !ids.includes(f.id))), 17000);
    return () => window.clearTimeout(timer);
  }, [danmaku, enabled]);
  if (!enabled) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {floats.map((f) => (
        <span
          key={f.id}
          className={`absolute max-w-[46%] overflow-hidden text-ellipsis whitespace-nowrap rounded px-2 py-0.5 text-[11.5px] font-medium shadow-lg ${
            f.self ? 'bg-signal/85 text-white' : 'bg-black/45 text-ash-200'
          }`}
          style={{ top: `${5 + f.lane * 8}%`, left: '100%', animation: `danmaku-drift ${f.duration}s linear forwards`, textShadow: '0 1px 2px rgba(0,0,0,0.8)' }}
        >
          {f.text}
        </span>
      ))}
    </div>
  );
}

/* ---------- 主组件 ---------- */

export function Viewport3D({ danmaku }: { danmaku: DanmakuMessage[] }) {
  const { world, selectedCharacterId, actions } = useSim();
  const [now, setNow] = useState(Date.now());
  const [dmEnabled, setDmEnabled] = useState(true);
  const [ambient, setAmbient] = useState(randomAmbient);
  const [cutFlash, setCutFlash] = useState(0);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const camRef = useRef(world.activeCam);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 600);
    const a = window.setInterval(() => setAmbient(randomAmbient()), 9000);
    return () => { window.clearInterval(t); window.clearInterval(a); };
  }, []);

  // 机位切换闪白
  useEffect(() => {
    if (camRef.current !== world.activeCam) {
      camRef.current = world.activeCam;
      setCutFlash((n) => n + 1);
    }
  }, [world.activeCam]);

  const room = ROOM_MAP[world.activeRoom];
  const latest = world.transcript[0];
  const speaker = world.characters.find((c) => c.speaking && now - c.speaking.at < c.speaking.duration && now - c.speaking.at > -4000);
  const here = world.characters.filter((c) => c.room === world.activeRoom);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setParallax({
      x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
    });
  };

  return (
    <div
      className="relative aspect-video w-full select-none overflow-hidden rounded-md border border-line bg-black"
      onMouseMove={onMove}
      onMouseLeave={() => setParallax({ x: 0, y: 0 })}
    >
      {/* 远景（弱视差） */}
      <div className="absolute inset-0" style={{ transform: `translate(${parallax.x * -5}px, ${parallax.y * -3}px) scale(1.04)`, transition: 'transform 0.4s ease-out' }}>
        <RoomBack room={world.activeRoom} />
      </div>

      {/* 地板（透视网格） */}
      <div className="absolute inset-x-0 bottom-0 h-[52%] overflow-hidden">
        <div
          className="absolute inset-x-[-12%] top-0 h-[135%]"
          style={{
            transform: 'perspective(620px) rotateX(58deg)',
            transformOrigin: 'top center',
            background: `
              radial-gradient(120% 90% at 50% 0%, ${roomGlow(world.activeRoom)} 0%, transparent 70%),
              repeating-linear-gradient(90deg, #ffffff0e 0 1px, transparent 1px 56px),
              repeating-linear-gradient(0deg, #ffffff0c 0 1px, transparent 1px 46px),
              linear-gradient(180deg, #0c1016 0%, #0a0d12 100%)`,
          }}
        />
      </div>

      {/* 道具 + 角色（中视差） */}
      <div className="absolute inset-0" style={{ transform: `translate(${parallax.x * -9}px, 0)`, transition: 'transform 0.4s ease-out' }}>
        <RoomProps room={world.activeRoom} />
        {here.map((c) => {
          const isSpeaking = speaker?.id === c.id;
          const isFocus = world.focusCharacterId === c.id;
          const dim = !isFocus && !!world.focusCharacterId;
          return (
            <div
              key={c.id}
              className="absolute"
              style={{
                ...depthGeom(c.x, c.z),
                transform: `translateX(-50%) scale(${depthGeom(c.x, c.z).scale})`,
                transition: 'left 2.8s cubic-bezier(0.4,0,0.2,1), bottom 2.8s cubic-bezier(0.4,0,0.2,1)',
              }}
            >
              <div className="relative">
                {isFocus && <FocusBracket />}
                <button
                  onClick={() => actions.selectCharacter(selectedCharacterId === c.id ? null : c.id)}
                  className="block cursor-pointer outline-none"
                  title={`${c.name} — ${c.activity}`}
                >
                  <Figure c={c} dim={dim} />
                </button>
                {/* 纪录片式名牌 */}
                <div
                  className={`pointer-events-none absolute left-1/2 top-[132%] w-max -translate-x-1/2 rounded-sm px-1.5 py-0.5 text-center transition-opacity duration-300 ${
                    isFocus || isSpeaking || selectedCharacterId === c.id ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                  }`}
                  style={{ background: '#0b0e14e6' }}
                >
                  <div className="readout text-[10px] leading-tight" style={{ color: c.color }}>{c.name}</div>
                  <div className="text-[9px] leading-tight text-ash-400">{c.activity}</div>
                </div>
                {isSpeaking && c.speaking && <EmotionBubble c={c} fx={c.x / 100} />}
              </div>
            </div>
          );
        })}
      </div>

      {/* 氛围 FX：光雾 · 尘埃 · 暗角 · 颗粒 */}
      <div className="pointer-events-none absolute inset-0 z-20">
        <div className="absolute inset-0" style={{ background: `radial-gradient(90% 70% at 50% 30%, ${roomGlow(world.activeRoom, true)} 0%, transparent 60%)` }} />
        <div className="scan-line" style={{ top: 0 }} />
        {Array.from({ length: 7 }).map((_, i) => (
          <span key={i} className="absolute rounded-full bg-ash-200/25" style={{
            left: `${(i * 137) % 100}%`, top: `${20 + ((i * 53) % 60)}%`, width: 2, height: 2,
            animation: `vp-dust ${7 + i * 1.7}s linear ${i * 1.3}s infinite`,
          }} />
        ))}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(130% 100% at 50% 45%, transparent 55%, rgba(3,5,9,0.55) 100%)' }} />
        <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'80\' height=\'80\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence baseFrequency=\'0.9\'/%3E%3C/filter%3E%3Crect width=\'80\' height=\'80\' filter=\'url(%23n)\' opacity=\'0.7\'/%3E%3C/svg%3E")' }} />
      </div>

      {/* HUD */}
      <div className="pointer-events-none absolute inset-0 z-40">
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
          <span className="chip border-signal/40 bg-black/60 text-signal"><span className="live-dot h-1.5 w-1.5 rounded-full bg-signal" /> LIVE</span>
          <span className="chip bg-black/60">{world.activeCam} · {room.en}</span>
          <span className={`chip bg-black/60 ${world.camMode === 'auto' ? 'border-telemetry/50 text-telemetry' : ''}`}>
            {world.camMode === 'auto' ? '◉ AUTO AI DIRECTOR' : '✋ MANUAL'}
          </span>
        </div>
        <div className="absolute right-4 top-4 chip bg-black/60">TC {timecode(world.tick)}</div>
        <div className="absolute right-4 top-12 chip bg-black/60">{world.viewers.toLocaleString()} watching</div>
        {/* 切镜闪帧 */}
        {cutFlash > 0 && (
          <div key={cutFlash} className="absolute inset-0 bg-white/10" style={{ animation: 'vp-cut 0.4s ease-out forwards' }} />
        )}
      </div>

      {/* 弹幕层 */}
      <DanmakuLayer danmaku={danmaku} enabled={dmEnabled} />
      <button
        onClick={() => setDmEnabled((v) => !v)}
        className={`absolute right-4 top-[76px] z-50 cursor-pointer chip bg-black/60 transition-colors ${dmEnabled ? 'text-telemetry' : 'text-ash-500'}`}
      >
        CHAT {dmEnabled ? 'ON' : 'OFF'}
      </button>

      {/* 纪录片字幕条 */}
      <div className="absolute inset-x-0 bottom-0 z-40 border-t border-line/60 bg-gradient-to-t from-black/90 to-black/20 px-5 pb-2 pt-7">
        {latest && (
          <p className={`truncate text-center text-[13.5px] ${latest.inner ? 'italic text-ash-300' : 'text-ash-100'}`}>
            <span className="readout mr-2 text-[11px] text-ash-500">{latest.clock}</span>
            {latest.inner ? (
              <><span style={{ color: world.characters.find((c) => c.id === latest.characterId)?.color }}>{latest.characterName}</span><span className="mx-1.5 text-ash-500">(inner)</span><span className="italic">“{latest.text}”</span></>
            ) : (
              <><span style={{ color: world.characters.find((c) => c.id === latest.characterId)?.color }}>{latest.characterName}</span><span className="mx-1.5 text-ash-500">:</span>{latest.text}</>
            )}
          </p>
        )}
        <p className="mt-0.5 text-center text-[10px] tracking-wider text-ash-600">{ambient}</p>
      </div>
    </div>
  );
}

/* ---------- 工具 ---------- */

function roomGlow(room: LegacyRoomId, soft = false): string {
  const map: Record<LegacyRoomId, string> = {
    bridge: '#1b3a5a',
    reactor: '#ff6a3c',
    habitat: '#4d7a3a',
    mess: '#f0b429',
    medbay: '#35d0ba',
  };
  return soft ? `${map[room]}22` : `${map[room]}1c`;
}

function timecode(tick: number): string {
  return `${String(Math.floor(tick / 120)).padStart(2, '0')}:${String(tick % 120).padStart(2, '0')}:${String((tick * 7) % 24).padStart(2, '0')}`;
}
