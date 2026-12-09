import { getCategoryLabel } from '../utils.js';

export default function ImportDialogs({ queue, t, renderIdentifier }) {
  const { resetQueueConfirmation, setResetQueueConfirmation, resetImportQueue, loadingImportFiles, uploadingImports,
    duplicateReview, setDuplicateReview, duplicateSearch, setDuplicateSearch, duplicateOffset, setDuplicateOffset,
    matchingDuplicates } = queue;
  return (
    <>
      {resetQueueConfirmation && (
        <div className="modal-backdrop" role="presentation">
          <section className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="reset-queue-title">
            <h2 id="reset-queue-title">{t.resetUploadQueue}</h2>
            <p>{t.resetUploadQueueConfirmation}</p>
            <div className="modal-actions">
              <button type="button" className="button button-outline" onClick={() => setResetQueueConfirmation(false)}>{t.cancel}</button>
              <button type="button" className="button button-primary" disabled={loadingImportFiles || uploadingImports} onClick={resetImportQueue}>{t.resetUploadQueue}</button>
            </div>
          </section>
        </div>
      )}
      {duplicateReview && (
        <div className="modal-backdrop" role="presentation">
          <section className="sale-modal duplicate-modal" role="dialog" aria-modal="true" aria-labelledby="duplicate-review-title">
            <h2 id="duplicate-review-title">{t.reviewDuplicates} — {getCategoryLabel(duplicateReview.category)}</h2>
            <p>{t.duplicateReviewNote}</p>
            <label>{t.duplicateReviewSearch}
              <input autoFocus value={duplicateSearch} onChange={(event) => {
                setDuplicateSearch(event.target.value);
                setDuplicateOffset(0);
              }} />
            </label>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.serialNumber}</th><th>{t.cardId}</th><th>{t.category}</th><th>{t.batch}</th><th>{t.supplierCompany}</th><th>{t.status}</th><th>{t.printId}</th></tr></thead>
                <tbody>
                  {matchingDuplicates.slice(duplicateOffset, duplicateOffset + 50).map((card, index) => (
                    <tr key={duplicateOffset + index}>
                      <td>{duplicateOffset + index + 1}</td>
                      <td className="code-cell">{renderIdentifier(card.serial, t.serialNumber)}</td>
                      <td className="code-cell">{renderIdentifier(card.cardId, t.cardId)}</td>
                      <td>{getCategoryLabel(card.category)}</td>
                      <td className="code-cell">{renderIdentifier(card.batch, t.batch)}</td>
                      <td>{card.supplier || '—'}</td>
                      <td><span className={`status-pill ${card.status}`}>{t[card.status]}</span></td>
                      <td className="code-cell">{renderIdentifier(card.printId, t.printId)}</td>
                    </tr>
                  ))}
                  {!matchingDuplicates.length && <tr><td className="empty-cell" colSpan="8">{t.noMatchingCards}</td></tr>}
                </tbody>
              </table>
            </div>
            <nav className="pagination" aria-label={t.duplicatePagination}>
              <span>{t.pageRange(matchingDuplicates.length ? duplicateOffset + 1 : 0, Math.min(duplicateOffset + 50, matchingDuplicates.length), matchingDuplicates.length)}</span>
              <div>
                <button type="button" className="button button-outline button-small" disabled={duplicateOffset === 0} onClick={() => setDuplicateOffset(Math.max(0, duplicateOffset - 50))}>{t.previousPage}</button>
                <button type="button" className="button button-outline button-small" disabled={duplicateOffset + 50 >= matchingDuplicates.length} onClick={() => setDuplicateOffset(duplicateOffset + 50)}>{t.nextPage}</button>
              </div>
            </nav>
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setDuplicateReview(null)}>{t.close}</button></div>
          </section>
        </div>
      )}
    </>
  );
}
