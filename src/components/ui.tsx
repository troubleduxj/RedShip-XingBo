import React from 'react';

/* ============================================================
   共享 UI 原语 —— 工业控制台风组件
   ============================================================ */

export function Panel({
  title,
  en,
  right,
  className = '',
  bodyClassName = '',
  children,
}: {
  title?: string;
  en?: string;
  right?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`panel panel-corners panel-glow flex min-w-0 flex-col ${className}`}>
      {title && (
        <header className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[13px] font-medium text-ash-100">{title}</span>
            {en && <span className="micro-label hidden truncate sm:inline">{en}</span>}
          </div>
          {right}
        </header>
      )}
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function MicroLabel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <span className={`micro-label ${className}`}>{children}</span>;
}

/** 分段进度条（10 段，工业仪表感） */
export function SegBar({
  value,
  segments = 10,
  color = 'telemetry',
  className = '',
}: {
  value: number; // 0-100
  segments?: number;
  color?: 'telemetry' | 'signal' | 'caution' | 'auto';
  className?: string;
}) {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * segments);
  let cls = 'bg-telemetry';
  if (color === 'signal') cls = 'bg-signal';
  else if (color === 'caution') cls = 'bg-caution';
  else if (color === 'auto') cls = value >= 70 ? 'bg-telemetry' : value >= 40 ? 'bg-caution' : 'bg-signal';
  return (
    <div className={`flex h-[7px] gap-[2px] ${className}`}>
      {Array.from({ length: segments }).map((_, i) => (
        <div
          key={i}
          className={`h-full flex-1 rounded-[1px] transition-colors duration-500 ${i < filled ? cls : 'bg-hull-700/60'}`}
        />
      ))}
    </div>
  );
}

/** 细进度条 */
export function Bar({
  value,
  className = '',
  barClass = 'bg-telemetry',
}: {
  value: number;
  className?: string;
  barClass?: string;
}) {
  return (
    <div className={`h-1 w-full overflow-hidden rounded-full bg-hull-700/70 ${className}`}>
      <div
        className={`h-full rounded-full transition-all duration-700 ${barClass}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/** 迷你折线（sparkline） */
export function Sparkline({
  data,
  width = 120,
  height = 30,
  stroke = '#35d0ba',
  fill = 'rgba(53,208,186,0.10)',
  className = '',
}: {
  data: number[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: string;
  className?: string;
}) {
  if (data.length < 2) return <div className={className} style={{ width, height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - 2 - ((v - min) / range) * (height - 4);
    return [x, y] as const;
  });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} ${width},${height} 0,${height}`;
  return (
    <svg width={width} height={height} className={className} viewBox={`0 0 ${width} ${height}`}>
      <polygon points={area} fill={fill} />
      <polyline points={line} fill="none" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2" fill={stroke} />
    </svg>
  );
}

/** 弧形仪表盘（0-100） */
export function DialGauge({
  value,
  size = 130,
  label,
  sub,
  danger = 70,
}: {
  value: number;
  size?: number;
  label?: string;
  sub?: string;
  danger?: number;
}) {
  const r = size / 2 - 10;
  const cx = size / 2;
  const cy = size / 2;
  const angle = -220 + (Math.max(0, Math.min(100, value)) / 100) * 260;
  const arc = (from: number, to: number) => {
    const rad = (deg: number) => ((deg + 90) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad(from));
    const y1 = cy + r * Math.sin(rad(from));
    const x2 = cx + r * Math.cos(rad(to));
    const y2 = cy + r * Math.sin(rad(to));
    const large = Math.abs(to - from) > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
  };
  const color = value >= danger ? '#ff5c4d' : value >= danger - 20 ? '#f0b429' : '#35d0ba';
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <path d={arc(-220, 40)} stroke="#1d2432" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d={arc(-220, angle)} stroke={color} strokeWidth="7" fill="none" strokeLinecap="round" style={{ transition: 'all 0.8s ease' }} />
        {[-220, -90, 40].map((deg) => {
          const rad = ((deg + 90) * Math.PI) / 180;
          return (
            <line
              key={deg}
              x1={cx + (r - 9) * Math.cos(rad)} y1={cy + (r - 9) * Math.sin(rad)}
              x2={cx + (r + 9) * Math.cos(rad)} y2={cy + (r + 9) * Math.sin(rad)}
              stroke="#2c3849" strokeWidth="1"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="readout text-2xl font-semibold text-ash-100">{Math.round(value)}</span>
        {label && <span className="micro-label mt-0.5">{label}</span>}
        {sub && <span className="mt-0.5 text-[10px] text-ash-500">{sub}</span>}
      </div>
    </div>
  );
}

/** OCEAN 五维雷达图 */
export function RadarChart({
  axes,
  values,
  compare,
  size = 180,
  color = '#35d0ba',
}: {
  axes: string[];
  values: number[];
  compare?: number[];
  size?: number;
  color?: string;
}) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 22;
  const n = axes.length;
  const pt = (i: number, v: number) => {
    const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
    const rr = (v / 100) * r;
    return [cx + rr * Math.cos(ang), cy + rr * Math.sin(ang)] as const;
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(',')).join(' ');
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <polygon
          key={g}
          points={axes.map((_, i) => pt(i, g * 100).join(',')).join(' ')}
          fill="none"
          stroke="#1f2836"
          strokeWidth="1"
        />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 100);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#1f2836" strokeWidth="1" />;
      })}
      {compare && (
        <polygon points={poly(compare)} fill="rgba(148,163,184,0.08)" stroke="#56657c" strokeWidth="1" strokeDasharray="3 3" />
      )}
      <polygon points={poly(values)} fill={`${color}22`} stroke={color} strokeWidth="1.5" />
      {values.map((v, i) => {
        const [x, y] = pt(i, v);
        return <circle key={i} cx={x} cy={y} r="2.4" fill={color} />;
      })}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 126);
        return (
          <text key={a} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="10" fill="#74839a" fontFamily="var(--font-mono)">
            {a}
          </text>
        );
      })}
    </svg>
  );
}

/** 事件严重度标识 */
export function SeverityDot({ severity }: { severity: 1 | 2 | 3 | 4 }) {
  const map = { 1: '#56657c', 2: '#35d0ba', 3: '#f0b429', 4: '#ff5c4d' } as const;
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className="h-2 w-2 rounded-full" style={{ background: map[severity], boxShadow: severity >= 3 ? `0 0 6px ${map[severity]}66` : undefined }} />
    </span>
  );
}

/** 数值变化箭头 */
export function DeltaArrow({ v, suffix = '' }: { v: number; suffix?: string }) {
  if (Math.abs(v) < 0.05) return <span className="readout text-[10px] text-ash-500">—{suffix}</span>;
  const up = v > 0;
  return (
    <span className={`readout text-[10px] ${up ? 'text-signal' : 'text-telemetry'}`}>
      {up ? '▲' : '▼'}
      {Math.abs(v).toFixed(1)}
      {suffix}
    </span>
  );
}

export function StatusTag({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'telemetry' | 'signal' | 'caution';
  children: React.ReactNode;
}) {
  const map = {
    neutral: 'border-line-strong text-ash-300 bg-hull-800',
    telemetry: 'border-telemetry/40 text-telemetry bg-telemetry-soft',
    signal: 'border-signal/40 text-signal bg-signal-soft',
    caution: 'border-caution/40 text-caution bg-caution-soft',
  } as const;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[10.5px] tracking-wide ${map[tone]}`}>
      {children}
    </span>
  );
}
