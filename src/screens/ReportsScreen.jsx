import { useMemo } from 'react';
import { PageIntro, SectionHeading } from '../components/PageHeadings.jsx';

export default function ReportsScreen({ t, sales, fromDate, toDate, onFromDateChange, onToDateChange, onClearDates, onOpenSale }) {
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
      <PageIntro title={t.reportsTitle} description={t.reportsDescription} eyebrow={t.pageEyebrow} />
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
        <SectionHeading title={t.salesByCompany} subtitle={t.salesByCompanySubtitle} />
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>{t.company}</th><th>{t.saleFileCountColumn}</th><th>{t.soldCardsColumn}</th></tr></thead>
            <tbody>
              {reportByCompany.map((row) => <tr key={row.company}><td className="strong">{row.company}</td><td>{row.transactions}</td><td>{row.cards}</td></tr>)}
              {!reportByCompany.length && <tr><td colSpan="3" className="empty-cell">{t.noSalesInPeriod}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel report-history">
        <SectionHeading title={t.salesHistory} subtitle={t.selectFileToRetrieve} />
        <div className="table-scroll">
          <table className="data-table compact">
            <thead><tr><th>{t.saleFilePrintId}</th><th>{t.company}</th><th>{t.saleSource}</th><th>{t.date}</th><th>{t.cardCount}</th><th>{t.action}</th></tr></thead>
            <tbody>
              {sales.map((sale) => <tr key={sale.id}><td className="code-cell">{sale.fileNumber}</td><td>{sale.company}</td><td>{sale.source || '—'}</td><td>{sale.saleDate}</td><td>{sale.count}</td><td><button className="text-button" onClick={() => onOpenSale(sale.id)}>{t.openFile}</button></td></tr>)}
              {!sales.length && <tr><td colSpan="6" className="empty-cell">{t.noDataToDisplay}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
