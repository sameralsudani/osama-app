import { FiShoppingBag, FiX } from 'react-icons/fi';
import CompanySelect from './CompanySelect.jsx';

export default function SaleDialog({
  t, direction, pendingSaleExport, selectedCount, companies, saleForm, setSaleForm,
  savingSale, loadingCompanies, onClose, onSubmit, onManageCompanies,
}) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="sale-modal" onSubmit={onSubmit} dir={direction}>
        <button type="button" className="modal-close icon-button" onClick={onClose} aria-label={t.closeSaleDialog}><FiX /></button>
        <span className="modal-icon"><FiShoppingBag /></span>
        <h2>{pendingSaleExport?.format === 'print' ? t.recordSaleAndPrint : pendingSaleExport ? t.recordSaleAndExport(pendingSaleExport.format.toUpperCase()) : t.recordCardSale}</h2>
        <p>{pendingSaleExport?.format === 'print' ? t.salePrintConfirmation(pendingSaleExport.cards.length) : pendingSaleExport ? t.saleExportConfirmation(pendingSaleExport.cards.length, pendingSaleExport.format.toUpperCase()) : t.saleConfirmation(selectedCount)}</p>
        <CompanySelect
          t={t}
          companies={companies}
          value={saleForm.companyId}
          disabled={savingSale || loadingCompanies}
          onChange={(companyId) => setSaleForm({ ...saleForm, companyId })}
          autoFocus
        />
        <button type="button" className="text-button" disabled={savingSale} onClick={onManageCompanies}>{t.manageCompanies}</button>
        <label>{t.saleSource}<input value={saleForm.source} onChange={(event) => setSaleForm({ ...saleForm, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
        <label>{t.saleDate}<input type="date" required value={saleForm.saleDate} onChange={(event) => setSaleForm({ ...saleForm, saleDate: event.target.value })} /></label>
        <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>{t.cancel}</button><button type="submit" className="button button-primary" disabled={savingSale || loadingCompanies || !companies?.some((company) => String(company.id) === saleForm.companyId)}>{savingSale ? t.savingSale : pendingSaleExport?.format === 'print' ? t.confirmSaleAndPrint : pendingSaleExport ? t.confirmSaleAndExport(pendingSaleExport.format.toUpperCase()) : t.confirmSale}</button></div>
      </form>
    </div>
  );
}
