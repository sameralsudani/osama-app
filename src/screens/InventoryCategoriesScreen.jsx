import { FiFolder, FiGrid, FiList } from 'react-icons/fi';
import { PageIntro } from '../components/PageHeadings.jsx';

export default function InventoryCategoriesScreen({
  t, categories, dashboard, loading, dashboardLoaded, onRetry, view, setView, onOpenCategory,
}) {
  const availableByCategory = new Map(dashboard.categories.map((row) => [row.category, row.available]));
  const availableCategories = categories.filter((category) => !category.deleted && availableByCategory.get(category.code) > 0);

  return (
    <>
      <PageIntro
        title={t.inventoryCategoriesTitle}
        description={t.inventoryCategoriesDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel">
        <div className="category-view-controls" role="group" aria-label={t.inventoryCategoryView}>
          <button type="button" className={`button ${view === 'list' ? 'button-primary' : 'button-outline'}`}
            aria-pressed={view === 'list'} onClick={() => setView('list')}>
            <FiList aria-hidden="true" /> {t.listView}
          </button>
          <button type="button" className={`button ${view === 'grid' ? 'button-primary' : 'button-outline'}`}
            aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
            <FiGrid aria-hidden="true" /> {t.folderView}
          </button>
        </div>
        {loading ? <p>{t.loading}</p> : !dashboardLoaded ? (
          <div role="alert">
            <p>{t.inventoryCountsUnavailable}</p>
            <button type="button" className="button button-outline" onClick={onRetry}>{t.retry}</button>
          </div>
        ) : view === 'grid' ? (
          availableCategories.length ? (
            <div className="category-folder-grid">
              {availableCategories.map((category, index) => (
                <button type="button" className="category-folder" key={category.code}
                  aria-label={t.openInventoryCategory(category.label)} aria-describedby={`category-count-${index}`}
                  onClick={() => onOpenCategory(category.code)}>
                  <FiFolder className="category-folder-icon" aria-hidden="true" />
                  <strong>{category.label}</strong>
                  <span id={`category-count-${index}`}>{t.bulkSaleAvailable(availableByCategory.get(category.code) ?? 0)}</span>
                </button>
              ))}
            </div>
          ) : <p className="empty-message">{t.noAvailableCategories}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.category}</th><th>{t.available}</th></tr></thead>
              <tbody>
                {availableCategories.map((category, index) => (
                  <tr key={category.code}>
                    <td>{index + 1}</td>
                    <td><button type="button" className="category-chip category-open" aria-label={t.openInventoryCategory(category.label)}
                      onClick={() => onOpenCategory(category.code)}>{category.label}</button></td>
                    <td>{availableByCategory.get(category.code) ?? 0}</td>
                  </tr>
                ))}
                {!availableCategories.length && <tr><td className="empty-cell" colSpan="3">{t.noAvailableCategories}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
