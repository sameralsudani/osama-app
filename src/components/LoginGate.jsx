import { useEffect, useState } from 'react';
import App from '../App.jsx';
import { getNextLanguage, localizeError, messages } from '../i18n.js';
import LicenseGate from './LicenseGate.jsx';
import PasswordField from './PasswordField.jsx';

export default function LoginGate() {
  const [language, setLanguage] = useState('ar');
  const [status, setStatus] = useState(null);
  const [mode, setMode] = useState('login');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [savedCode, setSavedCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = messages[language];
  const direction = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (!window.cardApp) return undefined;
    let active = true;
    setError('');
    Promise.resolve().then(() => {
      if (typeof window.cardApp.getLoginStatus !== 'function') throw new Error(t.loginRestart);
      return window.cardApp.getLoginStatus();
    }).then((result) => {
      if (typeof result?.configured !== 'boolean' || typeof result?.authenticated !== 'boolean') {
        throw new Error(t.loginRestart);
      }
      if (active) setStatus(result);
    }).catch((failure) => {
      console.error('Unable to load login status', failure);
      if (active) setError(t.loginError(localizeError(failure, language)));
    });
    return () => { active = false; };
  }, [attempt, language, t]);

  const onLogout = (currentLanguage) => {
    setLanguage(currentLanguage);
    setMode('login');
    setPassword('');
    setConfirmation('');
    setRecoveryCode('');
    setSavedCode(false);
    setError('');
    setStatus({ configured: true, authenticated: false });
  };
  if (!window.cardApp) return <App initialLanguage={language} onLogout={onLogout} />;
  if (status?.authenticated) return <LicenseGate initialLanguage={language} onLogout={onLogout}>
    {(licenseProps) => <App initialLanguage={language} onLogout={onLogout} {...licenseProps} />}
  </LicenseGate>;

  const resetFields = () => {
    setPassword('');
    setConfirmation('');
    setRecoveryCode('');
    setSavedCode(false);
    setError('');
  };
  const prepare = async () => {
    setBusy(true);
    setError('');
    try {
      const code = await window.cardApp.prepareLoginSetup();
      setRecoveryCode(code);
      setMode('setup');
    } catch (failure) {
      console.error('Unable to prepare login setup', failure);
      setError(t.loginError(localizeError(failure, language)));
    } finally {
      setBusy(false);
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (mode !== 'login' && password !== confirmation) {
      setError(t.loginPasswordMismatch);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'setup') await window.cardApp.setupLogin(password, recoveryCode);
      else if (mode === 'recover') await window.cardApp.recoverLogin(recoveryCode, password);
      else await window.cardApp.login(password);
      resetFields();
      setStatus({ configured: true, authenticated: true });
    } catch (failure) {
      console.error('Unable to sign in', failure);
      setError(t.loginError(localizeError(failure, language)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="desktop-required" lang={language} dir={direction}>
      <div className="desktop-required-card login-card">
        <button type="button" className="button button-outline" disabled={busy}
          onClick={() => setLanguage(getNextLanguage)} aria-label={t.switchLanguageLabel}>{t.switchLanguage}</button>
        <h1>CardFlow</h1>
        {!status && !error && <p>{t.loading}</p>}
        {!status && error && <button type="button" className="button button-outline" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</button>}
        {status && !status.configured && mode !== 'setup' && <>
          <h2>{t.loginSetupTitle}</h2><p>{t.loginProtectionNote}</p>
          <button type="button" className="button button-primary" disabled={busy} onClick={prepare}>{t.loginStartSetup}</button>
        </>}
        {status && (status.configured || mode === 'setup') && <form onSubmit={submit}>
          <h2>{mode === 'setup' ? t.loginSetupTitle : mode === 'recover' ? t.loginRecoverTitle : t.loginTitle}</h2>
          {mode === 'setup' && <>
            <p>{t.loginRecoveryWarning}</p>
            <code className="login-recovery-code" dir="ltr">{recoveryCode}</code>
            <label className="login-checkbox"><input type="checkbox" checked={savedCode} onChange={(event) => setSavedCode(event.target.checked)} />{t.loginSavedCode}</label>
            <p>{t.loginProtectionNote}</p>
          </>}
          {mode === 'recover' && <label>{t.loginRecoveryCode}
            <input autoComplete="off" required value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} dir="ltr" />
          </label>}
          <PasswordField key={`password-${mode}`} t={t} label={mode === 'login' ? t.loginPassword : t.loginNewPassword}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required
            minLength={mode === 'login' ? undefined : 8} value={password} onChange={(event) => setPassword(event.target.value)} />
          {mode !== 'login' && <PasswordField key={`confirm-${mode}`} t={t} label={t.loginConfirmPassword}
            autoComplete="new-password" required minLength={8}
            value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />}
          <button className="button button-primary" type="submit" disabled={busy || (mode === 'setup' && !savedCode)}>
            {busy ? t.loading : mode === 'setup' ? t.loginFinishSetup : mode === 'recover' ? t.loginResetPassword : t.loginButton}
          </button>
          {status.configured && <button type="button" className="text-button" disabled={busy} onClick={() => {
            resetFields();
            setMode(mode === 'recover' ? 'login' : 'recover');
          }}>{mode === 'recover' ? t.loginBack : t.loginForgotPassword}</button>}
        </form>}
        {error && <p className="import-row-error" role="alert">{error}</p>}
      </div>
    </main>
  );
}
