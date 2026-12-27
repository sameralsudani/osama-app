import { useEffect, useRef, useState } from 'react';
import { FiDownload, FiSearch, FiTrash2, FiUploadCloud } from 'react-icons/fi';
import ListPagination from '../components/ListPagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { formatOrderDate, getCategoryLabel } from '../utils.js';
import OrderDeletionReports from './OrderDeletionReports.jsx';

export default function OrdersScreen({ t, language, direction, orders, suppliers, filters, pagination, loadingOrders, savingOrder, preparingPrint, renderIdentifier, onImport, openOrderAction, setPreviewOrder, exportOrderSummary, exportDeletionReport }) {
  const [showDeletionReports, setShowDeletionReports] = useState(false);
  const { orderSearch, setOrderSearch, orderStatus, setOrderStatus, orderSupplier, setOrderSupplier } = filters;
  const { orderPageOffset, orderPageSize, setOrderOffset, setOrderPageSize } = pagination;
  const ordersScroll = useRef(null);
  useEffect(() => {
    if (ordersScroll.current) ordersScroll.current.scrollTop = 0;
  }, [orderPageOffset, orderPageSize, orderSearch, orderStatus, orderSupplier]);
  if (showDeletionReports) return <OrderDeletionReports t={t} language={language} direction={direction}
    preparingPrint={preparingPrint} onBack={() => setShowDeletionReports(false)} onExport={exportDeletionReport} />;
  return (
    <>
      <PageIntro
        title={t.ordersTitle}
        description={t.ordersDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel orders-panel">
        <div className="filter-row">
          <label className="search-field inventory-search"><FiSearch /><input value={orderSearch} onChange={(event) => { setOrderSearch(event.target.value); setOrderOffset(0); }} placeholder={t.orderSearch} /></label>
          <SearchableSelect
            t={t}
            aria-label={t.status}
            value={orderStatus}
            onChange={(event) => { setOrderStatus(event.target.value); setOrderOffset(0); }}
          >
            <option value="">{t.allStatuses}</option>
            {['pending', 'completed', 'cancelled'].map((status) => <option key={status} value={status}>{t.orderStatuses[status]}</option>)}
          </SearchableSelect>
          <SearchableSelect
            t={t}
            aria-label={t.supplierCompany}
            value={orderSupplier}
            onChange={(event) => { setOrderSupplier(event.target.value); setOrderOffset(0); }}
          >
            <option value="">{t.allSuppliers}</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.active ? '' : ` (${t.supplierInactive})`}</option>)}
          </SearchableSelect>
          <button className="button button-primary" onClick={onImport}><FiUploadCloud />{t.navImport}</button>
          <button className="button button-outline" disabled={savingOrder} onClick={() => setShowDeletionReports(true)}>{t.deletionReportsTitle}</button>
        </div>
        {loadingOrders && <div className="loading-bar" aria-label={t.loading} />}
        <div className="table-scroll orders-table-scroll" ref={ordersScroll}>
          <table className="data-table">
            <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.orderNumber}</th><th>{t.supplierCompany}</th><th>{t.category}</th><th>{t.quantity}</th><th>{t.orderDate}</th><th>{t.batch}</th><th>{t.status}</th><th>{t.action}</th></tr></thead>
            <tbody>
              {(preparingPrint ? orders : orders.slice(orderPageOffset, orderPageOffset + orderPageSize)).map((order, index) => (
                <tr key={order.id}>
                  <td>{(preparingPrint ? 0 : orderPageOffset) + index + 1}</td><td className="code-cell">{renderIdentifier(order.orderNumber, t.orderNumber)}</td><td className="strong">{order.company || '—'}</td><td>{getCategoryLabel(order.category)}</td><td>{order.quantity}</td>
                  <td><bdi>{formatOrderDate(order.orderDate, order.createdAtUtc, t.timePeriods)}</bdi></td>
                  <td className="code-cell">{renderIdentifier(order.batch, t.batch)}</td>
                  <td><span className={`status-pill ${order.status}`}>{t.orderStatuses[order.status]}</span></td>
                  <td><div className="order-actions">
                    {order.status === 'pending' && <>
                      <button className="button button-small button-primary" disabled={savingOrder} onClick={() => openOrderAction(order, 'fulfill')}><FiUploadCloud />{t.fulfillOrder}</button>
                      <button className="button button-small button-outline" disabled={savingOrder} onClick={() => openOrderAction(order, 'cancel')}>{t.cancelOrder}</button>
                    </>}
                    <button className="button button-small button-outline" aria-label={`${t.previewOrderCards}: ${order.orderNumber}`} disabled={savingOrder} onClick={() => setPreviewOrder(order)}>{t.previewOrderCards}</button>
                    <button className="button button-small button-outline" disabled={savingOrder} onClick={() => exportOrderSummary(order)}><FiDownload />{t.exportOrderSummary}</button>
                    <button className="button button-small button-danger" disabled={savingOrder} onClick={() => openOrderAction(order, 'delete')}><FiTrash2 />{t.deleteOrder}</button>
                  </div></td>
                </tr>
              ))}
              {!orders.length && <tr><td colSpan="9" className="empty-cell">{loadingOrders ? t.loading : t.noOrders}</td></tr>}
            </tbody>
          </table>
        </div>
        <ListPagination
          total={orders.length}
          offset={orderPageOffset}
          size={orderPageSize}
          setPageOffset={setOrderOffset}
          setSize={setOrderPageSize}
          label={t.ordersPagination}
          sizeLabel={t.ordersPerPage}
          t={t}
          direction={direction}
        />
      </section>
    </>
  );
}
