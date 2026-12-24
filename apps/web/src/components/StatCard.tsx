import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon?: LucideIcon;
  imageSrc?: string;
  imageAlt?: string;
  tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
  onClick?: () => void;
}

const TONE_MAP = {
  indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  imageSrc,
  imageAlt,
  tone = 'indigo',
  onClick,
}: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs transition active:scale-[0.99] ${
        onClick ? 'cursor-pointer hover:border-indigo-300 hover:shadow-sm' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 leading-tight">
            {title}
          </p>
          <p className="mt-1.5 sm:mt-2 truncate text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 line-clamp-2 sm:truncate text-[11px] sm:text-xs text-slate-500 leading-snug">
              {subtitle}
            </p>
          )}
        </div>
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={imageAlt || title}
            className="h-9 w-9 sm:h-13 sm:w-13 shrink-0 rounded-xl object-cover ring-1 ring-slate-200 shadow-xs"
          />
        ) : Icon ? (
          <div
            className={`flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${TONE_MAP[tone]}`}
          >
            <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
