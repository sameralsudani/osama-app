import SearchableSelect from './SearchableSelect.jsx';

export default function CompanySelect({ t, companies, value, onChange, disabled, autoFocus = false }) {
  return (
    <label>{t.recipientCompany}
      <SearchableSelect
        t={t}
        required
        autoFocus={autoFocus}
        disabled={disabled || !companies}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t.chooseCompany}</option>
        {(companies || []).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
      </SearchableSelect>
      {companies?.length === 0 && <small>{t.noCompaniesForSale}</small>}
    </label>
  );
}
