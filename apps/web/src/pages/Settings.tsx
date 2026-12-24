import { useEffect, useState } from 'react';
import { Save, Loader2, Trash2, Download, Upload, CloudUpload, RotateCcw, RefreshCw, Send, Clock, Lock } from 'lucide-react';
import type { SettingsMap } from '../types';
import { api, formatDateTime } from '../api';

interface SettingsProps {
  settings: SettingsMap;
  onSaved: (next: SettingsMap) => void;
  onDataCleared: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

export function Settings({ settings, onSaved, onDataCleared, notify }: SettingsProps) {
  const [form, setForm] = useState<SettingsMap>(settings);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [backups, setBackups] = useState<Array<{ filename: string; size: number; uploaded: string }>>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [savingBackup, setSavingBackup] = useState(false);
  const [sendingWaBackup, setSendingWaBackup] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const loadBackups = async () => {
    setLoadingBackups(true);
    try {
      const res = await api.listBackups();
      setBackups(res.backups);
    } catch {
      // ignore initial error
    } finally {
      setLoadingBackups(false);
    }
  };

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    loadBackups();
  }, []);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatTime12 = (hhmm: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((hhmm || '').trim());
    if (!m) return '8:00 PM IST';
    const h = Number.parseInt(m[1], 10);
    const min = m[2];
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${min} ${suffix} IST`;
  };

  const handleSaveBackupSchedule = async () => {
    setSavingSchedule(true);
    try {
      const res = await api.saveSettings({
        auto_backup_enabled: form.auto_backup_enabled !== 'false' ? 'true' : 'false',
        auto_backup_time: form.auto_backup_time || '20:00',
        auto_backup_whatsapp_number: (form.auto_backup_whatsapp_number || '917203008708').trim(),
      });
      onSaved(res.settings);
      notify(
        'success',
        `Auto-backup schedule saved (${formatTime12(res.settings.auto_backup_time || '20:00')} → ${res.settings.auto_backup_whatsapp_number || '917203008708'}).`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save schedule');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSendBackupWhatsApp = async () => {
    const target = (form.auto_backup_whatsapp_number || '917203008708').trim();
    setSendingWaBackup(true);
    try {
      const res = await api.sendBackupWhatsApp(target);
      if (res.sent > 0) {
        notify('success', `Backup file ${res.filename} sent on WhatsApp to ${target}!`);
      } else {
        notify('warning', res.details?.[0]?.error || 'Backup saved, but WhatsApp send failed');
      }
      const sRes = await api.getSettings();
      onSaved(sRes.settings);
      loadBackups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to send backup on WhatsApp');
    } finally {
      setSendingWaBackup(false);
    }
  };

  const handleSaveCloudBackup = async () => {
    setSavingBackup(true);
    try {
      const res = await api.saveBackup();
      notify(
        'success',
        `Backup saved (${res.counts.products} products, ${res.counts.bills} bills).`
      );
      loadBackups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create backup');
    } finally {
      setSavingBackup(false);
    }
  };

  const handleRestoreSaved = async (filename: string) => {
    if (
      !confirm(
        `Restore "${filename}"? This will replace your current products, bills, customers & settings with this backup.`
      )
    ) {
      return;
    }
    setRestoringKey(filename);
    try {
      const res = await api.restoreBackupFromSaved(filename);
      onDataCleared();
      notify(
        'success',
        `Restored ${res.counts.products} products & ${res.counts.bills} bills!`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setRestoringKey(null);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      !confirm(
        `Restore from "${file.name}"? This will replace your current data with this backup file.`
      )
    ) {
      return;
    }
    setRestoringKey('file');
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api.restoreBackupFromJson(parsed);
      onDataCleared();
      notify(
        'success',
        `Restored ${res.counts.products} products & ${res.counts.bills} bills!`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Invalid backup file');
    } finally {
      setRestoringKey(null);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    if (!confirm(`Delete backup "${filename}"?`)) return;
    try {
      await api.deleteBackup(filename);
      notify('info', 'Backup deleted');
      loadBackups();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete backup');
    }
  };

  const set = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 6) {
      notify('warning', 'Enter current password and a new password (at least 6 characters).');
      return;
    }
    setChangingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      notify('success', 'Login password updated successfully!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveSettings(form);
      onSaved(res.settings);
      notify('success', 'Settings saved successfully!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Configure shop details for invoices, billing rules, and WhatsApp low-stock alerts.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4 sm:space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Business & Invoice Details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Shop / Business Name</label>
              <input
                type="text"
                value={form.shop_name || ''}
                onChange={(e) => set('shop_name', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Tagline</label>
              <input
                type="text"
                value={form.shop_tagline || ''}
                onChange={(e) => set('shop_tagline', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Address</label>
              <input
                type="text"
                value={form.shop_address || ''}
                onChange={(e) => set('shop_address', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">City & State</label>
              <input
                type="text"
                value={form.shop_city || ''}
                onChange={(e) => set('shop_city', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Phone</label>
              <input
                type="text"
                value={form.shop_phone || ''}
                onChange={(e) => set('shop_phone', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={form.shop_email || ''}
                onChange={(e) => set('shop_email', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">GSTIN</label>
              <input
                type="text"
                value={form.shop_gstin || ''}
                onChange={(e) => set('shop_gstin', e.target.value.toUpperCase())}
                placeholder="e.g. 24FSTPD1640F1ZV"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">PAN (auto from GSTIN if blank)</label>
              <input
                type="text"
                value={form.shop_pan || ''}
                onChange={(e) => set('shop_pan', e.target.value.toUpperCase())}
                placeholder="e.g. FSTPD1640F"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">MSME / Udyam Type</label>
              <input
                type="text"
                value={form.shop_msme_type || ''}
                onChange={(e) => set('shop_msme_type', e.target.value)}
                placeholder="e.g. Micro"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">MSME / Udyam No.</label>
              <input
                type="text"
                value={form.shop_msme_no || ''}
                onChange={(e) => set('shop_msme_no', e.target.value)}
                placeholder="e.g. GJ25 0068141"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Place of Supply (State)</label>
              <input
                type="text"
                value={form.shop_state || ''}
                onChange={(e) => set('shop_state', e.target.value)}
                placeholder="e.g. Gujarat"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">State Code</label>
              <input
                type="text"
                value={form.shop_state_code || ''}
                onChange={(e) => set('shop_state_code', e.target.value)}
                placeholder="e.g. 24"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Invoice Prefix</label>
                <input
                  type="text"
                  value={form.invoice_prefix || 'GK'}
                  onChange={(e) => set('invoice_prefix', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Currency</label>
                <input
                  type="text"
                  value={form.currency_symbol || '₹'}
                  onChange={(e) => set('currency_symbol', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Bank / UPI Details (printed on invoice)</label>
              <input
                type="text"
                value={form.bank_details || ''}
                onChange={(e) => set('bank_details', e.target.value)}
                placeholder="e.g. Bank Name, A/C No, IFSC, UPI ID"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Invoice Footer Note</label>
              <textarea
                rows={2}
                value={form.invoice_footer || ''}
                onChange={(e) => set('invoice_footer', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            WhatsApp Low-Stock Alert Settings
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">
                Alert Recipient Numbers (comma-separated, supports WhatsApp group JIDs)
              </label>
              <input
                type="text"
                value={form.whatsapp_alert_numbers || ''}
                onChange={(e) => set('whatsapp_alert_numbers', e.target.value)}
                placeholder="e.g. 9876543210, 919825011223, 1203630xxxx@g.us"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Default Country Code (no + sign)
              </label>
              <input
                type="text"
                value={form.whatsapp_country_code || '91'}
                onChange={(e) => set('whatsapp_country_code', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Reminder Loop Interval (minutes)
              </label>
              <input
                type="number"
                min="1"
                value={form.alert_loop_minutes || '5'}
                onChange={(e) => set('alert_loop_minutes', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Alert Cooldown (minutes, 0 = alert every time)
              </label>
              <input
                type="number"
                min="0"
                value={form.alert_cooldown_minutes || '0'}
                onChange={(e) => set('alert_cooldown_minutes', e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.alert_loop_enabled !== 'false'}
                onChange={(e) => set('alert_loop_enabled', e.target.checked ? 'true' : 'false')}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Enable 5-min repeating WhatsApp & Dashboard alert loop
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.auto_whatsapp_alert !== 'false'}
                onChange={(e) => set('auto_whatsapp_alert', e.target.checked ? 'true' : 'false')}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Auto-send WhatsApp alert when stock drops low
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.alert_connected_device !== 'false'}
                onChange={(e) => set('alert_connected_device', e.target.checked ? 'true' : 'false')}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Also send product alerts to connected WhatsApp device
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.allow_negative_stock === 'true'}
                onChange={(e) => set('allow_negative_stock', e.target.checked ? 'true' : 'false')}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Allow billing even when stock qty reaches 0
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 sm:py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Settings
          </button>
        </div>
      </form>

      {/* Backup & Restore */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Backup & Restore</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Save a full copy of your products, bills, customers, stock history, and settings — or
              restore anytime.
            </p>
          </div>
          <div className="grid w-full sm:w-auto grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveCloudBackup}
              disabled={savingBackup}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingBackup ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              Save Backup
            </button>
            <a
              href="/api/backup/export"
              download
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download File
            </a>
            <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
              {restoringKey === 'file' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Restore File
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleRestoreFile}
              />
            </label>
          </div>
        </div>

        {/* Automatic Daily WhatsApp Backup */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-emerald-950">
                Automatic Daily WhatsApp Backup
              </h3>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
              <input
                type="checkbox"
                checked={form.auto_backup_enabled !== 'false'}
                onChange={(e) => set('auto_backup_enabled', e.target.checked ? 'true' : 'false')}
                className="h-4 w-4 rounded border-emerald-300 text-emerald-700"
              />
              Enabled ({formatTime12(form.auto_backup_time || '20:00')})
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Daily Backup Time (IST)
              </label>
              <input
                type="time"
                value={form.auto_backup_time || '20:00'}
                onChange={(e) => set('auto_backup_time', e.target.value)}
                className="mt-1 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Currently set to <strong>{formatTime12(form.auto_backup_time || '20:00')}</strong> (change to 08:00 for morning or 20:00 for night).
              </p>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Send Backup File To (WhatsApp No.)
              </label>
              <input
                type="text"
                value={form.auto_backup_whatsapp_number ?? '917203008708'}
                onChange={(e) => set('auto_backup_whatsapp_number', e.target.value)}
                placeholder="917203008708"
                className="mt-1 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-mono"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Include country code (e.g. 917203008708). Sends full JSON backup file.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-slate-600">
              {settings.auto_backup_last_status
                ? `Last: ${settings.auto_backup_last_status}`
                : 'No automatic backup sent yet today.'}
            </p>
            <div className="flex w-full sm:w-auto flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveBackupSchedule}
                disabled={savingSchedule}
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 sm:py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                {savingSchedule ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Schedule
              </button>
              <button
                type="button"
                onClick={handleSendBackupWhatsApp}
                disabled={sendingWaBackup}
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {sendingWaBackup ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send Backup to WhatsApp Now
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Saved Backups ({backups.length})
            </span>
            <button
              type="button"
              onClick={loadBackups}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className={`h-3 w-3 ${loadingBackups ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          {backups.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-400">
              No saved backups yet. Click <strong>Save Backup</strong> to create your first snapshot.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {backups.map((b) => (
                <div
                  key={b.filename}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">{b.filename}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(b.uploaded)} · {formatBytes(b.size)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`/api/backup/download/${encodeURIComponent(b.filename)}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      title="Download"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      disabled={restoringKey === b.filename}
                      onClick={() => handleRestoreSaved(b.filename)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-50"
                      title="Restore this backup"
                    >
                      {restoringKey === b.filename ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBackup(b.filename)}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                      title="Delete backup"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Account Security: Change Login Password */}
      <form
        onSubmit={handleChangePassword}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-indigo-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Change Login Password</h2>
            <p className="text-xs text-slate-500">
              Update the password for your admin account.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-slate-700">Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={changingPassword}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {changingPassword ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Update Password
          </button>
        </div>
      </form>

      {/* Danger Zone: One-Click Clear Dummy Data */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50/60 p-4 sm:p-5">
        <div>
          <h3 className="text-sm font-bold text-rose-900">Remove All Dummy / Sample Data</h3>
          <p className="mt-0.5 text-xs text-rose-700">
            Deletes all products, categories, customers, bills, stock history & alert logs while
            keeping your Shop Settings, WhatsApp Settings, and <strong>all Saved Backups</strong> safe.
          </p>
        </div>
        <button
          type="button"
          disabled={clearing}
          onClick={async () => {
            if (
              !confirm(
                'Delete ALL products, categories, customers, bills, stock movements, and alert logs?\n\nYour Settings and Saved Backups will NOT be removed.'
              )
            ) {
              return;
            }
            setClearing(true);
            try {
              await api.clearAllData();
              onDataCleared();
              loadBackups();
              notify('success', 'All data cleared! Your Settings and Saved Backups are safe.');
            } catch (err) {
              notify('error', err instanceof Error ? err.message : 'Failed to clear data');
            } finally {
              setClearing(false);
            }
          }}
          className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50"
        >
          {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Clear All Data
        </button>
      </div>
    </div>
  );
}
