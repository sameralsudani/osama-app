import { FiRotateCcw, FiUploadCloud } from 'react-icons/fi';
import { localizeError } from '../i18n.js';
import { getCategoryLabel } from '../utils.js';
import { SectionHeading } from './PageHeadings.jsx';

export default function ImportQueue({ queue, t, language, renderIdentifier }) {
  const { importOrders, loadingImportFiles, uploadingImports, uploadImportRows, importRows, completedImports,
    setResetQueueConfirmation, importExpirationDates, setImportExpirationDates, importStatuses,
    setDuplicateSearch, setDuplicateOffset, setDuplicateReview, retryImportBatch } = queue;
  const showFallbackExpiration = importOrders.some((row) =>
    !completedImports.has(row.category) && row.cards.some((card) => !card.expiresOn));
  return (
    <section className="panel import-queue-panel">
      <SectionHeading
        title={t.uploadQueueTitle}
        subtitle={t.uploadQueueDescription}
      />
      <div className="import-queue-actions">
        <button type="button" className="button button-primary"
          disabled={!importOrders.length || loadingImportFiles || uploadingImports}
          onClick={() => uploadImportRows(importOrders)}><FiUploadCloud />{uploadingImports ? t.importing : t.uploadAll}</button>
        <button type="button" className="button button-outline"
          disabled={(!importRows.length && !completedImports.size) || loadingImportFiles || uploadingImports}
          onClick={() => setResetQueueConfirmation(true)}><FiRotateCcw />{t.resetUploadQueue}</button>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.rowNumber}</th><th>{t.fileNames}</th><th>{t.category}</th><th>{t.batchNumber}</th>
              <th>{t.quantity}</th><th>{t.detectedExpirationDates}</th>{showFallbackExpiration && <th>{t.fallbackExpirationDate}</th>}<th>{t.status}</th><th>{t.upload}</th>
            </tr>
          </thead>
          <tbody>
            {[...completedImports.values(), ...importOrders].map((row, index) => (
              <tr key={row.category}>
                <td className="import-row-number">{index + 1}</td>
                <td><span className="strong">{row.files.join(', ')}</span></td>
                <td>{getCategoryLabel(row.category)}</td>
                <td>
                  <span className="code-cell">{renderIdentifier(row.batchNumber, t.batchNumber)}</span>
                  {row.errorMessage && <small className="import-row-error">{row.errorMessage}</small>}
                </td>
                <td>{row.cards.length}</td>
                <td>
                  {row.expirationDates.length
                    ? row.expirationDates.map((date) => <div key={date} dir="ltr">{date}</div>)
                    : '—'}
                </td>
                {showFallbackExpiration && <td>
                  {!completedImports.has(row.category) && row.cards.some((card) => !card.expiresOn) ? (
                    <label className="import-expiration">
                      <span>{t.missingExpirationCount(row.cards.filter((card) => !card.expiresOn).length)}</span>
                      <input type="date" aria-label={`${t.fallbackExpirationDate}: ${getCategoryLabel(row.category)}`} value={importExpirationDates.get(row.category) || ''}
                        disabled={loadingImportFiles || uploadingImports}
                        onChange={(event) => {
                          const value = event.target.value;
                          setImportExpirationDates((current) => new Map(current).set(row.category, value));
                        }} />
                    </label>
                  ) : '—'}
                </td>}
                <td>
                  <div className={`import-progress ${importStatuses.get(row.category)?.state || ''}`} role="status">
                    {importStatuses.get(row.category)?.state === 'uploading' && <span className="import-spinner" aria-hidden="true" />}
                    {importStatuses.get(row.category)?.state === 'completed'
                      ? <span>
                        {t.uploadCompleted} {t.importAdded(importStatuses.get(row.category).result.inserted)}{' '}
                        <span className={importStatuses.get(row.category).result.duplicates ? 'import-skipped' : undefined}>{t.importDuplicates(importStatuses.get(row.category).result.duplicates)}</span>{' '}
                        <span className={importStatuses.get(row.category).result.invalid ? 'import-skipped' : undefined}>{t.importInvalid(importStatuses.get(row.category).result.invalid)}</span>
                      </span>
                      : importStatuses.get(row.category)?.state === 'failed'
                        ? t.importFailed(localizeError(importStatuses.get(row.category).error, language))
                        : importStatuses.get(row.category)?.state === 'uploading'
                          ? t.importing
                          : row.errorMessage ? t.uploadNeedsAttention : t.uploadPending}
                  </div>
                  {importStatuses.get(row.category)?.state === 'completed' && importStatuses.get(row.category).result.duplicates > 0 && (
                    Array.isArray(importStatuses.get(row.category).result.duplicateCards)
                      && importStatuses.get(row.category).result.duplicateCards.length === importStatuses.get(row.category).result.duplicates
                      ? <button type="button" className="button button-outline button-small"
                        onClick={() => {
                          setDuplicateSearch('');
                          setDuplicateOffset(0);
                          setDuplicateReview({ category: row.category, cards: importStatuses.get(row.category).result.duplicateCards });
                        }}>{t.reviewDuplicates}</button>
                      : <div className="import-row-error">{t.duplicateReviewUnavailable}</div>
                  )}
                  {row.errorMessage && (
                    <button type="button" className="button button-outline button-small"
                      disabled={loadingImportFiles || uploadingImports}
                      onClick={() => retryImportBatch(row.category)}>{t.retry}</button>
                  )}
                </td>
                <td>
                  {completedImports.has(row.category)
                    ? '—'
                    : <button type="button" className="button button-outline button-small"
                      disabled={loadingImportFiles || uploadingImports || Boolean(row.errorMessage) || !row.batchNumber}
                      onClick={() => uploadImportRows([row])}>
                      <FiUploadCloud />{importStatuses.get(row.category)?.state === 'uploading' ? t.importing : t.upload}
                    </button>}
                </td>
              </tr>
            ))}
            {!importOrders.length && !completedImports.size && (
              <tr><td colSpan={8 + Number(showFallbackExpiration)} className="empty-cell">{t.noImportFiles}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
