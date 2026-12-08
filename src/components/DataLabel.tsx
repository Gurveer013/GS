import React from 'react';

export type TransparencyTag =
  | 'Actual Data'
  | 'Calculated Result'
  | 'AI Interpretation'
  | 'Prediction'
  | 'Estimated Opportunity'
  | 'Hypothetical Simulation'
  | 'Insufficient Data'
  | 'Sample Dataset';

export const DataLabel: React.FC<{ label: TransparencyTag | string }> = ({ label }) => {
  const colorMap: Record<string, string> = {
    'Actual Data': 'text-emerald-700 dark:text-emerald-400',
    'Calculated Result': 'text-blue-700 dark:text-blue-400',
    'AI Interpretation': 'text-indigo-700 dark:text-indigo-400',
    Prediction: 'text-amber-700 dark:text-amber-400',
    'Estimated Opportunity': 'text-teal-700 dark:text-teal-400',
    'Hypothetical Simulation': 'text-slate-600 dark:text-slate-300',
    'Insufficient Data': 'text-rose-700 dark:text-rose-400',
    'Sample Dataset': 'text-amber-700 dark:text-amber-400',
  };

  return (
    <span className={`text-[11px] font-medium tracking-tight whitespace-nowrap shrink-0 ${colorMap[label] || 'text-slate-500 dark:text-slate-400'}`}>
      {label}
    </span>
  );
};

export const EmptyStateBlock: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
    <p className="mt-2 max-w-lg mx-auto text-sm text-slate-600 dark:text-slate-400">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
