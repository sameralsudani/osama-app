export default function LogoutDialog({ t, error, busy, onCancel, onSubmit }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="logout-title" onSubmit={onSubmit}>
        <h2 id="logout-title">{t.logout}</h2>
        <p>{t.logoutWarning}</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="button button-outline" autoFocus disabled={busy} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? t.loading : t.logout}</button>
        </div>
      </form>
    </div>
  );
}
