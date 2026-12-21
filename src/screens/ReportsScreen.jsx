import { useEffect, useMemo, useRef, useState } from 'react';
import ListPagination from '../components/ListPagination.jsx';
import { PageIntro, SectionHeading } from '../components/PageHeadings.jsx';

function SalesHistoryTable({ t, sales, onOpenSale, offset = 0, scrollRef, scrollClass = '' }) {
  return (
    <div className={`table-scroll ${scrollClass}`} ref={scrollRef}>
      <table className="data-table compact">
        <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.saleFilePrintId}</th><th>{t.company}</th><th>{t.saleSource}</th><th>{t.date}</th><th>{t.cardCount}</th><th>{t.action}</th></tr></thead>
        <tbody>
          {sales.map((sale, index) => <tr key={sale.id}><td>{offset + index + 1}</td><td className="code-cell">{sale.fileNumber}</td><td>{sale.company}</td><td>{sale.source || '—'}</td><td>{sale.saleDate}</td><td>{sale.count}</td><td><button className="text-button" onClick={() => onOpenSale(sale.id)}>{t.openFile}</button></td></tr>)}
          {!sales.length && <tr><td colSpan="7" className="empty-cell">{t.noDataToDisplay}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsScreen({ t, direction, sales, fromDate, toDate, onFromDateChange, onToDateChange, onClearDates, onOpenSale, preparingPrint }) {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const historyScroll = useRef(null);
  const pageOffset = Math.min(offset, Math.max(0, Math.ceil(sales.length / pageSize) - 1) * pageSize);
  useEffect(() => { setOffset(0); }, [fromDate, toDate]);
  useEffect(() => { if (offset !== pageOffset) setOffset(pageOffset); }, [offset, pageOffset]);
  useEffect(() => {
    if (historyScroll.current) historyScroll.current.scrollTop = 0;
  }, [pageOffset, pageSize, fromDate, toDate]);
  const reportByCompany = useMemo(() => {
    const groups = new Map();
    sales.forEach((sale) => {
      const entry = groups.get(sale.company) || { company: sale.company, transactions: 0, cards: 0 };
      entry.transactions += 1;
      entry.cards += sale.count;
      groups.set(sale.company, entry);
    });
    return [...groups.values()].sort((a, b) => b.cards - a.cards);
  }, [sales]);
  const salesCount = sales.reduce((sum, sale) => sum + sale.count, 0);

  return (
    <>
      <PageIntro
        title={t.reportsTitle}
        description={t.reportsDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel">
        <div className="filter-row report-filters">
          <label className="date-filter">{t.fromDate}<input type="date" value={fromDate} onChange={(event) => onFromDateChange(event.target.value)} /></label>
          <label className="date-filter">{t.toDate}<input type="date" value={toDate} onChange={(event) => onToDateChange(event.target.value)} /></label>
          <button className="button button-outline" onClick={onClearDates}>{t.allPeriods}</button>
        </div>
        <div className="report-summary">
          <div><small>{t.saleFileCount}</small><strong>{sales.length}</strong></div>
          <div><small>{t.totalCardsSold}</small><strong>{salesCount}</strong></div>
          <div><small>{t.companyCount}</small><strong>{reportByCompany.length}</strong></div>
        </div>
        <SectionHeading
          title={t.salesByCompany}
          subtitle={t.salesByCompanySubtitle}
        />
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.company}</th><th>{t.saleFileCountColumn}</th><th>{t.soldCardsColumn}</th></tr></thead>
            <tbody>
              {reportByCompany.map((row, index) => <tr key={row.company}><td>{index + 1}</td><td className="strong">{row.company}</td><td>{row.transactions}</td><td>{row.cards}</td></tr>)}
              {!reportByCompany.length && <tr><td colSpan="4" className="empty-cell">{t.noSalesInPeriod}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel report-history">
        <SectionHeading
          title={t.salesHistory}
          subtitle={t.selectFileToRetrieve}
        />
        <div className="screen-only">
          <SalesHistoryTable
            t={t}
            sales={sales.slice(pageOffset, pageOffset + pageSize)}
            offset={pageOffset}
            onOpenSale={onOpenSale}
            scrollRef={historyScroll}
            scrollClass="report-history-scroll"
          />
          <ListPagination
            total={sales.length}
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
          sales={sales}
          onOpenSale={onOpenSale}
        /></div>}
      </section>
    </>
  );
}
