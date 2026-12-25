export function StatusBadge({
  label,
  tone = 'slate',
  imageSrc,
}: {
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
  imageSrc?: string;
}) {
  const classes = {
    emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200/90',
    amber: 'bg-amber-50 text-amber-800 ring-amber-300/90',
    rose: 'bg-rose-50 text-rose-800 ring-rose-200/90',
    indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-200/90',
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full py-0.5 text-xs font-bold capitalize ring-1 ring-inset shadow-2xs ${
        imageSrc ? 'pl-1 pr-2.5' : 'px-2.5'
      } ${classes[tone]}`}
    >
      {imageSrc && (
        <img
          src={imageSrc}
          alt={label}
          className="h-4.5 w-4.5 shrink-0 rounded-[5px] object-cover"
        />
      )}
      {label}
    </span>
  );
}

export function StockLevelBadge({ qty, minQty }: { qty: number; minQty: number }) {
  if (qty <= 0) {
    return <StatusBadge label="Out of Stock" tone="rose" imageSrc="/images/status-out.svg" />;
  }
  if (qty <= minQty) {
    return <StatusBadge label="Low Stock" tone="amber" imageSrc="/images/status-low.svg" />;
  }
  return <StatusBadge label="In Stock" tone="emerald" imageSrc="/images/status-ok.svg" />;
}
