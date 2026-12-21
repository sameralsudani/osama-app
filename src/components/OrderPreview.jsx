import { useEffect, useRef, useState } from 'react';
import { FiSearch, FiTrash2 } from 'react-icons/fi';
import { localizeError } from '../i18n.js';
import { getCategoryLabel, maskPin } from '../utils.js';
import ListPagination from './ListPagination.jsx';

export default function OrderPreview({ order, language, t, direction, pageSize, setPageSize, onClose, onCardDeleted, renderIdentifier }) {
  const [cards, setCards] = useState(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [cardToDelete, setCardToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  useEffect(() => {
    let active = true;
    setCards(null);
    setError('');
    const loadOrderCards = async () => {
      try {
        if (typeof window.cardApp?.getOrderCards !== 'function') throw new Error(t.ordersRestart);
        const result = await window.cardApp.getOrderCards(order.id, {
          query: search, limit: pageSize, offset,
        });
        if (!active) return;
        if (offset > 0 && offset >= result.total) {
          setOffset(Math.max(0, Math.ceil(result.total / pageSize) - 1) * pageSize);
        } else {
          setCards(result);
        }
      } catch (loadError) {
        if (!active) return;
        console.error('Unable to load order cards', loadError);
        setError(t.orderCardsLoadFailed(localizeError(loadError, language)));
      }
    };
    const timer = setTimeout(loadOrderCards, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [order, offset, pageSize, search, reload, language, t]);

  const confirmDelete = async (event) => {
    event.preventDefault();
    if (!cardToDelete || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      if (typeof window.cardApp?.deleteOrderCard !== 'function') throw new Error(t.ordersRestart);
      await window.cardApp.deleteOrderCard(order.id, cardToDelete.id);
      setCardToDelete(null);
      setMessage(t.orderCardDeleted);
      setReload((value) => value + 1);
      await onCardDeleted(cardToDelete.id);
    } catch (deleteFailure) {
      console.error('Unable to delete order card', deleteFailure);
      setDeleteError(t.orderCardDeleteFailed(localizeError(deleteFailure, language)));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="modal-backdrop" role="presentation">
        <section className="sale-modal order-preview-modal" role="dialog" aria-modal="true" aria-labelledby="order-preview-title">
          <header className="order-preview-header">
            <h2 id="order-preview-title">{t.previewOrderCards} — {order.orderNumber}</h2>
            <p>{getCategoryLabel(order.category)} · {order.company || '—'}</p>
            <label className="search-field">
              <FiSearch />
              <input aria-label={t.orderCardsSearch} placeholder={t.orderCardsSearch} value={search} onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
                setMessage('');
              }} />
            </label>
            {message && <p role="status">{message}</p>}
          </header>
          <div className="table-scroll order-preview-content">
            {error ? (
              <div role="alert">
                <p className="import-row-error">{error}</p>
                <button type="button" className="button button-outline button-small" onClick={() => setReload((value) => value + 1)}>{t.retry}</button>
              </div>
            ) : !cards ? <p role="status">{t.loading}</p> : (
              <table className="data-table">
                <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.cardId}</th><th>{t.serialNumber}</th><th>{t.pin}</th><th>{t.cardExpirationDate}</th><th>{t.status}</th><th>{t.action}</th></tr></thead>
                <tbody>
                  {cards.cards.map((card, index) => (
                    <tr key={card.id}>
                      <td>{offset + index + 1}</td>
                      <td>{renderIdentifier(card.cardId, t.cardId, 'card-id')}</td>
                      <td className="code-cell">{renderIdentifier(card.serial, t.serialNumber)}</td>
                      <td className="code-cell">{maskPin(card.pin)}</td>
                      <td><bdi>{card.expiresOn || '—'}</bdi></td>
                      <td><span className={`status-pill ${card.status}`}>{t[card.status]}</span></td>
                      <td><button type="button" className="button button-danger button-small"
                        aria-label={`${t.deleteOrderCard}: ${card.cardId}`}
                        onClick={() => { setDeleteError(''); setCardToDelete(card); }}>
                        <FiTrash2 />{t.deleteOrderCard}
                      </button></td>
                    </tr>
                  ))}
                  {!cards.cards.length && <tr><td className="empty-cell" colSpan="7">{t.noMatchingCards}</td></tr>}
                </tbody>
              </table>
            )}
          </div>
          <footer className="order-preview-footer">
            {cards && <ListPagination
              total={cards.total}
              offset={offset}
              size={pageSize}
              setPageOffset={setOffset}
              setSize={setPageSize}
              label={t.orderCardsPagination}
              sizeLabel={t.rowsPerPage}
              t={t}
              direction={direction}
            />}
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>{t.close}</button></div>
          </footer>
        </section>
      </div>
      {cardToDelete && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="delete-order-card-title" onSubmit={confirmDelete}>
            <h2 id="delete-order-card-title">{t.deleteOrderCard}</h2>
            <p>{t.deleteOrderCardConfirmation(cardToDelete.cardId)}</p>
            {deleteError && <p className="import-row-error" role="alert">{deleteError}</p>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" autoFocus disabled={deleting} onClick={() => setCardToDelete(null)}>{t.cancel}</button>
              <button type="submit" className="button button-danger" disabled={deleting}>{deleting ? t.savingSale : t.deleteOrderCard}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
