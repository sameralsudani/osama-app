import { getCategoryLabel, maskPin } from '../utils.js';

export default function CardTable({ rows, offset = 0, sale, selectable = false, returnMode = false, selection = [], setSelection, loading, savingBulkReturn, onReturn, renderIdentifier, t }) {
  const selectableStatus = returnMode ? 'sold' : 'available';
  const visibleIds = rows.filter((card) => card.status === selectableStatus).map((card) => card.id);
  const showActions = selectable && !returnMode;
  const toggleCardIds = (ids) => {
    if (!ids.length) return;
    setSelection((current) => ids.every((id) => current.includes(id))
      ? current.filter((id) => !ids.includes(id))
      : [...new Set([...current, ...ids])]);
  };

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col" aria-label={t.rowNumber}>#</th>
            {selectable && (
              <th className="checkbox-column">
                <input
                  type="checkbox"
                  aria-label={returnMode ? t.selectAllSold : t.selectAllAvailable}
                  checked={visibleIds.length > 0 && visibleIds.every((id) => selection.includes(id))}
                  disabled={returnMode && (loading || savingBulkReturn)}
                  onChange={() => toggleCardIds(visibleIds)}
                />
              </th>
            )}
            <th>{t.cardId}</th><th>{t.serialNumber}</th><th>{t.pin}</th>
            <th>{t.category}</th><th>{t.batch}</th><th>{t.supplierCompany}</th>{sale && <th>{t.company}</th>}<th>{t.status}</th><th>{t.printId}</th>
            {showActions && <th>{t.action}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((card, index) => (
            <tr key={card.id}>
              <td>{offset + index + 1}</td>
              {selectable && (
                <td className="checkbox-column">
                  <input
                    type="checkbox"
                    aria-label={t.selectCard(card.cardId)}
                    checked={selection.includes(card.id)}
                    disabled={card.status !== selectableStatus || (returnMode && (loading || savingBulkReturn))}
                    onChange={() => toggleCardIds([card.id])}
                  />
                </td>
              )}
              <td>{renderIdentifier(card.cardId, t.cardId, 'card-id')}</td>
              <td className="code-cell">{renderIdentifier(card.serial, t.serialNumber)}</td>
              <td className="code-cell">
                <span className="pin-screen">{maskPin(card.pin)}</span>
                <span className="pin-print" aria-hidden="true">{card.pin}</span>
              </td>
              <td><span className="category-chip">{getCategoryLabel(card.category)}</span></td>
              <td>{renderIdentifier(card.batch, t.batch)}</td>
              <td>{card.supplier || '—'}</td>
              {sale && <td>{sale.company || '—'}</td>}
              <td><span className={`status-pill ${card.status}`}>{t[card.status]}</span></td>
              <td className="code-cell">{renderIdentifier(card.printId, t.printId)}</td>
              {showActions && <td>{card.status === 'sold' && (
                <button className="button button-outline button-small" onClick={() => onReturn(card)}>{t.returnToInventory}</button>
              )}</td>}
            </tr>
          ))}
          {!rows.length && (
            <tr><td className="empty-cell" colSpan={9 + Number(Boolean(sale)) + Number(selectable) + Number(showActions)}>{t.noMatchingCards}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
