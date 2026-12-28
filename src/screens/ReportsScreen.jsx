import { useEffect, useMemo, useRef, useState } from 'react';
import { FiDownload, FiSearch } from 'react-icons/fi';
import ExportColumnsDialog from '../components/ExportColumnsDialog.jsx';
import ListPagination from '../components/ListPagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { getCategoryLabel } from '../utils.js';

function SalesHistoryTable({
  t, sales, onOpenSale, categoryOptions, supplierOptions, offset = 0, scrollRef, scrollClass = '',
}) {
  return (
    <div className={`table-scroll ${scrollClass}`} ref={scrollRef}>
      <table className="data-table">
        <thead><tr>
          <th scope="col" aria-label={t.rowNumber}>#</th>
          <th>{t.saleFilePrintId}</th>
          <th>{t.company}</th>
          <th>{t.category}</th>
          <th>{t.supplierCompany}</th>
          <th>{t.date}</th>
          <th>{t.cardCount}</th>
          <th>{t.saleExportFormat}</th>
          <th>{t.action}</th>
        </tr></thead>
        <tbody>
          {sales.map((sale, index) => {
            const groups = sale.reportGroups || sale.cardGroups || [];
            const categoryCodes = groups.length ? groups.map(({ category }) => category) : sale.categories || [];
            const categoryLabels = [...new Set(categoryCodes)]
              .map((code) => categoryOptions.get(code) || getCategoryLabel(code));
            const supplierNames = [...new Set(groups
              .filter(({ supplierId }) => supplierId != null)
              .map(({ supplierId }) => supplierOptions.get(String(supplierId)) || String(supplierId)))];
            return (
              <tr key={sale.id}>
                <td>{offset + index + 1}</td>
                <td className="code-cell">{sale.fileNumber}</td>
                <td className="strong">{sale.company}</td>
                <td>{categoryLabels.join(', ') || '—'}</td>
                <td>{supplierNames.join(', ') || '—'}</td>
                <td>{sale.saleDate}</td>
                <td>{sale.reportCount ?? sale.count}</td>
                <td>{sale.exportFormat?.toUpperCase() || '—'}</td>
                <td><div className="sales-row-actions">
                  <button type="button" className="button button-small button-outline" onClick={() => onOpenSale(sale.id)}>{t.viewDetails}</button>
                </div></td>
              </tr>
            );
          })}
          {!sales.length && <tr><td colSpan="9" className="empty-cell">{t.noSalesInPeriod}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsScreen({
  t, direction, sales, categories = [], companies = [], suppliers = [], fromDate, toDate,
  categoryFilter = '', companyFilter = '',
  search = '', onSearchChange,
  onCategoryChange, onCompanyChange, onFromDateChange, onToDateChange,
  onOpenSale, preparingPrint, onExportHistory, exportingHistory = false,
}) {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [choosingColumns, setChoosingColumns] = useState(false);
  const historyScroll = useRef(null);
  const categoryOptions = new Map((categories || []).map(({ code, label }) => [code, label]));
  const companyOptions = new Map((companies || []).map(({ id, name }) => [String(id), name]));
  const supplierOptions = new Map((suppliers || []).map(({ id, name }) => [String(id), name]));
  for (const sale of sales) {
    if (sale.companyId && !companyOptions.has(String(sale.companyId))) companyOptions.set(String(sale.companyId), sale.company);
    for (const group of sale.cardGroups || []) {
      if (!categoryOptions.has(group.category)) categoryOptions.set(group.category, getCategoryLabel(group.category));
    }
  }
  const filteredSales = useMemo(() => sales.map((sale) => {
    const reportGroups = (sale.cardGroups || []).filter((group) => !categoryFilter || group.category === categoryFilter);
    const reportCount = categoryFilter
      ? reportGroups.reduce((count, group) => count + group.count, 0)
      : sale.count;
    return { ...sale, reportCount, reportGroups };
  }).filter((sale) => (
    (!companyFilter || String(sale.companyId) === companyFilter) &&
    (!categoryFilter || sale.reportCount > 0)
  )), [sales, categoryFilter, companyFilter]);
  const pageOffset = Math.min(offset, Math.max(0, Math.ceil(filteredSales.length / pageSize) - 1) * pageSize);
  useEffect(() => { setOffset(0); }, [fromDate, toDate, categoryFilter, companyFilter, search]);
  useEffect(() => { if (offset !== pageOffset) setOffset(pageOffset); }, [offset, pageOffset]);
  useEffect(() => {
    if (historyScroll.current) historyScroll.current.scrollTop = 0;
  }, [pageOffset, pageSize, fromDate, toDate, categoryFilter, companyFilter, search]);

  return (
    <>
      <PageIntro
        title={t.reportsTitle}
        description={t.reportsDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel sales-panel report-history">
        <div className="filter-row sales-filters">
          <label className="search-field inventory-search">
            <FiSearch />
            <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder={t.salesSearch} aria-label={t.salesSearch} />
          </label>
          <SearchableSelect
            t={t}
            value={categoryFilter}
            onChange={(event) => onCategoryChange(event.target.value)}
            aria-label={t.category}
          >
            <option value="">{t.allCategories}</option>
            {[...categoryOptions].map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </SearchableSelect>
          <SearchableSelect
            t={t}
            value={companyFilter}
            onChange={(event) => onCompanyChange(event.target.value)}
            aria-label={t.company}
          >
            <option value="">{t.allCompanies}</option>
            {[...companyOptions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </SearchableSelect>
          <label className="date-filter">{t.from}<input type="date" value={fromDate} onChange={(event) => onFromDateChange(event.target.value)} /></label>
          <label className="date-filter">{t.to}<input type="date" value={toDate} onChange={(event) => onToDateChange(event.target.value)} /></label>
          <button type="button" className="button button-outline screen-only" title={t.exportSalesHistoryHint} disabled={exportingHistory} onClick={() => setChoosingColumns(true)}>
            <FiDownload />{exportingHistory ? t.exportingSalesHistory : t.exportSalesHistory}
          </button>
        </div>
        <div className="screen-only sales-list">
          <SalesHistoryTable
            t={t}
            sales={filteredSales.slice(pageOffset, pageOffset + pageSize)}
            offset={pageOffset}
            onOpenSale={onOpenSale}
            categoryOptions={categoryOptions}
            supplierOptions={supplierOptions}
            scrollRef={historyScroll}
            scrollClass="sales-table-scroll report-history-scroll"
          />
          <ListPagination
            total={filteredSales.length}
            offset={pageOffset}
            size={pageSize}
            setPageOffset={setOffset}
            setSize={setPageSize}
            label={t.salesPagination}
            sizeLabel={t.salesPerPage}
            t={t}
            direction={direction}
          />
        </div>
        {preparingPrint && <div className="print-only"><SalesHistoryTable
          t={t}
          sales={filteredSales}
          onOpenSale={onOpenSale}
          categoryOptions={categoryOptions}
          supplierOptions={supplierOptions}
        /></div>}
      </section>
      {choosingColumns && <ExportColumnsDialog
        t={t}
        direction={direction}
        onCancel={() => setChoosingColumns(false)}
        onConfirm={(columns) => {
          setChoosingColumns(false);
          onExportHistory({ saleIds: filteredSales.map(({ id }) => id), category: categoryFilter, columns });
        }}
      />}
    </>
  );
}
