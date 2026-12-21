import { Children, useLayoutEffect, useRef, useState } from 'react';
import Popper from '@mui/material/Popper';
import useAutocomplete, { createFilterOptions } from '@mui/material/useAutocomplete';
import { FiChevronDown } from 'react-icons/fi';

function optionText(children) {
  return Children.toArray(children).map((child) =>
    typeof child === 'string' || typeof child === 'number' ? String(child) : '').join('');
}

export default function SearchableSelect({ children, value, onChange, disabled, required, autoFocus, t, ...props }) {
  const options = Children.toArray(children).map((child) => ({
    value: String(child.props.value),
    label: optionText(child.props.children),
  }));
  const values = options.map((option) => option.value);
  const labels = new Map(options.map((option) => [option.value, option.label]));
  const selected = values.includes(String(value)) ? String(value) : null;
  const labelFor = (option) => labels.get(option) ?? '';
  const [inputValue, setInputValue] = useState(() => selected === null ? '' : labelFor(selected));
  const editing = useRef(null);
  const filterOptions = createFilterOptions({ stringify: (option) => `${labelFor(option)} ${option}` });
  const { getRootProps, getInputProps, getListboxProps, getOptionProps, groupedOptions,
    anchorEl, setAnchorEl, popupOpen } = useAutocomplete({
    options: values, value: selected, inputValue, getOptionLabel: labelFor, filterOptions,
    disabled, disableClearable: true, openOnFocus: true, selectOnFocus: true, clearOnBlur: false,
    onChange: (_event, option) => onChange({ target: { value: option } }),
    onInputChange: (_event, text, reason) => {
      if (reason === 'input') editing.current = { selected };
      else if (reason === 'reset' && editing.current?.selected === selected) return;
      else editing.current = null;
      setInputValue(text);
    },
    onClose: (_event, reason) => {
      if (reason === 'escape') {
        editing.current = null;
        setInputValue(selected === null ? '' : labelFor(selected));
      }
    },
  });
  const inputProps = getInputProps();
  const unselectedSearch = inputValue !== (selected === null ? '' : labelFor(selected));

  useLayoutEffect(() => {
    const invalid = (required && !selected) || unselectedSearch;
    inputProps.ref.current?.setCustomValidity(invalid ? t.autocompleteChoose : '');
  });

  return (
    <span {...getRootProps({ className: 'searchable-select' })} ref={setAnchorEl}>
      <input {...inputProps} {...props} required={required} autoFocus={autoFocus}
        aria-invalid={unselectedSearch || undefined} title={unselectedSearch ? t.autocompleteChoose : undefined} />
      <FiChevronDown
        className="searchable-select-arrow"
        aria-hidden="true"
      />
      <Popper
        open={popupOpen && Boolean(anchorEl)}
        anchorEl={anchorEl}
        placement="bottom-start"
        className="searchable-select-popper"
        style={{ width: anchorEl?.clientWidth }}
        dir={anchorEl?.closest('[dir]')?.getAttribute('dir') || 'ltr'}
      >
        {groupedOptions.length ? (
          <ul {...getListboxProps()} className="searchable-select-options">
            {groupedOptions.map((option, index) => (
              <li {...getOptionProps({ option, index })} key={option}>{labelFor(option)}</li>
            ))}
          </ul>
        ) : <div className="searchable-select-empty" role="status">{t.autocompleteNoResults}</div>}
      </Popper>
    </span>
  );
}
