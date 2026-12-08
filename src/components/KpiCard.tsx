import React from 'react';
import { DataLabel, TransparencyTag } from './DataLabel';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  tag?: TransparencyTag;
  delta?: { text: string; tone: 'positive' | 'negative' | 'neutral' };
}

export const KpiCard: React.FC<KpiCardProps> = ({ title, value, subtitle, tag, delta }) => {
  const deltaColor =
    delta?.tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : delta?.tone === 'negative'
        ? 'text-rose-700 dark:text-rose-400'
        : 'text-slate-600 dark:text-slate-400';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-2 min-w-0">
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug">{title}</div>
      </div>
      <div className="text-xl sm:text-[22px] font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums tracking-tight whitespace-nowrap">
        {value}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
          {delta && (
            <span className={`font-medium font-mono tabular-nums whitespace-nowrap ${deltaColor}`}>
              {delta.text}
            </span>
          )}
          {delta && subtitle && <span aria-hidden="true">·</span>}
          {subtitle && <span className="truncate">{subtitle}</span>}
        </div>
        {tag && <DataLabel label={tag} />}
      </div>
    </div>
  );
};
