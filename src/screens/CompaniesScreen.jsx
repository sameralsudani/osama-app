import { useState } from 'react';
import { PageIntro } from '../components/PageHeadings.jsx';
import { localizeError } from '../i18n.js';

export default function CompaniesScreen({ t, language, companies, loading, onSave, onRetry }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const matching = (companies || []).filter(({ name }) => name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(form);
      setForm(null);
    } catch (saveError) {
      console.error('Unable to save company', saveError);
      setError(t.companyFailed(localizeError(saveError, language)));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <PageIntro title={t.companiesTitle} description={t.companiesDescription} eyebrow={t.pageEyebrow} />
      <section className="panel">
        <div className="filter-row">
          <label className="search-field inventory-search"><input aria-label={t.companySearch} placeholder={t.companySearch}
            value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <button type="button" className="button button-primary" disabled={saving || !companies} onClick={() => { setError(''); setForm({ name: '' }); }}>{t.addCompany}</button>
        </div>
        {loading && <div className="loading-bar" aria-label={t.loading} />}
        {!companies && !loading && <button type="button" className="button button-outline" onClick={onRetry}>{t.retry}</button>}
        {companies && <div className="table-scroll"><table className="data-table">
          <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.companyName}</th><th>{t.navSales}</th><th>{t.action}</th></tr></thead>
          <tbody>
            {matching.map((company, index) => <tr key={company.id}>
              <td>{index + 1}</td><td>{company.name}</td><td>{company.saleCount}</td>
              <td><button type="button" className="button button-small button-outline" disabled={saving}
                onClick={() => { setError(''); setForm({ id: company.id, name: company.name }); }}>{t.editCompany}</button></td>
            </tr>)}
            {!matching.length && <tr><td colSpan="4" className="empty-cell">{t.noCompanies}</td></tr>}
          </tbody>
        </table></div>}
      </section>
      {form && <div className="modal-backdrop" role="presentation">
        <form className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="company-form-title" onSubmit={submit}>
          <h2 id="company-form-title">{form.id ? t.editCompany : t.addCompany}</h2>
          <label>{t.companyName}<input autoFocus required disabled={saving} value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          {error && <div className="notice error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="button button-outline" disabled={saving} onClick={() => setForm(null)}>{t.cancel}</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.saveCompany}</button>
          </div>
        </form>
      </div>}
    </>
  );
}
