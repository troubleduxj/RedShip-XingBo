/* 占位立绘（plan §6.4 / D12，SVG 2:3）：角色色竖向渐变底 + 头肩剪影 + 姓名 / 岗位 + 表情标签（中文 + 英文后缀）；
   每种表情一个色调与符号，一眼可区分。role="img"，aria-label「<姓名> · <表情>（占位立绘）」。 */
import { useId } from 'react';
import { CREW_BY_ID } from '@/ship3d/crew.config';
import type { CrewId } from '@/ship3d/ship.config';
import { EXPRESSION_STYLE, type Expression } from '../expression.config';

function Glyph({ expr, tint, gid }: { expr: Expression; tint: string; gid: string }) {
  switch (EXPRESSION_STYLE[expr].glyph) {
    case 'dash':
      return <line x1={78} y1={64} x2={122} y2={64} stroke={tint} strokeWidth={6} strokeLinecap="round" />;
    case 'reticle':
      return (
        <g stroke={tint} strokeWidth={3} fill="none">
          <circle cx={100} cy={105} r={52} />
          <circle cx={100} cy={105} r={6} />
          <line x1={100} y1={44} x2={100} y2={62} />
          <line x1={100} y1={148} x2={100} y2={166} />
          <line x1={39} y1={105} x2={57} y2={105} />
          <line x1={143} y1={105} x2={161} y2={105} />
        </g>
      );
    case 'glow':
      return <circle cx={100} cy={110} r={82} fill={`url(#${gid}-glow)`} />;
    case 'wave':
      return <path d="M66 92 q8.5 -10 17 0 t17 0 t17 0 t17 0" stroke={tint} strokeWidth={5} fill="none" strokeLinecap="round" />;
    case 'drops':
      return (
        <g fill={tint}>
          {[[148, 74], [158, 94], [148, 114]].map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y} q6 9 0 13 q-6 -4 0 -13 z`} />
          ))}
        </g>
      );
    case 'glitch':
      return (
        <g fill={tint} opacity={0.85}>
          <rect x={44} y={84} width={96} height={7} />
          <rect x={70} y={104} width={100} height={5} />
          <rect x={36} y={124} width={84} height={6} />
          <rect x={92} y={178} width={78} height={4} />
        </g>
      );
    case 'hatch':
      return (
        <g stroke={tint} strokeWidth={4} opacity={0.9}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <line key={i} x1={20 + i * 26} y1={236} x2={56 + i * 26} y2={176} />
          ))}
        </g>
      );
    case 'ring':
      return (
        <g>
          <circle cx={100} cy={214} r={24} stroke={tint} strokeWidth={5} fill="none" />
          <text x={100} y={222} textAnchor="middle" fontSize={22} fill={tint} fontWeight={700}>
            信
          </text>
        </g>
      );
  }
}

export function PortraitPlaceholder({ crew, expr, className, style }: { crew: CrewId; expr: Expression; className?: string; style?: React.CSSProperties }) {
  const c = CREW_BY_ID[crew];
  const e = EXPRESSION_STYLE[expr];
  const gid = `pp${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      viewBox="0 0 200 300"
      role="img"
      aria-label={`${c.name} · ${e.zh}（占位立绘）`}
      className={className}
      style={style}
      data-testid="portrait-placeholder"
      data-expr={expr}
    >
      <defs>
        <linearGradient id={`${gid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.color} stopOpacity={0.65} />
          <stop offset="1" stopColor="#05070b" stopOpacity={0.95} />
        </linearGradient>
        <radialGradient id={`${gid}-glow`}>
          <stop offset="0" stopColor={e.tint} stopOpacity={0.55} />
          <stop offset="1" stopColor={e.tint} stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width={200} height={300} rx={6} fill={`url(#${gid}-bg)`} />
      <rect width={200} height={300} rx={6} fill={e.tint} opacity={0.14} />
      {EXPRESSION_STYLE[expr].glyph === 'glow' && <Glyph expr={expr} tint={e.tint} gid={gid} />}
      {/* 头肩剪影 */}
      <path d="M26 300 Q26 196 100 186 Q174 196 174 300 Z" fill="#0b0f16" stroke={c.color} strokeWidth={2} />
      <circle cx={100} cy={108} r={40} fill="#0b0f16" stroke={c.color} strokeWidth={2} />
      {EXPRESSION_STYLE[expr].glyph !== 'glow' && <Glyph expr={expr} tint={e.tint} gid={gid} />}
      {/* 表情标签单独一行（右上角），不与底栏的岗位文字同行 */}
      <rect x={8} y={10} width={184} height={24} rx={4} fill="#000" opacity={0.55} />
      <text x={184} y={27} fontSize={14} fill={e.tint} textAnchor="end" fontWeight={700}>
        {e.zh} · {expr}
      </text>
      <rect x={0} y={240} width={200} height={60} fill="#000" opacity={0.6} />
      <text x={12} y={264} fontSize={22} fill="#fff" fontWeight={700}>
        {c.name}
      </text>
      <text x={12} y={286} fontSize={13} fill="#cbd5e1">
        {c.role}
      </text>
      <rect x={1} y={1} width={198} height={298} rx={6} fill="none" stroke={e.tint} strokeWidth={2} opacity={0.8} />
    </svg>
  );
}
