import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import SearchableSelect from './SearchableSelect.jsx';

export default function InventoryPagination({ t, direction, total, offset, pageSize, disabled, onOffsetChange, onPageSizeChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className="pagination" aria-label={t.inventoryPagination}>
      <span>{t.pageRange(total ? offset + 1 : 0, Math.min(offset + pageSize, total), total)}</span>
      <div>
        <label>{t.rowsPerPage}
          <SearchableSelect
            t={t}
            aria-label={t.rowsPerPage}
            value={pageSize}
            disabled={disabled}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
          >
            {[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
          </SearchableSelect>
        </label>
        <button className="icon-button" disabled={disabled || offset === 0} onClick={() => onOffsetChange(Math.max(0, offset - pageSize))} aria-label={t.previousPage}>{direction === 'rtl' ? <FiChevronRight /> : <FiChevronLeft />}</button>
        <label>{t.page}
          <SearchableSelect
            t={t}
            aria-label={t.page}
            value={Math.floor(offset / pageSize)}
            disabled={disabled || !total}
            onChange={(event) => onOffsetChange(Number(event.target.value) * pageSize)}
          >
            {Array.from({ length: pages }, (_, index) => (
              <option key={index} value={index}>{t.pageNumber(index + 1, pages)}</option>
            ))}
          </SearchableSelect>
        </label>
        <button className="icon-button" disabled={disabled || offset + pageSize >= total} onClick={() => onOffsetChange(offset + pageSize)} aria-label={t.nextPage}>{direction === 'rtl' ? <FiChevronLeft /> : <FiChevronRight />}</button>
      </div>
    </nav>
  );
}
