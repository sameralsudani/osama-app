import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import SearchableSelect from './SearchableSelect.jsx';

export default function ListPagination({ total, offset, size, setPageOffset, setSize, label, sizeLabel, t, direction }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <nav className="pagination" aria-label={label}>
      <span>{t.pageRange(total ? offset + 1 : 0, Math.min(offset + size, total), total)}</span>
      <div>
        <label>{sizeLabel}
          <SearchableSelect
            t={t}
            value={size}
            onChange={(event) => { setSize(Number(event.target.value)); setPageOffset(0); }}
          >
            {[25, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}
          </SearchableSelect>
        </label>
        <button type="button" className="icon-button" disabled={offset === 0} onClick={() => setPageOffset(Math.max(0, offset - size))} aria-label={t.previousPage}>{direction === 'rtl' ? <FiChevronRight /> : <FiChevronLeft />}</button>
        <label>{t.page}
          <SearchableSelect
            t={t}
            value={Math.floor(offset / size)}
            disabled={!total}
            onChange={(event) => setPageOffset(Number(event.target.value) * size)}
          >
            {Array.from({ length: pages }, (_, index) => <option key={index} value={index}>{t.pageNumber(index + 1, pages)}</option>)}
          </SearchableSelect>
        </label>
        <button type="button" className="icon-button" disabled={offset + size >= total} onClick={() => setPageOffset(offset + size)} aria-label={t.nextPage}>{direction === 'rtl' ? <FiChevronLeft /> : <FiChevronRight />}</button>
      </div>
    </nav>
  );
}
