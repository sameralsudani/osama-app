import { FiFileText, FiTrash2, FiUploadCloud } from 'react-icons/fi';
import { getCategoryCodes, getCategoryLabel } from '../utils.js';
import SearchableSelect from './SearchableSelect.jsx';

export default function ImportFiles({ queue, t, dashboard, suppliers, loadingSuppliers, importMetadata, setImportMetadata, onManageSuppliers }) {
  const { importRows, loadingImportFiles, uploadingImports, addImportFiles, removeImportRow,
    addPastedContent, pasteCategory, setPasteCategory, pastedText, setPastedText } = queue;
  return (
    <section className="panel import-panel">
      <div className="import-file-groups">
        {[
          { kind: 'excel', title: t.excelFiles, formats: '.xls, .xlsx, .csv', accept: '.xls,.xlsx,.csv,text/csv' },
          { kind: 'text', title: t.textFiles, formats: '.txt', accept: '.txt,text/plain' },
        ].map(({ kind, title, formats, accept }) => {
          const files = importRows.filter((row) => row.kind === kind);
          return (
            <div className="import-file-group" key={kind}>
              <h3>{title}</h3>
              <label className="drop-zone">
                <span className="drop-icon"><FiUploadCloud /></span>
                <strong>{title}</strong>
                <small>{formats}</small>
                <span className="button button-outline">
                  {loadingImportFiles ? t.readingFiles : files.length ? t.selectedFiles(files.length) : t.browseFiles}
                </span>
                <input type="file" aria-label={title} accept={accept} multiple
                  disabled={loadingImportFiles || uploadingImports} onChange={(event) => addImportFiles(event, kind)} />
              </label>
              {files.length > 0 && (
                <div className="import-file-list" aria-label={`${t.selectedFilesTitle}: ${title}`}>
                  {files.map((row) => (
                    <div className="import-file-item" key={row.id}>
                      <FiFileText />
                      <span>{row.file.name}{row.errorMessage && <small className="import-row-error">{row.errorMessage}</small>}</span>
                      <button type="button" className="icon-button import-file-remove" aria-label={t.removeFile(row.file.name)}
                        disabled={loadingImportFiles || uploadingImports} onClick={() => removeImportRow(row.id)}>
                        <FiTrash2 />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div className="import-file-group">
          <h3>{t.pastedContent}</h3>
          <form onSubmit={addPastedContent}>
            <p className="paste-hint">{t.pasteInstructions}</p>
            <div className="form-grid paste-fields">
              <label>{t.category}
                <SearchableSelect
                  t={t}
                  required
                  disabled={loadingImportFiles || uploadingImports}
                  value={pasteCategory}
                  onChange={(event) => setPasteCategory(event.target.value)}
                >
                  <option value="">{t.chooseCategory}</option>
                  {[...new Set([...getCategoryCodes(), ...dashboard.categories.map((item) => item.category)])].map((category) => <option key={category} value={category}>{getCategoryLabel(category)}</option>)}
                </SearchableSelect>
              </label>
            </div>
            <label className="paste-input">{t.pasteTextLabel}
              <textarea required dir="ltr" value={pastedText} disabled={loadingImportFiles || uploadingImports} onChange={(event) => setPastedText(event.target.value)} placeholder={t.pastePlaceholder} />
            </label>
            <button type="submit" className="button button-outline" disabled={loadingImportFiles || uploadingImports}>{t.addPastedContent}</button>
          </form>
          {importRows.filter((row) => row.kind === 'paste').map((row) => (
            <div className="import-file-item paste-queued" key={row.id}>
              <FiFileText />
              <span>{row.file.name}: {row.cards.length} — {getCategoryLabel(row.cards[0].category)}</span>
              <button type="button" className="icon-button import-file-remove" aria-label={t.removeFile(row.file.name)}
                disabled={loadingImportFiles || uploadingImports} onClick={() => removeImportRow(row.id)}><FiTrash2 /></button>
            </div>
          ))}
        </div>
      </div>
      <div className="form-grid">
        <label>{t.supplierCompany}<SearchableSelect
          t={t}
          disabled={loadingSuppliers || uploadingImports}
          value={importMetadata.supplierId}
          onChange={(event) => setImportMetadata({ supplierId: event.target.value })}
        >
          <option value="">{t.supplierSelectPlaceholder}</option>
          {suppliers.filter((supplier) => supplier.active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </SearchableSelect></label>
      </div>
      <button className="text-button" onClick={onManageSuppliers}>{t.manageSuppliers}</button>
      <div className="import-footer"><p>{t.importNote}</p></div>
    </section>
  );
}
