import { FiFileText, FiPrinter } from 'react-icons/fi';
import { useState } from 'react';
import { getCategoryLabel } from '../utils.js';
import { PageIntro } from '../components/PageHeadings.jsx';
import CompanySelect from '../components/CompanySelect.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import MultiBulkSale from '../components/MultiBulkSale.jsx';

export default function BulkSaleScreen({ t, direction, dashboard, categories, companies, form, setForm, onSubmit, saving, loading, onManageCompanies, rows, setRows, onExportRow, onExportAll }) {
  const [multiple, setMultiple] = useState(false);
  const available = dashboard.categories.find((item) => item.category === form.category)?.available || 0;
  const quantity = Number(form.quantity);
  return (
    <>
      <PageIntro
        title={t.bulkSaleTitle}
        description={t.bulkSaleDescription}
        eyebrow={t.pageEyebrow}
      />
      <div className="bulk-sale-mode">
        <button type="button" className={`button ${multiple ? 'button-outline' : 'button-primary'}`} disabled={saving} aria-pressed={!multiple} onClick={() => setMultiple(false)}>{t.bulkSingleMode}</button>
        <button type="button" className={`button ${multiple ? 'button-primary' : 'button-outline'}`} disabled={saving} aria-pressed={multiple} onClick={() => setMultiple(true)}>{t.bulkMultiMode}</button>
      </div>
      {multiple ? <MultiBulkSale
        t={t}
        direction={direction}
        dashboard={dashboard}
        categories={categories}
        companies={companies}
        form={form}
        setForm={setForm}
        rows={rows}
        setRows={setRows}
        onExportRow={onExportRow}
        onExportAll={onExportAll}
        onManageCompanies={onManageCompanies}
        saving={saving}
        loading={loading}
      /> : (
      <form className="panel" onSubmit={onSubmit}>
        <fieldset className="form-grid bulk-sale-fields" disabled={saving}>
          <label>{t.category}
            <SearchableSelect
              t={t}
              required
              disabled={saving}
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
            >
              <option value="">{t.chooseCategory}</option>
              {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
            </SearchableSelect>
          </label>
          <label>{t.quantity}
            <input required type="number" min="1" step="1" max={available} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
            <small>{t.bulkSaleAvailable(available)}</small>
          </label>
          <CompanySelect
            t={t}
            companies={companies}
            value={form.companyId}
            disabled={saving}
            onChange={(companyId) => setForm({ ...form, companyId })}
          />
          <label>{t.saleSource}<input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
          <label>{t.saleDate}<input required type="date" value={form.saleDate} onChange={(event) => setForm({ ...form, saleDate: event.target.value })} /></label>
          <label>{t.saleExportFormat}
            <SearchableSelect
              t={t}
              aria-label={t.saleExportFormat}
              disabled={saving}
              value={form.exportFormat}
              onChange={(event) => setForm({ ...form, exportFormat: event.target.value })}
            >
              <option value="txt">TXT</option><option value="pdf">PDF</option>
            </SearchableSelect>
          </label>
        </fieldset>
        <div className="import-footer">
          <p>{t.bulkSaleNote}</p>
          <button type="button" className="text-button" disabled={saving} onClick={onManageCompanies}>{t.manageCompanies}</button>
          <button type="submit" className="button button-primary" disabled={loading || saving || !form.category || !companies?.some((company) => String(company.id) === form.companyId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > available}>
            {form.exportFormat === 'pdf' ? <FiPrinter /> : <FiFileText />}{saving ? t.savingSale : t.confirmSaleAndExport(form.exportFormat.toUpperCase())}
          </button>
        </div>
      </form>
      )}
    </>
  );
}
