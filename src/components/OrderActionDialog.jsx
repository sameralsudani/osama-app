import { getCategoryLabel } from '../utils.js';

export default function OrderActionDialog({
  t, orderAction, orderActionError, orderFiles, setOrderFiles, orderExpirationDate,
  setOrderExpirationDate, savingOrder, onCancel, onSubmit,
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="order-action-title" onSubmit={onSubmit}>
        <h2 id="order-action-title">{orderAction.kind === 'fulfill' ? t.fulfillOrder : orderAction.kind === 'delete' ? t.deleteOrder : t.cancelOrder}</h2>
        <p>{orderAction.kind === 'fulfill'
          ? t.fulfillOrderNote({ ...orderAction.order, category: getCategoryLabel(orderAction.order.category) })
          : orderAction.kind === 'delete'
            ? t.deleteOrderConfirmation(orderAction.order.orderNumber, orderAction.order.linkedCardCount)
          : t.cancelOrderConfirmation(orderAction.order.orderNumber)}</p>
        {orderAction.kind === 'delete' && <p>{t.deleteOrderWarning}</p>}
        {orderAction.kind === 'fulfill' && <>
          <label>{t.orderFiles}<input type="file" accept=".txt,.csv,.xls,.xlsx" required multiple disabled={savingOrder} onChange={(event) => setOrderFiles(Array.from(event.target.files))} /></label>
          <label>{t.fallbackExpirationDate}<input type="date" value={orderExpirationDate} disabled={savingOrder} onChange={(event) => setOrderExpirationDate(event.target.value)} /></label>
          <p>{t.fallbackExpirationNote}</p>
          <p>{t.fulfillOrderWarning}</p>
        </>}
        {orderActionError && <div className="notice error" role="alert">{orderActionError}</div>}
        <div className="modal-actions">
          <button type="button" className="button button-outline" disabled={savingOrder} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className={`button ${orderAction.kind === 'delete' ? 'button-danger' : 'button-primary'}`} disabled={savingOrder || (orderAction.kind === 'fulfill' && !orderFiles.length)}>{savingOrder ? t.savingSale : orderAction.kind === 'fulfill' ? t.fulfillOrder : orderAction.kind === 'delete' ? t.deleteOrder : t.cancelOrder}</button>
        </div>
      </form>
    </div>
  );
}
