import { useState } from 'react';
import { localizeError } from '../i18n.js';
import { PageIntro } from '../components/PageHeadings.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';

export default function CategoriesScreen({ t, language, categories, onSave, onSetDeleted }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState(null);
  const matching = categories.filter(({ code, label, deleted }) =>
    Boolean(deleted) === showDeleted &&
    `${code} ${label}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  const openForm = (category) => {
    setError('');
    setForm(category ? { code: category.code, label: category.label, isNew: false } : { code: '', label: '', isNew: true });
  };
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(form);
      setForm(null);
    } catch (saveError) {
      console.error('Unable to save category', saveError);
      setError(t.categoryFailed(localizeError(saveError, language)));
    } finally {
      setSaving(false);
    }
  };
  const changeDeleted = async (category, deleted) => {
    setSaving(true);
    setError('');
    try {
      await onSetDeleted(category.code, deleted);
      setCategoryToDelete(null);
    } catch (saveError) {
      console.error('Unable to change category status', saveError);
      setError(t.categoryFailed(localizeError(saveError, language)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageIntro
        title={t.categoriesTitle}
        description={t.categoriesDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel">
        <div className="filter-row">
          <label className="search-field inventory-search">
            <input aria-label={t.categorySearch} placeholder={t.categorySearch} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <SearchableSelect
            t={t}
            aria-label={t.categoryView}
            value={showDeleted ? 'deleted' : 'active'}
            disabled={saving}
            onChange={(event) => { setShowDeleted(event.target.value === 'deleted'); setError(''); }}
          >
            <option value="active">{t.activeCategories}</option><option value="deleted">{t.deletedCategories}</option>
          </SearchableSelect>
          <button type="button" className="button button-primary" disabled={saving} onClick={() => openForm()}>{t.addCategory}</button>
        </div>
        {error && !form && !categoryToDelete && <div className="notice error" role="alert">{error}</div>}
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.categoryCode}</th><th>{t.categoryName}</th><th>{t.action}</th></tr></thead>
            <tbody>
              {matching.map((category, index) => (
                <tr key={category.code}>
                  <td>{index + 1}</td>
                  <td className="code-cell">{category.code}</td><td>{category.label}</td>
                  <td><div className="order-actions">
                    {!category.deleted && <button type="button" className="button button-small button-outline" disabled={saving} onClick={() => openForm(category)}>{t.editCategory}</button>}
                    <button type="button" className="button button-small button-outline" disabled={saving}
                      onClick={() => {
                        if (category.deleted) changeDeleted(category, false);
                        else { setError(''); setCategoryToDelete(category); }
                      }}>
                      {category.deleted ? t.restoreCategory : t.deleteCategory}
                    </button>
                  </div></td>
                </tr>
              ))}
              {!matching.length && <tr><td colSpan="4" className="empty-cell">{t.noCategories}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {form && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="category-form-title" onSubmit={submit}>
            <h2 id="category-form-title">{form.isNew ? t.addCategory : t.editCategory}</h2>
            <label>{t.categoryCode}
              <input autoFocus={form.isNew} required maxLength={40} disabled={!form.isNew || saving} value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} />
            </label>
            <p>{t.categoryCodeHelp}</p>
            <label>{t.categoryName}
              <input autoFocus={!form.isNew} required maxLength={80} disabled={saving} value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} />
            </label>
            {error && <div className="notice error" role="alert">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" disabled={saving} onClick={() => setForm(null)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.saveCategory}</button>
            </div>
          </form>
        </div>
      )}
      {categoryToDelete && (
        <div className="modal-backdrop" role="presentation">
          <div className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="delete-category-title">
            <h2 id="delete-category-title">{t.deleteCategory}</h2>
            <p>{t.deleteCategoryConfirmation(categoryToDelete.label)}</p>
            {error && <div className="notice error" role="alert">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" disabled={saving} onClick={() => setCategoryToDelete(null)}>{t.cancel}</button>
              <button type="button" className="button button-primary" disabled={saving}
                onClick={() => changeDeleted(categoryToDelete, true)}>{t.deleteCategory}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
