export function StatusBadge({
  label,
  tone = 'slate',
}: {
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
}) {
  const classes = {
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-700 ring-amber-200',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200',
    indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${classes[tone]}`}
    >
      {label}
    </span>
  );
}

export function StockLevelBadge({ qty, minQty }: { qty: number; minQty: number }) {
  if (qty <= 0) {
    return <StatusBadge label="Out of Stock" tone="rose" />;
  }
  if (qty <= minQty) {
    return <StatusBadge label="Low Stock" tone="amber" />;
  }
  return <StatusBadge label="In Stock" tone="emerald" />;
}
