import { useState } from 'react';
import { FiDownload, FiX } from 'react-icons/fi';
import { SALES_HISTORY_COLUMNS } from '../utils.js';

const allKeys = SALES_HISTORY_COLUMNS.map(({ key }) => key);

export default function ExportColumnsDialog({ t, direction, onCancel, onConfirm }) {
  const [selected, setSelected] = useState(allKeys);
  const allSelected = selected.length === allKeys.length;
  const toggle = (key) => setSelected((current) => (
    current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
  ));

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <form className="sale-modal export-columns-modal" role="dialog" aria-modal="true" aria-labelledby="export-columns-title" dir={direction}
        onKeyDown={(event) => { if (event.key === 'Escape') onCancel(); }}
        onSubmit={(event) => { event.preventDefault(); onConfirm(selected); }}>
        <button type="button" className="modal-close icon-button" onClick={onCancel} aria-label={t.close}><FiX /></button>
        <span className="modal-icon"><FiDownload /></span>
        <h2 id="export-columns-title">{t.exportColumnsTitle}</h2>
        <label className="export-column export-column-all">
          <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : allKeys)} />
          {t.selectAllColumns}
        </label>
        <div className="export-columns">
          {allKeys.map((key) => (
            <label key={key} className="export-column">
              <input type="checkbox" checked={selected.includes(key)} onChange={() => toggle(key)} />
              {t.exportColumnLabels[key]}
            </label>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-outline" onClick={onCancel}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={!selected.length} autoFocus>{t.confirmExport}</button>
        </div>
      </form>
    </div>
  );
}
