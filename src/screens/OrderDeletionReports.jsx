import { useEffect, useState } from 'react';
import ListPagination from '../components/ListPagination.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { getCategoryLabel, maskPin } from '../utils.js';
import { localizeError } from '../i18n.js';

export default function OrderDeletionReports({ t, language, direction, preparingPrint, onBack, onExport }) {
  const [reports, setReports] = useState([]);
  const [reportId, setReportId] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [offset, setOffset] = useState(0);
  const [size, setSize] = useState(25);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotice(null);
    setReport(null);
    async function load() {
      try {
        if (typeof window.cardApp?.listOrderDeletionReports !== 'function' ||
            typeof window.cardApp.getOrderDeletionReport !== 'function') throw new Error(t.deletionReportsRestart);
        const result = reportId == null
          ? await window.cardApp.listOrderDeletionReports()
          : await window.cardApp.getOrderDeletionReport(reportId);
        if (reportId == null ? !Array.isArray(result) : !Array.isArray(result?.cards)) {
          throw new Error(t.deletionReportsInvalid);
        }
        if (!active) return;
        if (reportId == null) setReports(result);
        else setReport(result);
      } catch (error) {
        if (!active) return;
        console.error('Unable to load order deletion reports', error);
        setNotice({ type: 'error', text: t.deletionReportsFailed(localizeError(error, language)) });
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [reportId, t, language]);

  const exportReport = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const result = await onExport(report);
      if (!result || typeof result.canceled !== 'boolean') throw new Error(t.deletionReportsInvalid);
      if (!result.canceled) setNotice({ type: 'success', text: t.fileSaved('CSV') });
    } catch (error) {
      console.error('Unable to export order deletion report', error);
      setNotice({ type: 'error', text: t.exportFailed(localizeError(error, language)) });
    } finally {
      setExporting(false);
    }
  };
  const selectReport = (id) => {
    setOffset(0);
    setReport(null);
    setLoading(true);
    setReportId(id);
  };
  const rows = reportId == null ? reports : report?.cards || [];
  const visibleRows = preparingPrint ? rows : rows.slice(offset, offset + size);

  return (
    <>
      <PageIntro title={t.deletionReportsTitle} description={t.deletionReportsDescription} eyebrow={t.pageEyebrow} />
      <section className="panel orders-panel">
        <div className="filter-row screen-only">
          <button className="button button-outline" disabled={exporting} onClick={() => {
            if (reportId == null) onBack();
            else selectReport(null);
          }}>{reportId == null ? t.ordersTitle : t.deletionReportsTitle}</button>
          {report && <>
            <button className="button button-outline" disabled={exporting} onClick={exportReport}>{t.exportDeletionReport}</button>
            <button className="button button-outline" onClick={() => window.print()}>{t.printList}</button>
          </>}
        </div>
        {notice && <div className={`notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</div>}
        {loading && <div className="loading-bar" aria-label={t.loading} />}
        {report && <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>{t.orderNumber}</th><th>{t.supplierCompany}</th><th>{t.category}</th><th>{t.batch}</th><th>{t.quantity}</th><th>{t.orderDate}</th><th>{t.status}</th><th>{t.deletedAt}</th><th>{t.deletedCardCount}</th></tr></thead>
            <tbody><tr><td>{report.orderNumber}</td><td>{report.supplier || '—'}</td><td>{getCategoryLabel(report.category)}</td><td>{report.batch || '—'}</td><td>{report.quantity}</td><td>{report.orderDate}</td><td>{t.orderStatuses[report.status]}</td><td>{report.deletedAt}</td><td>{report.deletedCardCount}</td></tr></tbody>
          </table>
        </div>}
        <div className="table-scroll orders-table-scroll">
          <table className="data-table">
            <thead>{report ? <tr><th>#</th><th>{t.cardId}</th><th>{t.serialNumber}</th><th>{t.pin}</th><th>{t.category}</th><th>{t.cardExpirationDate}</th><th>{t.batch}</th></tr>
              : <tr><th>#</th><th>{t.orderNumber}</th><th>{t.supplierCompany}</th><th>{t.category}</th><th>{t.batch}</th><th>{t.quantity}</th><th>{t.orderDate}</th><th>{t.deletedAt}</th><th>{t.deletedCardCount}</th><th>{t.action}</th></tr>}</thead>
            <tbody>
              {!loading && visibleRows.map((row, index) => report
                ? <tr key={row.cardId}><td>{(preparingPrint ? 0 : offset) + index + 1}</td><td className="code-cell">{row.cardId}</td><td className="code-cell">{row.serial}</td><td className="code-cell">{maskPin(row.pin)}</td><td>{getCategoryLabel(row.category)}</td><td>{row.expiresOn || '—'}</td><td>{row.batch || '—'}</td></tr>
                : <tr key={row.id}><td>{(preparingPrint ? 0 : offset) + index + 1}</td><td className="code-cell">{row.orderNumber}</td><td>{row.supplier || '—'}</td><td>{getCategoryLabel(row.category)}</td><td>{row.batch || '—'}</td><td>{row.quantity}</td><td>{row.orderDate}</td><td>{row.deletedAt}</td><td>{row.deletedCardCount}</td><td><button className="button button-small button-outline" onClick={() => selectReport(row.id)}>{t.viewDetails}</button></td></tr>)}
              {!loading && !rows.length && <tr><td colSpan={report ? 7 : 10} className="empty-cell">{t.noDataToDisplay}</td></tr>}
            </tbody>
          </table>
        </div>
        <ListPagination total={rows.length} offset={offset} size={size} setPageOffset={setOffset} setSize={setSize}
          label={t.ordersPagination} sizeLabel={t.ordersPerPage} t={t} direction={direction} />
      </section>
    </>
  );
}
