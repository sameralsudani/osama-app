import { useEffect, useRef } from 'react';
import { FiDownload, FiFileText, FiPrinter, FiSearch, FiShoppingBag } from 'react-icons/fi';
import CardTable from '../components/CardTable.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { getCategoryLabel } from '../utils.js';

export default function InventoryScreen({ t, dashboard, cards, totalCards, filters, selection, pagination, pageOffset, pageSize, renderIdentifier }) {
  const { search, setSearch, statusFilter, setStatusFilter, categoryFilter, setCategoryFilter, setOffset } = filters;
  const { selectedIds, setSelectedIds, setSaleDialogOpen, exportSelectedCards, printingSale, setReturningCard } = selection;
  const cardArea = useRef(null);
  useEffect(() => {
    const scroll = cardArea.current?.querySelector('.table-scroll');
    if (scroll) scroll.scrollTop = 0;
  }, [pageOffset, pageSize, search, statusFilter, categoryFilter]);
  return (
    <>
      <PageIntro
        title={t.inventoryTitle}
        description={t.inventoryDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel inventory-panel inventory-list-panel">
        <div className="filter-row">
          <label className="search-field inventory-search">
            <FiSearch />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} placeholder={t.searchCard} />
          </label>
          <SearchableSelect
            t={t}
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setOffset(0); }}
            aria-label={t.status}
          >
            <option value="">{t.allStatuses}</option><option value="available">{t.available}</option><option value="sold">{t.sold}</option>
          </SearchableSelect>
          <SearchableSelect
            t={t}
            value={categoryFilter}
            onChange={(event) => { setCategoryFilter(event.target.value); setOffset(0); }}
            aria-label={t.category}
          >
            <option value="">{t.allCategories}</option>
            {Boolean(categoryFilter) && !dashboard.categories.some((item) => item.category === categoryFilter) &&
              <option value={categoryFilter}>{getCategoryLabel(categoryFilter)}</option>}
            {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
          </SearchableSelect>
        </div>
        {selectedIds.length > 0 && (
          <div className="selection-bar">
            <strong>{t.selectedCards(selectedIds.length)}</strong>
            <button className="button button-primary" onClick={() => setSaleDialogOpen(true)}><FiShoppingBag /> {t.recordSale}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('csv')}><FiDownload /> {t.exportCsv}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('txt')}><FiFileText /> {t.exportTxt}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('pdf')}><FiPrinter /> {t.exportPdf}</button>
            <button className="button button-outline" disabled={printingSale} onClick={() => exportSelectedCards('print')}><FiPrinter /> {t.recordSaleAndPrint}</button>
            <button className="text-button" onClick={() => setSelectedIds([])}>{t.clearSelection}</button>
          </div>
        )}
        {selectedIds.length === 0 && (
          <div className="list-toolbar"><span>{t.searchResults(totalCards)}</span></div>
        )}
        {pagination}
        <div className="inventory-card-area" ref={cardArea}>
          <CardTable
            rows={cards}
            offset={pageOffset}
            selectable
            selection={selectedIds}
            setSelection={setSelectedIds}
            onReturn={setReturningCard}
            renderIdentifier={renderIdentifier}
            t={t}
          />
        </div>
        {pagination}
      </section>
    </>
  );
}
