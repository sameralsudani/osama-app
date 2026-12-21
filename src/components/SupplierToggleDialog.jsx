export default function SupplierToggleDialog({ t, supplier, error, saving, onCancel, onSubmit }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-toggle-title" onSubmit={onSubmit}>
        <h2 id="supplier-toggle-title">{supplier.active ? t.deactivateSupplier : t.reactivateSupplier}</h2>
        <p>{t.supplierToggleConfirmation(supplier.name, supplier.active)}</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="button button-outline" disabled={saving} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : supplier.active ? t.deactivateSupplier : t.reactivateSupplier}</button>
        </div>
      </form>
    </div>
  );
}
