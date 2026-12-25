import { LogOut, Menu, X } from 'lucide-react';
import type { PageKey } from '../types';

interface SidebarProps {
  active: PageKey;
  onSelect: (page: PageKey) => void;
  lowStockCount: number;
  waConnected: boolean;
  waReachable: boolean;
  shopName: string;
  userEmail?: string;
  onLogout?: () => void;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ key: PageKey; label: string; image: string }>;
}> = [
  {
    title: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', image: '/images/nav-dashboard.svg' },
    ],
  },
  {
    title: 'Sales & Billing',
    items: [
      { key: 'billing', label: 'New Bill (POS)', image: '/images/nav-billing.svg' },
      { key: 'bills', label: 'Bills & Invoices', image: '/images/nav-bills.svg' },
      { key: 'customers', label: 'Customers', image: '/images/nav-customers.svg' },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { key: 'products', label: 'Products & Stock', image: '/images/nav-products.svg' },
      { key: 'stock', label: 'Stock History', image: '/images/nav-history.svg' },
    ],
  },
  {
    title: 'System',
    items: [
      { key: 'alerts', label: 'WhatsApp Alerts', image: '/images/nav-alerts.svg' },
      { key: 'settings', label: 'Settings', image: '/images/nav-settings.svg' },
    ],
  },
];

export function Sidebar({
  active,
  onSelect,
  lowStockCount,
  waConnected,
  waReachable,
  shopName,
  userEmail,
  onLogout,
  mobileOpen,
  onToggleMobile,
}: SidebarProps) {
  const waDot = waConnected
    ? 'bg-emerald-500'
    : waReachable
      ? 'bg-amber-400'
      : 'bg-slate-400';
  const waLabel = waConnected
    ? 'Connected'
    : waReachable
      ? 'Scan QR to Link'
      : 'Offline';

  const content = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/logo.jpg"
            alt="GuruKrupa Autoparts Logo"
            className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/15 shadow-sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">
              {shopName || 'Gurukrupa Auto Parts'}
            </p>
            <p className="text-[11px] text-slate-400">All Truck Spares & Parts</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {group.title}
            </p>
            {group.items.map((item) => {
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelect(item.key);
                    if (mobileOpen) onToggleMobile();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <img
                    src={item.image}
                    alt={item.label}
                    className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                  />
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.key === 'products' && lowStockCount > 0 && (
                    <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950">
                      {lowStockCount}
                    </span>
                  )}
                  {item.key === 'alerts' && (
                    <span className={`h-2.5 w-2.5 rounded-full ${waDot}`} title={waLabel} />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="space-y-2.5 border-t border-slate-800 p-4">
        <button
          type="button"
          onClick={() => {
            onSelect('alerts');
            if (mobileOpen) onToggleMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl bg-slate-900 px-3 py-2.5 text-left transition hover:bg-slate-800"
        >
          <img
            src="/images/whatsapp-badge.svg"
            alt="WhatsApp"
            className={`h-8 w-8 shrink-0 rounded-lg object-cover ${waConnected ? '' : 'grayscale opacity-70'}`}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">WhatsApp Status</p>
            <p className="truncate text-[11px] text-slate-400">{waLabel}</p>
          </div>
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${waDot}`} />
        </button>

        {onLogout && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Signed in
              </p>
              <p className="truncate text-[11px] font-medium text-slate-300" title={userEmail}>
                {userEmail || 'Admin'}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-500/30 transition hover:bg-rose-600 hover:text-white"
              title="Logout"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        )}

        <p className="text-center text-[11px] text-slate-500">
          Designed by{' '}
          <a
            href="https://portfolio-prajapati-nine.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold tracking-wide text-amber-400 hover:text-amber-300 hover:underline"
          >
            AHD
          </a>
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block no-print">{content}</aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-3.5 backdrop-blur lg:hidden no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.jpg"
            alt="GuruKrupa Autoparts Logo"
            className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
          />
          <span className="truncate text-sm font-bold text-slate-900">
            {shopName || 'Gurukrupa Auto Parts'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onSelect('alerts')}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
        >
          <span className={`h-2 w-2 rounded-full ${waDot}`} />
          {waConnected ? 'WA On' : waReachable ? 'Link WA' : 'WA Off'}
        </button>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden safe-bottom no-print">
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {(
            [
              { key: 'dashboard', label: 'Home', image: '/images/nav-dashboard.svg' },
              { key: 'billing', label: 'New Bill', image: '/images/nav-billing.svg' },
              { key: 'bills', label: 'Bills', image: '/images/nav-bills.svg' },
              { key: 'products', label: 'Stock', image: '/images/nav-products.svg' },
            ] as const
          ).map((tab) => {
            const isActive = active === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelect(tab.key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold transition active:scale-95 ${
                  isActive ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                <img
                  src={tab.image}
                  alt={tab.label}
                  className={`h-7 w-7 rounded-lg object-cover transition ${
                    isActive ? 'ring-2 ring-indigo-600 scale-105' : 'opacity-85'
                  }`}
                />
                <span>{tab.label}</span>
                {tab.key === 'products' && lowStockCount > 0 && (
                  <span className="absolute right-2.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onToggleMobile}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold transition ${
              ['stock', 'customers', 'alerts', 'settings'].includes(active)
                ? 'text-indigo-600'
                : 'text-slate-500'
            }`}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl">
              <Menu className="h-4 w-4" />
            </div>
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden no-print">
          <div className="w-72 max-w-[82vw] shadow-2xl">{content}</div>
          <div className="flex-1 bg-slate-900/50" onClick={onToggleMobile} />
        </div>
      )}
    </>
  );
}
