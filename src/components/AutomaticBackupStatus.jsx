import { useState } from 'react';
import { FiDatabase } from 'react-icons/fi';

export default function AutomaticBackupStatus({ t, language, status, disabled, onConfigure }) {
  const [open, setOpen] = useState(false);
  if (!status) return null;

  const needsAttention = status.error || status.restartRequired;
  const tone = needsAttention ? 'error' : status.directory ? 'success' : 'warning';
  const label = needsAttention ? t.automaticBackupAttention
    : status.running ? t.automaticBackupRunningShort
    : status.directory ? t.automaticBackupStatus : t.automaticBackupSetup;
  const message = status.restartRequired ? t.backupRestart
    : status.error ? t.automaticBackupFailed(status.error)
    : status.running ? t.automaticBackupRunning
    : status.lastBackupAt ? t.automaticBackupLast(status.lastBackupPath, new Date(status.lastBackupAt).toLocaleString(language === 'ar' ? 'ar' : 'en'))
    : status.directory ? t.automaticBackupPending : t.automaticBackupReminder;
  const details = status.unavailableBackups
    ? `${message} ${t.automaticBackupUntracked(status.unavailableBackups)}`
    : message;

  return (
    <div className="backup-status" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        event.currentTarget.querySelector('button')?.focus();
      }
    }}>
      <span className="backup-status-announcement" role="status">{details}</span>
      <button type="button" className={`backup-status-toggle ${tone}`} aria-label={label}
        aria-expanded={open} aria-controls={open ? 'backup-status-details' : undefined} onClick={() => setOpen(!open)}>
        <FiDatabase aria-hidden="true" /><span>{label}</span>
      </button>
      {open && <div id="backup-status-details" className={`notice automatic-backup-notice ${tone}`}>
        <span>{details}</span>
        {!status.restartRequired && <button type="button" disabled={disabled || status.running} onClick={onConfigure}>
          {status.directory ? t.automaticBackupChangeFolder : t.automaticBackupChooseFolder}
        </button>}
      </div>}
    </div>
  );
}
