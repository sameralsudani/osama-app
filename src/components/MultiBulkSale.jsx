import { FiFileText, FiPlus, FiTrash2 } from 'react-icons/fi';
import { createPortal } from 'react-dom';
import { useState } from 'react';
import { getCategoryLabel } from '../utils.js';
import CompanySelect from './CompanySelect.jsx';
import SearchableSelect from './SearchableSelect.jsx';

export default function MultiBulkSale({ t, direction, dashboard, companies, form, setForm, rows, setRows, addRow, onExportRow, onExportAll, onManageCompanies, saving, loading }) {
  const [exportChoiceOpen, setExportChoiceOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordMismatch, setPasswordMismatch] = useState(false);
  const companyValid = companies?.some((company) => String(company.id) === form.companyId);
  const stockFor = (category) => dashboard.categories.find((item) => item.category === category)?.available || 0;
  const validRow = (row) => row.category && Number.isSafeInteger(Number(row.quantity)) &&
    Number(row.quantity) > 0 && Number(row.quantity) <= stockFor(row.category);
  const totals = new Map();
  for (const row of rows) totals.set(row.category, (totals.get(row.category) || 0) + Number(row.quantity));
  const exceedsStock = [...totals].some(([category, quantity]) => category && quantity > stockFor(category));
  const allValid = rows.length > 0 && rows.every(validRow) && !exceedsStock;
  const updateRow = (id, changes) => setRows((current) => current.map((row) =>
    row.id === id ? { ...row, ...changes } : row));
  const requestExportAll = (event) => {
    event.preventDefault();
    setExportChoiceOpen(true);
  };
  const selectProtectedExport = () => {
    setExportChoiceOpen(false);
    setPassword('');
    setConfirmation('');
    setPasswordMismatch(false);
    setPasswordDialogOpen(true);
  };
  const selectPlainExport = () => {
    setExportChoiceOpen(false);
    onExportAll('txt-folder');
  };
  const submitProtectedExport = async (event) => {
    event.preventDefault();
    if (password !== confirmation) {
      setPasswordMismatch(true);
      return;
    }
    try {
      await onExportAll('zip', password);
    } finally {
      setPassword('');
      setConfirmation('');
      setPasswordDialogOpen(false);
    }
  };
  const closePasswordDialog = () => {
    if (saving) return;
    setPassword('');
    setConfirmation('');
    setPasswordMismatch(false);
    setPasswordDialogOpen(false);
  };

  return (
    <>
    <form className="panel" onSubmit={requestExportAll}>
      <fieldset className="form-grid bulk-sale-fields" disabled={saving}>
        <CompanySelect t={t} companies={companies} value={form.companyId} disabled={saving}
          onChange={(companyId) => setForm({ ...form, companyId })} />
        <label>{t.saleSource}<input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
        <label>{t.saleDate}<input required type="date" value={form.saleDate} onChange={(event) => setForm({ ...form, saleDate: event.target.value })} /></label>
      </fieldset>
      <p className="empty-message">{t.bulkMultiNote}</p>
      <div className="multi-sale-rows">
        {rows.map((row, index) => (
          <div className="multi-sale-row" key={row.id}>
            <strong>{t.bulkRow(index + 1)}</strong>
            <label>{t.category}
              <SearchableSelect t={t} aria-label={t.bulkRowCategory(index + 1)} disabled={saving} value={row.category}
                onChange={(event) => updateRow(row.id, { category: event.target.value })}>
                <option value="">{t.chooseCategory}</option>
                {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
              </SearchableSelect>
            </label>
            <label>{t.quantity}
              <input aria-label={t.bulkRowQuantity(index + 1)} type="number" min="1" step="1" max={stockFor(row.category)}
                disabled={saving} value={row.quantity} onChange={(event) => updateRow(row.id, { quantity: event.target.value })} />
              <small>{t.bulkSaleAvailable(stockFor(row.category))}</small>
            </label>
            <div className="multi-sale-actions">
              <button type="button" className="button button-outline" disabled={saving || loading || !companyValid || !validRow(row)}
                onClick={(event) => {
                  const shared = event.currentTarget.form.querySelector('.bulk-sale-fields');
                  const rowElement = event.currentTarget.closest('.multi-sale-row');
                  if ([...shared.querySelectorAll('input'), ...rowElement.querySelectorAll('input')]
                    .every((input) => input.reportValidity())) onExportRow(row);
                }}>
                <FiFileText />{t.bulkExportRow(index + 1)}
              </button>
              <button type="button" className="icon-button" aria-label={t.bulkRemoveRow(index + 1)} disabled={saving}
                onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}><FiTrash2 /></button>
            </div>
          </div>
        ))}
      </div>
      {exceedsStock && <p className="import-row-error" role="status">{t.bulkTotalExceedsStock}</p>}
      <div className="import-footer">
        <button type="button" className="button button-outline" disabled={saving} onClick={addRow}><FiPlus />{t.bulkAddRow}</button>
        <button type="button" className="text-button" disabled={saving} onClick={onManageCompanies}>{t.manageCompanies}</button>
        <button type="submit" className="button button-primary" disabled={saving || loading || !companyValid || !allValid}>
          <FiFileText />{saving ? t.savingSale : t.bulkExportAll}
        </button>
      </div>
    </form>
    {passwordDialogOpen && createPortal(
      <div className="modal-backdrop" role="presentation">
        <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-export-password-title"
          onSubmit={submitProtectedExport} dir={direction}>
          <h2 id="bulk-export-password-title">{t.bulkZipPasswordTitle}</h2>
          <p>{t.bulkZipPasswordDescription}</p>
          <label>{t.bulkZipPassword}
            <input autoFocus required type="password" autoComplete="new-password" inputMode="numeric"
              pattern="[0-9]{6}" minLength={6} maxLength={6}
              disabled={saving} value={password} onChange={(event) => {
                setPassword(event.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                setPasswordMismatch(false);
              }} />
          </label>
          <label>{t.bulkZipConfirmPassword}
            <input required type="password" autoComplete="new-password" inputMode="numeric"
              pattern="[0-9]{6}" minLength={6} maxLength={6}
              disabled={saving} value={confirmation} onChange={(event) => {
                setConfirmation(event.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                setPasswordMismatch(false);
              }} />
          </label>
          {passwordMismatch && <p className="import-row-error" role="alert">{t.bulkZipPasswordMismatch}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-outline" disabled={saving} onClick={closePasswordDialog}>{t.cancel}</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.bulkZipCreate}</button>
          </div>
        </form>
      </div>,
      document.body,
    )}
    {exportChoiceOpen && createPortal(
      <div className="modal-backdrop" role="presentation">
        <div className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-export-choice-title" dir={direction}>
          <h2 id="bulk-export-choice-title">{t.bulkExportChoiceTitle}</h2>
          <p>{t.bulkExportChoiceDescription}</p>
          <div className="modal-actions">
            <button type="button" className="button button-outline" disabled={saving} onClick={() => setExportChoiceOpen(false)}>{t.cancel}</button>
            <button type="button" className="button button-outline" disabled={saving} onClick={selectPlainExport}>{t.bulkExportPlain}</button>
            <button type="button" className="button button-primary" disabled={saving} onClick={selectProtectedExport}>{t.bulkExportProtected}</button>
          </div>
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}
