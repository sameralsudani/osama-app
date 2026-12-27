import { useEffect, useRef } from 'react';
import { FiDownload, FiPrinter, FiRotateCcw, FiSearch, FiX } from 'react-icons/fi';
import CardTable from '../components/CardTable.jsx';
import ListPagination from '../components/ListPagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { getCategoryLabel } from '../utils.js';

function SalesTable({ rows, t, selectedSale, openSaleDetails, onReturnPrint, preparingPrintReturn, offset = 0, scrollClass = '', scrollRef }) {
  return (
    <div className={`table-scroll ${scrollClass}`} ref={scrollRef}>
      <table className="data-table">
        <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.saleFilePrintId}</th><th>{t.company}</th><th>{t.saleSource}</th><th>{t.category}</th><th>{t.date}</th><th>{t.cardCount}</th><th>{t.saleExportFormat}</th><th>{t.action}</th></tr></thead>
        <tbody>
          {rows.map((sale, index) => (
            <tr key={sale.id} className={selectedSale === sale.id ? 'selected-row' : ''}>
              <td>{offset + index + 1}</td>
              <td className="code-cell">{sale.fileNumber}</td><td className="strong">{sale.company}</td><td>{sale.source || '—'}</td>
              <td>{Array.isArray(sale.categories) ? sale.categories.map(getCategoryLabel).join(', ') || '—' : t.salesCategoryRestart}</td>
              <td>{sale.saleDate}</td><td>{sale.count}</td>
              <td>{sale.exportFormat?.toUpperCase() || '—'}</td>
              <td><div className="sales-row-actions">
                <button type="button" className="button button-small button-outline" onClick={(event) => openSaleDetails(sale.id, event.currentTarget)}>{t.viewDetails}</button>
                <button
                  type="button"
                  className="button button-small button-outline"
                  aria-label={t.returnAllPrintCardsFor(sale.fileNumber)}
                  disabled={preparingPrintReturn}
                  onClick={() => onReturnPrint(sale)}
                ><FiRotateCcw /> {t.returnAllPrintCards}</button>
              </div></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan="9" className="empty-cell">{t.noSalesInRange}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function SalesScreen({ t, direction, sales, salesOptions = sales, categories, companies, filters, pagination, details, preparingPrint, printingSale, preparingPrintReturn, renderIdentifier, openSaleDetails, onReturnPrint, saveCardsFile, printSaleCards, notice, dismissNotice }) {
  const detailsTrigger = useRef(null);
  const salesTableScroll = useRef(null);
  const saleCardsList = useRef(null);
  const { salesSearch, setSalesSearch, salesCategory = '', setSalesCategory, salesCompany = '', setSalesCompany, fromDate, setFromDate, toDate, setToDate } = filters;
  const { salesPageOffset, salesPageSize, setSalesOffset, setSalesPageSize,
    saleCardsPageOffset, saleCardsPageSize, setSaleCardsOffset, setSaleCardsPageSize } = pagination;
  const { selectedSale, setSelectedSale, selectedSaleRecord, saleCategories, saleCategory,
    setSaleCategory, visibleSaleCards } = details;
  const categoryOptions = new Map((categories || []).map(({ code, label }) => [code, label]));
  const companyOptions = new Map((companies || []).map(({ id, name }) => [String(id), name]));
  for (const sale of salesOptions) {
    if (sale.companyId && !companyOptions.has(String(sale.companyId))) companyOptions.set(String(sale.companyId), sale.company);
    for (const category of sale.categories || []) {
      if (!categoryOptions.has(category)) categoryOptions.set(category, getCategoryLabel(category));
    }
  }
  if (salesCategory && !categoryOptions.has(salesCategory)) categoryOptions.set(salesCategory, getCategoryLabel(salesCategory));

  useEffect(() => {
    if (salesTableScroll.current) salesTableScroll.current.scrollTop = 0;
  }, [salesPageOffset, salesPageSize, salesSearch, salesCategory, salesCompany, fromDate, toDate]);
  useEffect(() => {
    const scroll = saleCardsList.current?.querySelector('.table-scroll');
    if (scroll) scroll.scrollTop = 0;
  }, [selectedSale, saleCategory, saleCardsPageOffset, saleCardsPageSize]);
  const showDetails = (saleId, trigger) => {
    detailsTrigger.current = trigger;
    openSaleDetails(saleId);
  };
  const closeDetails = () => {
    setSelectedSale(null);
    detailsTrigger.current?.focus();
  };
  const handleDialogKeyDown = (event) => {
    if (event.key === 'Escape' && event.target.getAttribute('aria-expanded') !== 'true' &&
        event.target.getAttribute('aria-invalid') !== 'true') {
      event.stopPropagation();
      closeDetails();
    } else if (event.key === 'Tab') {
      const controls = [...event.currentTarget.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((element) => !element.closest('.print-only'));
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  return (
    <>
      <PageIntro
        title={t.salesTitle}
        description={t.salesDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel sales-panel">
        <div className="filter-row sales-filters">
          <label className="search-field inventory-search"><FiSearch /><input value={salesSearch} onChange={(event) => setSalesSearch(event.target.value)} placeholder={t.salesSearch} /></label>
          <SearchableSelect
            t={t}
            value={salesCategory}
            onChange={(event) => setSalesCategory(event.target.value)}
            aria-label={t.category}
          >
            <option value="">{t.allCategories}</option>
            {[...categoryOptions].map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </SearchableSelect>
          <SearchableSelect
            t={t}
            value={salesCompany}
            onChange={(event) => setSalesCompany(event.target.value)}
            aria-label={t.company}
          >
            <option value="">{t.allCompanies}</option>
            {[...companyOptions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </SearchableSelect>
          <label className="date-filter">{t.from}<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
          <label className="date-filter">{t.to}<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
        </div>
        <div className="screen-only sales-list">
          <SalesTable
            rows={sales.slice(salesPageOffset, salesPageOffset + salesPageSize)}
            offset={salesPageOffset}
            t={t}
            selectedSale={selectedSale}
            openSaleDetails={showDetails}
            onReturnPrint={onReturnPrint}
            preparingPrintReturn={preparingPrintReturn}
            scrollClass="sales-table-scroll"
            scrollRef={salesTableScroll}
          />
          <ListPagination
            total={sales.length}
            offset={salesPageOffset}
            size={salesPageSize}
            setPageOffset={setSalesOffset}
            setSize={setSalesPageSize}
            label={t.salesPagination}
            sizeLabel={t.salesPerPage}
            t={t}
            direction={direction}
          />
        </div>
        {preparingPrint && <div className="print-only"><SalesTable
          rows={sales}
          t={t}
          selectedSale={selectedSale}
          openSaleDetails={showDetails}
          onReturnPrint={onReturnPrint}
          preparingPrintReturn={preparingPrintReturn}
        /></div>}
      </section>
      {selectedSaleRecord && (
        <div className="modal-backdrop sale-detail-backdrop" role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetails(); }}>
        <section className="panel sale-detail-panel" role="dialog" aria-modal="true" aria-labelledby="sale-details-title" onKeyDown={handleDialogKeyDown}>
          <div className="detail-heading">
            <div><p className="eyebrow">{t.saleDetails}</p><h3 id="sale-details-title">{selectedSaleRecord.company} <span>{selectedSaleRecord.fileNumber}</span></h3></div>
            <button className="icon-button" onClick={closeDetails} aria-label={t.close} autoFocus><FiX /></button>
          </div>
          {notice && <div className={`notice ${notice.type}`} role="status"><span>{notice.text}</span><button onClick={dismissNotice} aria-label={t.closeNotice}><FiX /></button></div>}
          <p className="detail-meta">{t.saleSource}: {selectedSaleRecord.source || '—'} <span>·</span> {t.date}: {selectedSaleRecord.saleDate} <span>·</span> {t.cards}: {visibleSaleCards.length}</p>
          {saleCategories.length > 1 && (
            <label>{t.saleCategory}
              <SearchableSelect
                t={t}
                value={saleCategory}
                onChange={(event) => { setSaleCategory(event.target.value); setSaleCardsOffset(0); }}
              >
                <option value="">{t.chooseSaleCategory}</option>
                {saleCategories.map((category) => <option key={category} value={category}>{getCategoryLabel(category)}</option>)}
              </SearchableSelect>
            </label>
          )}
          <div className="export-actions">
            {['txt', 'csv', 'xlsx', 'pdf'].map((format) => (
              <button className="button button-outline" key={format} disabled={!visibleSaleCards.length} onClick={() => saveCardsFile(format, visibleSaleCards, selectedSaleRecord)}>
                {format === 'pdf' ? <FiPrinter /> : <FiDownload />} {t.export} {format.toUpperCase()}
              </button>
            ))}
            <button className="button button-outline" disabled={printingSale || !visibleSaleCards.length} onClick={() => printSaleCards(selectedSaleRecord, saleCategories.length > 1 ? saleCategory : undefined)}><FiPrinter /> {printingSale ? t.printing : t.printCards}</button>
            <button className="button button-outline" disabled={!visibleSaleCards.length} onClick={() => window.print()}><FiPrinter /> {t.printList}</button>
          </div>
          <div className="screen-only sale-detail-list" ref={saleCardsList}>
            <CardTable
              rows={visibleSaleCards.slice(saleCardsPageOffset, saleCardsPageOffset + saleCardsPageSize)}
              offset={saleCardsPageOffset}
              sale={selectedSaleRecord}
              renderIdentifier={renderIdentifier}
              t={t}
            />
            <ListPagination
              total={visibleSaleCards.length}
              offset={saleCardsPageOffset}
              size={saleCardsPageSize}
              setPageOffset={setSaleCardsOffset}
              setSize={setSaleCardsPageSize}
              label={t.saleCardsPagination}
              sizeLabel={t.rowsPerPage}
              t={t}
              direction={direction}
            />
          </div>
          {preparingPrint && <div className="print-only"><CardTable
            rows={visibleSaleCards}
            sale={selectedSaleRecord}
            renderIdentifier={renderIdentifier}
            t={t}
          /></div>}
        </section>
        </div>
      )}
    </>
  );
}
