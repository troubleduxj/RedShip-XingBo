/* 控制台面板外框与空态（船员监测 / 导播台共用） */
import React from 'react';

export function Panel({ title, en, right, children }: { title: string; en: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel panel-corners panel-glow flex min-w-0 flex-col">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="truncate text-[13px] font-medium text-ash-100">{title}</h2>
          <span className="micro-label hidden truncate sm:inline">{en}</span>
        </div>
        {right}
      </header>
      <div className="min-w-0 flex-1 p-3">{children}</div>
    </section>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="micro-label py-6 text-center">{text}</div>;
}
