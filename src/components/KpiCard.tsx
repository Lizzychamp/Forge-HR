import type { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  subtext: string;
  accent?: 'orange' | 'neutral' | 'emerald' | 'amber' | 'rose';
  icon?: ReactNode;
}

const ACCENT_ICON_STYLES: Record<NonNullable<KpiCardProps['accent']>, string> = {
  orange: 'bg-[#FFF0E5] text-[#FF6B00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]',
  neutral: 'bg-neutral-100 text-[#171717] dark:bg-neutral-800 dark:text-neutral-200',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400',
};

export function KpiCard({
  label,
  value,
  subtext,
  accent = 'neutral',
  icon,
}: KpiCardProps) {
  return (
    <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug">
          {label}
        </span>
        {icon && (
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_ICON_STYLES[accent]}`}
          >
            {icon}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <div className="font-display font-bold text-2xl tracking-tight text-[#171717] dark:text-[#F8F9FC] tabular-nums">
          {value}
        </div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
          {subtext}
        </div>
      </div>
    </div>
  );
}
