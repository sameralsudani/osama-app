export default function ReturnCardDialog({ t, card, saving, onCancel, onSubmit }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="return-card-title" onSubmit={onSubmit}>
        <h2 id="return-card-title">{t.returnToInventory}</h2>
        <p>{t.returnCardConfirmation(card.cardId)}</p>
        <div className="modal-actions">
          <button autoFocus type="button" className="button button-outline" disabled={saving} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.confirmReturn}</button>
        </div>
      </form>
    </div>
  );
}
