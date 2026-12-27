import { useCallback, useEffect, useState } from 'react';
import { getNextLanguage, localizeError, messages } from '../i18n.js';

const validStatus = (value) => typeof value?.blocked === 'boolean' &&
  (value.expiresAt === null || (typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt))));

export default function LicenseGate({ initialLanguage, onLogout, children }) {
  const [language, setLanguage] = useState(initialLanguage);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const t = messages[language];
  const acceptStatus = useCallback((value) => {
    if (!validStatus(value)) throw new Error(t.licenseRestart);
    setStatus(value);
  }, [t]);

  useEffect(() => {
    let active = true;
    const fail = (error) => {
      if (!active) return;
      console.error('Unable to check app activation', error);
      setStatus({ blocked: true, reason: 'storage', expiresAt: null });
      setNotice({ type: 'error', text: t.licenseFailed(localizeError(error, language)) });
    };
    const check = async () => {
      try {
        if (typeof window.cardApp?.getLicenseStatus !== 'function') throw new Error(t.licenseRestart);
        const result = await window.cardApp.getLicenseStatus();
        if (active) acceptStatus(result);
      } catch (error) {
        fail(error);
      }
    };
    void check();
    const interval = setInterval(check, 30000);
    const unsubscribe = window.cardApp?.onLicenseStatus?.((value) => {
      try {
        if (active) acceptStatus(value);
      } catch (error) {
        fail(error);
      }
    });
    window.addEventListener('focus', check);
    return () => {
      active = false;
      clearInterval(interval);
      unsubscribe?.();
      window.removeEventListener('focus', check);
    };
  }, [acceptStatus, language, t]);

  const perform = async (kind) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const method = { backup: 'backupDatabase', export: 'exportLicenseData', logout: 'logout' }[kind];
      if (typeof window.cardApp?.[method] !== 'function') throw new Error(t.licenseRestart);
      const result = await window.cardApp[method]();
      if (kind === 'logout') { onLogout(language); return; }
      if (!result || typeof result.canceled !== 'boolean') throw new Error(t.licenseRestart);
      if (result.canceled) return;
      if (typeof result.filePath !== 'string' || !result.filePath) throw new Error(t.licenseRestart);
      setNotice({ type: 'success', text: t.licenseDataSaved(result.filePath) });
    } catch (error) {
      console.error('Unable to complete activation action', error);
      setNotice({ type: 'error', text: t.licenseFailed(localizeError(error, language)) });
    } finally {
      setBusy(false);
    }
  };

  if (status && !status.blocked) return children({ licenseStatus: status });

  return (
    <main className="desktop-required" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="desktop-required-card login-card">
        <button className="button button-outline" disabled={busy} onClick={() => setLanguage(getNextLanguage)}>{t.switchLanguage}</button>
        <h1>CardFlow</h1>
        <h2>{status ? t.licenseBlocked : t.loading}</h2>
        {status && <>
          <p>{status.reason === 'clock' ? t.licenseClock : t.licenseExpiredDescription}</p>
          {status.error && <p role="alert">{t.licenseFailed(status.error)}</p>}
          {status.expiresAt && <p>{t.licenseExpires}: <bdi>{new Date(status.expiresAt).toLocaleString(language)}</bdi></p>}
          <p>{t.licenseOfflineNote}</p>
          <p>{t.licenseExportWarning}</p>
          <button className="button button-outline" disabled={busy} onClick={() => perform('backup')}>{t.backupDatabase}</button>
          <button className="button button-outline" disabled={busy} onClick={() => perform('export')}>{t.licenseExportData}</button>
          <button className="text-button" disabled={busy} onClick={() => perform('logout')}>{t.logout}</button>
        </>}
        {notice && <p className={`notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
      </div>
    </main>
  );
}
