import { FiSearch } from 'react-icons/fi';
import ListPagination from '../components/ListPagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';

export default function SuppliersScreen({ t, direction, matchingSuppliers, filters, pagination, loadingSuppliers, savingSupplier, preparingPrint, openSupplierForm, onViewOrders, onToggleSupplier }) {
  const { supplierSearch, setSupplierSearch, supplierStatus, setSupplierStatus } = filters;
  const { supplierPageOffset, supplierPageSize, setSupplierOffset, setSupplierPageSize } = pagination;
  const displayedSuppliers = preparingPrint
    ? matchingSuppliers
    : matchingSuppliers.slice(supplierPageOffset, supplierPageOffset + supplierPageSize);
  return (
    <>
      <PageIntro
        title={t.suppliersTitle}
        description={t.suppliersDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className="panel">
        <div className="filter-row">
          <label className="search-field inventory-search"><FiSearch /><input placeholder={t.supplierSearch} value={supplierSearch} onChange={(event) => { setSupplierSearch(event.target.value); setSupplierOffset(0); }} /></label>
          <SearchableSelect
            t={t}
            aria-label={t.status}
            value={supplierStatus}
            onChange={(event) => { setSupplierStatus(event.target.value); setSupplierOffset(0); }}
          >
            <option value="">{t.allStatuses}</option><option value="active">{t.supplierActive}</option><option value="inactive">{t.supplierInactive}</option>
          </SearchableSelect>
          <button className="button button-primary" disabled={savingSupplier} onClick={() => openSupplierForm()}>{t.addSupplier}</button>
        </div>
        {loadingSuppliers && <div className="loading-bar" aria-label={t.loading} />}
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.supplierName}</th><th>{t.supplierContact}</th><th>{t.supplierNotes}</th><th>{t.status}</th><th>{t.navOrders}</th><th>{t.totalCards}</th><th>{t.availableCards}</th><th>{t.soldCards}</th><th>{t.action}</th></tr></thead>
            <tbody>
              {displayedSuppliers.map((supplier, index) => (
                <tr key={supplier.id}>
                  <td>{(preparingPrint ? 0 : supplierPageOffset) + index + 1}</td>
                  <td className="strong">{supplier.name}</td>
                  <td><span className="supplier-detail-text">{supplier.contact || '—'}</span></td>
                  <td><span className="supplier-detail-text">{supplier.notes || '—'}</span></td>
                  <td><span className={`status-pill ${supplier.active ? 'available' : 'cancelled'}`}>{supplier.active ? t.supplierActive : t.supplierInactive}</span></td>
                  <td>{supplier.orderCount}</td><td>{supplier.totalCards}</td><td>{supplier.availableCards}</td><td>{supplier.soldCards}</td>
                  <td><div className="order-actions">
                    <button className="button button-small button-outline" disabled={savingSupplier} onClick={() => openSupplierForm(supplier)}>{t.editSupplier}</button>
                    <button className="button button-small button-outline" onClick={() => onViewOrders(supplier)}>{t.viewSupplierOrders}</button>
                    <button className="button button-small button-outline" disabled={savingSupplier} onClick={() => onToggleSupplier(supplier)}>{supplier.active ? t.deactivateSupplier : t.reactivateSupplier}</button>
                  </div></td>
                </tr>
              ))}
              {!matchingSuppliers.length && <tr><td colSpan="10" className="empty-cell">{loadingSuppliers ? t.loading : t.noSuppliers}</td></tr>}
            </tbody>
          </table>
        </div>
        <ListPagination
          total={matchingSuppliers.length}
          offset={supplierPageOffset}
          size={supplierPageSize}
          setPageOffset={setSupplierOffset}
          setSize={setSupplierPageSize}
          label={t.suppliersPagination}
          sizeLabel={t.suppliersPerPage}
          t={t}
          direction={direction}
        />
      </section>
    </>
  );
}
