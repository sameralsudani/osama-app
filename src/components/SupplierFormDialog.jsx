export default function SupplierFormDialog({ t, form, setForm, error, saving, onCancel, onSubmit }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-form-title" onSubmit={onSubmit}>
        <h2 id="supplier-form-title">{form.id ? t.editSupplier : t.addSupplier}</h2>
        <label>{t.supplierName}<input autoFocus required disabled={saving} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>{t.supplierNotes}<textarea rows="3" disabled={saving} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="button button-outline" disabled={saving} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.saveSupplier}</button>
        </div>
      </form>
    </div>
  );
}
