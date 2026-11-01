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

/** 事件严重度标识 */
export function SeverityDot({ severity }: { severity: 1 | 2 | 3 | 4 }) {
  const map = { 1: '#56657c', 2: '#35d0ba', 3: '#f0b429', 4: '#ff5c4d' } as const;
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className="h-2 w-2 rounded-full" style={{ background: map[severity], boxShadow: severity >= 3 ? `0 0 6px ${map[severity]}66` : undefined }} />
    </span>
  );
}
