import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { PageKey, SettingsMap } from './types';
import { api, setOnUnauthorized } from './api';
import { Sidebar } from './components/Sidebar';
import { ToastContainer, type ToastItem } from './components/Toast';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Billing } from './pages/Billing';
import { Bills } from './pages/Bills';
import { Products } from './pages/Products';
import { StockMovements } from './pages/StockMovements';
import { Customers } from './pages/Customers';
import { Alerts } from './pages/Alerts';
import { Settings } from './pages/Settings';

let toastCounter = 1;

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [page, setPage] = useState<PageKey>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settings, setSettings] = useState<SettingsMap>({
    shop_name: 'Gurukrupa Auto Parts',
    shop_tagline: 'All Truck Spares & Parts',
    currency_symbol: '₹',
  });
  const [lowStockCount, setLowStockCount] = useState(0);
  const [waConnected, setWaConnected] = useState(false);
  const [waReachable, setWaReachable] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = toastCounter++;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const [sRes, dRes] = await Promise.all([api.getSettings(), api.dashboard()]);
      setSettings(sRes.settings);
      setLowStockCount(dRes.kpis.alertTotalCount);
      setWaConnected(dRes.whatsapp.connected);
      setWaReachable(dRes.whatsapp.reachable);
    } catch {
      // Initial load may show individual page error when Worker is offline
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUserEmail(null);
    });
    return () => setOnUnauthorized(null);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (!active) return;
        if (res.authenticated) {
          setUserEmail(res.email);
        }
      })
      .catch(() => {
        if (active) setUserEmail(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (userEmail) {
      refreshMeta();
    }
  }, [userEmail, refreshMeta]);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setUserEmail(null);
    setMobileOpen(false);
    setPage('dashboard');
    notify('info', 'Logged out successfully.');
  }, [notify]);

  if (authChecking) {
    return (
      <div className="flex h-full items-center justify-center bg-[#141916] text-white">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logo.jpg"
            alt="Gurukrupa Auto Parts"
            className="h-16 w-16 rounded-2xl object-cover ring-2 ring-[#c47919]/60"
          />
          <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
        </div>
      </div>
    );
  }

  if (!userEmail) {
    return (
      <>
        <Login
          onSuccess={(email) => {
            setUserEmail(email);
            setPage('dashboard');
            notify('success', 'Welcome to Gurukrupa Auto Parts!');
          }}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const currency = settings.currency_symbol || '₹';

  return (
    <div className="flex h-full bg-slate-50">
      <Sidebar
        active={page}
        onSelect={setPage}
        lowStockCount={lowStockCount}
        waConnected={waConnected}
        waReachable={waReachable}
        shopName={settings.shop_name || 'Gurukrupa'}
        userEmail={userEmail}
        onLogout={handleLogout}
        mobileOpen={mobileOpen}
        onToggleMobile={() => setMobileOpen((v) => !v)}
      />

      <main className="flex-1 overflow-x-hidden overflow-y-auto pt-14 pb-28 lg:pt-0 lg:pb-6">
        <div className="mx-auto max-w-[1440px] px-3 py-3.5 sm:px-6 sm:py-6 lg:px-8">
          {page === 'dashboard' && (
            <Dashboard
              currency={currency}
              onNavigate={setPage}
              notify={notify}
              onCountsChange={({ lowStockCount: l, waConnected: c, waReachable: r }) => {
                setLowStockCount(l);
                setWaConnected(c);
                setWaReachable(r);
              }}
            />
          )}
          {page === 'billing' && (
            <Billing settings={settings} notify={notify} onDataChanged={refreshMeta} />
          )}
          {page === 'bills' && (
            <Bills settings={settings} notify={notify} onDataChanged={refreshMeta} />
          )}
          {page === 'products' && (
            <Products currency={currency} notify={notify} onDataChanged={refreshMeta} />
          )}
          {page === 'stock' && <StockMovements notify={notify} />}
          {page === 'customers' && <Customers currency={currency} notify={notify} />}
          {page === 'alerts' && (
            <Alerts
              settings={settings}
              notify={notify}
              onStatusChange={({ waConnected: c, waReachable: r }) => {
                setWaConnected(c);
                setWaReachable(r);
              }}
            />
          )}
          {page === 'settings' && (
            <Settings
              settings={settings}
              onSaved={setSettings}
              onDataCleared={refreshMeta}
              notify={notify}
            />
          )}

          <footer className="mt-8 border-t border-slate-200/80 pt-4 text-center text-xs text-slate-500 no-print">
            Designed by{' '}
            <a
              href="https://portfolio-prajapati-nine.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold tracking-wide text-indigo-700 hover:text-amber-600 hover:underline"
            >
              AHD
            </a>
          </footer>
        </div>
      </main>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
