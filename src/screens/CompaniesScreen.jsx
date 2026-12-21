import { useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { PageIntro } from '../components/PageHeadings.jsx';
import { localizeError } from '../i18n.js';

export default function CompaniesScreen({ t, language, companies, loading, onSave, onRevealPin, onRetry }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [search, setSearch] = useState('');
  const [revealedPin, setRevealedPin] = useState(null);
  const [loadingPin, setLoadingPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const matching = (companies || []).filter(({ name }) => name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const togglePin = async (company) => {
    setPinError('');
    if (revealedPin?.id === company.id) {
      setRevealedPin(null);
      return;
    }
    setRevealedPin(null);
    setLoadingPin(true);
    try {
      const pin = await onRevealPin(company.id);
      if (typeof pin !== 'string' || !/^[0-9]{6}$/.test(pin)) throw new Error('Invalid company PIN.');
      setRevealedPin({ id: company.id, pin });
    } catch (revealError) {
      console.error('Unable to reveal company PIN', revealError);
      setPinError(t.companyFailed(localizeError(revealError, language)));
    } finally {
      setLoadingPin(false);
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    if (form.pin && form.pin !== confirmation) {
      setError(t.bulkZipPasswordMismatch);
      return;
    }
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
      <PageIntro
        title={t.companiesTitle}
        description={t.companiesDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel">
        <div className="filter-row">
          <label className="search-field inventory-search"><input aria-label={t.companySearch} placeholder={t.companySearch}
            value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <button type="button" className="button button-primary" disabled={saving || loadingPin || !companies} onClick={() => { setRevealedPin(null); setError(''); setConfirmation(''); setForm({ name: '', pin: '' }); }}>{t.addCompany}</button>
        </div>
        {loading && <div className="loading-bar" aria-label={t.loading} />}
        {!companies && !loading && <button type="button" className="button button-outline" onClick={onRetry}>{t.retry}</button>}
        {pinError && <div className="notice error" role="alert">{pinError}</div>}
        {companies && <div className="table-scroll"><table className="data-table">
          <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.companyName}</th><th>{t.bulkZipPassword}</th><th>{t.navSales}</th><th>{t.action}</th></tr></thead>
          <tbody>
            {matching.map((company, index) => <tr key={company.id}>
              <td>{index + 1}</td><td>{company.name}</td>
              <td>{company.hasZipPin ? <span className="company-pin" dir="ltr">
                <button type="button" className="icon-button" disabled={loadingPin || saving}
                  aria-label={revealedPin?.id === company.id ? t.hideCompanyPin(company.name) : t.showCompanyPin(company.name)}
                  onClick={() => togglePin(company)}>{revealedPin?.id === company.id ? <FiEyeOff
                    aria-hidden="true"
                  /> : <FiEye
                    aria-hidden="true"
                  />}</button>
                <bdi dir="ltr">{revealedPin?.id === company.id ? revealedPin.pin : '••••••'}</bdi>
              </span> : '—'}</td>
              <td>{company.saleCount}</td>
              <td><button type="button" className="button button-small button-outline" disabled={saving || loadingPin}
                onClick={() => { setRevealedPin(null); setPinError(''); setError(''); setConfirmation(''); setForm({ id: company.id, name: company.name, pin: '' }); }}>{t.editCompany}</button></td>
            </tr>)}
            {!matching.length && <tr><td colSpan="5" className="empty-cell">{t.noCompanies}</td></tr>}
          </tbody>
        </table></div>}
      </section>
      {form && <div className="modal-backdrop" role="presentation">
        <form className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="company-form-title" onSubmit={submit}>
          <h2 id="company-form-title">{form.id ? t.editCompany : t.addCompany}</h2>
          <label>{t.companyName}<input autoFocus required disabled={saving} value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>{t.bulkZipPassword}<input type="password" autoComplete="new-password" inputMode="numeric"
            pattern="[0-9]{6}" minLength={6} maxLength={6} required={!form.id} disabled={saving} value={form.pin}
            onChange={(event) => setForm({ ...form, pin: event.target.value.replace(/[^0-9]/g, '').slice(0, 6) })} /></label>
          <label>{t.bulkZipConfirmPassword}<input type="password" autoComplete="new-password" inputMode="numeric"
            pattern="[0-9]{6}" minLength={6} maxLength={6} required={Boolean(form.pin)} disabled={saving} value={confirmation}
            onChange={(event) => setConfirmation(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} /></label>
          <p>{form.id ? t.companyPinEditHint : t.companyPinHint}</p>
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
