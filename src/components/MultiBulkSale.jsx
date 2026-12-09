import { FiFileText } from 'react-icons/fi';
import { createPortal } from 'react-dom';
import { useState } from 'react';
import { getCategoryLabel } from '../utils.js';
import CompanySelect from './CompanySelect.jsx';

export default function MultiBulkSale({ t, direction, dashboard, categories, companies, form, setForm, rows, setRows, onExportRow, onExportAll, onManageCompanies, saving, loading }) {
  const [exportChoiceOpen, setExportChoiceOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordMismatch, setPasswordMismatch] = useState(false);
  const companyValid = companies?.some((company) => String(company.id) === form.companyId);
  const stock = new Map(dashboard.categories.map((item) => [item.category, item.available]));
  const categoryLabels = new Map(categories.filter((category) => !category.deleted).map(({ code, label }) => [code, label]));
  for (const { category } of [...dashboard.categories, ...rows]) {
    if (!categoryLabels.has(category)) categoryLabels.set(category, getCategoryLabel(category));
  }
  const stockFor = (category) => stock.get(category) ?? 0;
  const validRow = (row) => row.category && Number.isSafeInteger(Number(row.quantity)) &&
    Number(row.quantity) > 0 && Number(row.quantity) <= stockFor(row.category);
  const allValid = rows.length > 0 && rows.every(validRow);
  const updateQuantity = (category, quantity) => setRows((current) => current.map((row) =>
    row.category === category ? { ...row, quantity } : row));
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
      <div className="table-scroll multi-sale-table-scroll">
        <table className="data-table">
          <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.bulkSelect}</th><th>{t.category}</th><th>{t.available}</th><th>{t.quantity}</th><th>{t.action}</th></tr></thead>
          <tbody>
            {[...categoryLabels].map(([category, label], index) => {
              const row = rows.find((item) => item.category === category);
              const available = stockFor(category);
              return (
                <tr key={category}>
                  <td>{index + 1}</td>
                  <td className="checkbox-column">
                    <input type="checkbox" aria-label={t.bulkSelectCategory(label)} checked={Boolean(row)}
                      disabled={saving || (!row && available <= 0)}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setRows((current) => checked
                          ? [...current, { category, quantity: '' }]
                          : current.filter((item) => item.category !== category));
                      }} />
                  </td>
                  <td><span className="category-chip">{label}</span></td>
                  <td>{available}</td>
                  <td>
                    <input className="multi-sale-quantity" aria-label={t.bulkQuantityForCategory(label)} type="number"
                      min="1" step="1" max={available} required={Boolean(row)} disabled={saving || !row}
                      value={row?.quantity ?? ''} onChange={(event) => updateQuantity(category, event.target.value)} />
                    {row && row.quantity !== '' && !validRow(row) && <small className="import-row-error">{t.bulkQuantityInvalid}</small>}
                  </td>
                  <td>
                    <button type="button" className="button button-outline button-small" aria-label={t.bulkExportCategory(label)}
                      disabled={saving || loading || !companyValid || !row || !validRow(row)}
                      onClick={(event) => {
                        const shared = event.currentTarget.form.querySelector('.bulk-sale-fields');
                        const quantity = event.currentTarget.closest('tr').querySelector('.multi-sale-quantity');
                        if ([...shared.querySelectorAll('input'), quantity].every((input) => input.reportValidity())) onExportRow(row);
                      }}><FiFileText />{t.bulkExportSale}</button>
                  </td>
                </tr>
              );
            })}
            {!categoryLabels.size && <tr><td className="empty-cell" colSpan="6">{t.noCategories}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="import-footer">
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
