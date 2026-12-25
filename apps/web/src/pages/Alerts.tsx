import { useEffect, useState } from 'react';
import {
  MessageCircle,
  RefreshCw,
  Send,
  LogOut,
  Loader2,
} from 'lucide-react';
import type { SettingsMap, WhatsAppAlert, WhatsAppStatus } from '../types';
import { api, formatDateTime } from '../api';
import { StatusBadge } from '../components/StatusBadge';

interface AlertsProps {
  settings: SettingsMap;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  onStatusChange: (status: { waConnected: boolean; waReachable: boolean }) => void;
}

export function Alerts({ settings, notify, onStatusChange }: AlertsProps) {
  const [wa, setWa] = useState<WhatsAppStatus | null>(null);
  const [alerts, setAlerts] = useState<WhatsAppAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [testNumber, setTestNumber] = useState(settings.whatsapp_alert_numbers?.split(',')[0]?.trim() || '');
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [serverKey, setServerKey] = useState('');
  const [savingServer, setSavingServer] = useState(false);
  const [showServerForm, setShowServerForm] = useState(false);

  const loadStatus = async () => {
    try {
      const s = await api.getWhatsAppStatus();
      setWa(s);
      onStatusChange({ waConnected: s.connected, waReachable: s.reachable });
    } catch {
      setWa({ reachable: false, connected: false, status: 'offline' });
      onStatusChange({ waConnected: false, waReachable: false });
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sRes, aRes] = await Promise.all([api.getWhatsAppStatus(), api.getAlerts()]);
      setWa(sRes);
      if (sRes.serviceUrl) setServerUrl(sRes.serviceUrl);
      setAlerts(aRes.alerts);
      onStatusChange({ waConnected: sRes.connected, waReachable: sRes.reachable });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTest(true);
    try {
      const res = await api.sendTestAlert(testNumber.trim() || undefined);
      if (res.result.sent > 0) {
        notify('success', 'Test WhatsApp message sent!');
      } else {
        notify('warning', res.result.details[0]?.error || 'Message was not sent');
      }
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to send test alert');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendSummary = async () => {
    setSendingSummary(true);
    try {
      const res = await api.sendLowStockSummary();
      if (!res.result) {
        notify('info', res.message || 'All products are well-stocked!');
      } else if (res.result.sent > 0) {
        notify('success', `Low-stock summary sent for ${res.count} items!`);
      } else {
        notify('warning', res.result.details[0]?.error || 'Could not send summary');
      }
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to send summary');
    } finally {
      setSendingSummary(false);
    }
  };

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverUrl.trim()) {
      notify('warning', 'Please enter your WhatsApp server URL');
      return;
    }
    setSavingServer(true);
    try {
      await api.saveWhatsAppConfig({
        url: serverUrl.trim(),
        ...(serverKey.trim() ? { apiKey: serverKey.trim() } : {}),
      });
      setServerKey('');
      setShowServerForm(false);
      notify('success', 'WhatsApp server URL saved! Checking connection...');
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save server URL');
    } finally {
      setSavingServer(false);
    }
  };

  const handleLogout = async () => {
    if (!confirm('Disconnect this WhatsApp device and generate a new QR code?')) return;
    setLoggingOut(true);
    try {
      await api.logoutWhatsApp();
      notify('info', 'Logged out. Generating a new QR code...');
      setTimeout(loadStatus, 1500);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Logout failed');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            WhatsApp Alerts
          </h1>
          <p className="text-sm text-slate-500">
            Scan the QR code once with WhatsApp → Linked Devices. Low-stock alerts send automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Baileys Connection Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs lg:col-span-5">
          <div className="flex items-center gap-3">
            <img
              src="/images/whatsapp-badge.svg"
              alt="WhatsApp Alerts"
              className={`h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-slate-200 ${
                wa?.connected ? '' : 'grayscale opacity-75'
              }`}
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {wa?.connected
                  ? 'WhatsApp Connected'
                  : wa?.reachable
                    ? 'Waiting for QR Scan'
                    : 'WhatsApp Offline'}
              </h2>
              <p className="text-xs text-slate-500">
                {wa?.connected
                  ? `Linked to +${wa.phone || 'device'}${wa.name ? ` (${wa.name})` : ''}`
                  : wa?.reachable
                    ? `Status: ${wa.status}`
                    : wa?.error || 'Start the app using start.bat'}
              </p>
            </div>
          </div>

          <div className="mt-5">
            {wa?.connected ? (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900">
                <p>
                  WhatsApp is connected and ready to send automatic low-stock alerts and customer
                  invoice receipts.
                </p>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {loggingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
                  Disconnect / Switch Number
                </button>
              </div>
            ) : wa?.qrDataUrl ? (
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
                <img
                  src={wa.qrDataUrl}
                  alt="WhatsApp Baileys QR Code"
                  className="h-52 w-52 sm:h-60 sm:w-60 rounded-xl bg-white p-2 shadow-sm"
                />
                <p className="mt-3 text-xs font-medium text-slate-700">
                  Open WhatsApp on your phone → Settings → Linked Devices → Link a Device
                </p>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">
                    {wa?.configured === false
                      ? 'Connect your 24/7 WhatsApp server'
                      : 'WhatsApp server is not reachable'}
                  </p>
                  <p className="text-slate-500">
                    {wa?.configured === false
                      ? 'To send alerts & PDF invoices from the live website even when your PC is off, paste your WhatsApp server link below (free/cheap host like Render).'
                      : wa?.error || 'Make sure your WhatsApp server is running, then tap Refresh Status.'}
                  </p>
                </div>

                {(wa?.configured === false || showServerForm) ? (
                  <form onSubmit={handleSaveServer} className="space-y-2.5 pt-1">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700">
                        WhatsApp Server URL
                      </label>
                      <input
                        type="text"
                        value={serverUrl}
                        onChange={(e) => setServerUrl(e.target.value)}
                        placeholder="https://gurukrupa-whatsapp.onrender.com"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700">
                        API Key (optional)
                      </label>
                      <input
                        type="password"
                        value={serverKey}
                        onChange={(e) => setServerKey(e.target.value)}
                        placeholder="Leave blank if not set"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingServer}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingServer && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save &amp; Connect WhatsApp
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowServerForm(true)}
                    className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Change Server URL
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Actions Card */}
        <div className="space-y-4 sm:space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Send Test Message</h2>
            <form onSubmit={handleSendTest} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={testNumber}
                onChange={(e) => setTestNumber(e.target.value)}
                placeholder="Phone (e.g. 9876543210) or group JID"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingTest}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {sendingTest ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send Test
              </button>
            </form>
            <p className="text-xs text-slate-500">
              Alert recipients:{' '}
              <strong className="text-slate-800">
                {[
                  settings.alert_connected_device !== 'false'
                    ? wa?.phone
                      ? `Connected device (+${wa.phone})`
                      : 'Connected device'
                    : null,
                  settings.whatsapp_alert_numbers?.trim() || null,
                ]
                  .filter(Boolean)
                  .join(', ') || '(None yet — enable in Settings)'}
              </strong>
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-amber-950">Broadcast Low-Stock Summary</h2>
              <p className="mt-0.5 text-xs text-amber-800">
                Sends one consolidated WhatsApp message listing every product currently at or below its
                minimum stock level.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSendSummary}
              disabled={sendingSummary}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {sendingSummary ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4" />
              )}
              Send Summary Now
            </button>
          </div>
        </div>
      </div>

      {/* Alert Log Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">WhatsApp Alert Log</h2>
        </div>
        {alerts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No alerts sent yet.</div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {alerts.map((a) => (
                <div key={a.id} className="space-y-1.5 px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge
                        label={a.alert_type.replace('_', ' ')}
                        tone={
                          a.alert_type === 'out_of_stock'
                            ? 'rose'
                            : a.alert_type === 'low_stock'
                              ? 'amber'
                              : a.alert_type === 'bill'
                                ? 'indigo'
                                : a.alert_type === 'backup'
                                  ? 'emerald'
                                  : 'slate'
                        }
                      />
                      <StatusBadge
                        label={a.status}
                        tone={
                          a.status === 'sent'
                            ? 'emerald'
                            : a.status === 'failed'
                              ? 'rose'
                              : 'amber'
                        }
                      />
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(a.created_at)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{a.product_name || '-'}</p>
                  <p className="text-xs font-mono text-slate-600">To: {a.recipient}</p>
                  <p className="text-xs text-slate-500 break-words leading-snug">
                    {a.error_message || a.message.replace(/\n/g, ' ')}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Time</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Item / Ref</th>
                    <th className="px-3 py-3">Recipient</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alerts.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(a.created_at)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <StatusBadge
                          label={a.alert_type.replace('_', ' ')}
                          tone={
                            a.alert_type === 'out_of_stock'
                              ? 'rose'
                              : a.alert_type === 'low_stock'
                                ? 'amber'
                                : a.alert_type === 'bill'
                                  ? 'indigo'
                                  : a.alert_type === 'backup'
                                    ? 'emerald'
                                    : 'slate'
                          }
                        />
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-800">{a.product_name || '-'}</td>
                      <td className="px-3 py-3 text-xs text-slate-600">{a.recipient}</td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          label={a.status}
                          tone={
                            a.status === 'sent'
                              ? 'emerald'
                              : a.status === 'failed'
                                ? 'rose'
                                : 'amber'
                          }
                        />
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">
                        {a.error_message || a.message.replace(/\n/g, ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
