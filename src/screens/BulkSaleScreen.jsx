import { FiFileText, FiPrinter } from 'react-icons/fi';
import { getCategoryLabel } from '../utils.js';
import { PageIntro } from '../components/PageHeadings.jsx';

export default function BulkSaleScreen({ t, dashboard, form, setForm, onSubmit, saving, loading }) {
  const available = dashboard.categories.find((item) => item.category === form.category)?.available || 0;
  const quantity = Number(form.quantity);
  return (
    <>
      <PageIntro title={t.bulkSaleTitle} description={t.bulkSaleDescription} eyebrow={t.pageEyebrow} />
      <form className="panel" onSubmit={onSubmit}>
        <fieldset className="form-grid bulk-sale-fields" disabled={saving}>
          <label>{t.category}
            <select required value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              <option value="">{t.chooseCategory}</option>
              {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
            </select>
          </label>
          <label>{t.quantity}
            <input required type="number" min="1" step="1" max={available} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
            <small>{t.bulkSaleAvailable(available)}</small>
          </label>
          <label>{t.recipientCompany}<input required value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder={t.buyerPlaceholder} /></label>
          <label>{t.saleSource}<input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
          <label>{t.saleDate}<input required type="date" value={form.saleDate} onChange={(event) => setForm({ ...form, saleDate: event.target.value })} /></label>
          <label>{t.saleExportFormat}
            <select aria-label={t.saleExportFormat} value={form.exportFormat} onChange={(event) => setForm({ ...form, exportFormat: event.target.value })}>
              <option value="txt">TXT</option><option value="pdf">PDF</option>
            </select>
          </label>
        </fieldset>
        <div className="import-footer">
          <p>{t.bulkSaleNote}</p>
          <button type="submit" className="button button-primary" disabled={loading || saving || !form.category || !form.company.trim() || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > available}>
            {form.exportFormat === 'pdf' ? <FiPrinter /> : <FiFileText />}{saving ? t.savingSale : t.confirmSaleAndExport(form.exportFormat.toUpperCase())}
          </button>
        </div>
      </form>
    </>
  );
}
