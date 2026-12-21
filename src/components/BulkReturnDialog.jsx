export default function BulkReturnDialog({ t, pendingRangeReturn, returnCount, saving, onCancel, onSubmit }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-return-title" onSubmit={onSubmit}>
        <h2 id="bulk-return-title">{t.bulkReturnTitle}</h2>
        <p>{pendingRangeReturn
          ? pendingRangeReturn.range.type === 'printId' && pendingRangeReturn.range.from === pendingRangeReturn.range.to
            ? t.printIdReturnConfirmation(pendingRangeReturn.matches.length, pendingRangeReturn.range.from)
            : pendingRangeReturn.range.type === 'serialExact' || pendingRangeReturn.range.type === 'cardIdExact'
            ? t.singleReturnConfirmation(pendingRangeReturn.range.from)
            : t.rangeReturnConfirmation(pendingRangeReturn.matches.length, pendingRangeReturn.range.from, pendingRangeReturn.range.to)
          : t.bulkReturnConfirmation(returnCount)}</p>
        <div className="modal-actions">
          <button autoFocus type="button" className="button button-outline" disabled={saving} onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? t.savingSale : t.confirmReturn}</button>
        </div>
      </form>
    </div>
  );
}
