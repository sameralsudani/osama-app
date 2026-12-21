import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { t } from './test-helpers.jsx';

function Example({ required = false, onSubmit = vi.fn((event) => event.preventDefault()) }) {
  const [value, setValue] = useState('');
  return (
    <form onSubmit={onSubmit}>
      <label>Category<SearchableSelect
        t={t}
        required={required}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      >
        <option value="">All categories</option>
        <option value="EV1">1000IQD</option>
        <option value="EV70">70000IQD</option>
      </SearchableSelect></label>
      <output>{value}</output>
      <button type="submit">Submit</button>
    </form>
  );
}

it('filters labels and codes, selects with the keyboard, and can reset the filter', () => {
  render(<Example />);
  const input = screen.getByRole('combobox', { name: 'Category' });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'ev70' } });
  expect(screen.getAllByRole('option')).toHaveLength(1);
  expect(screen.getByRole('option', { name: '70000IQD' })).toBeTruthy();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByRole('status').textContent).toBe('EV70');
  expect(input.value).toBe('70000IQD');
  fireEvent.mouseDown(input);
  fireEvent.click(screen.getByRole('option', { name: 'All categories' }));
  expect(screen.getByRole('status').textContent).toBe('');
});

it('rejects unselected searches even after blur and cancels them with Escape', () => {
  const submit = vi.fn((event) => event.preventDefault());
  render(<Example
    required
    onSubmit={submit}
  />);
  const input = screen.getByRole('combobox', { name: 'Category' });
  expect(input.checkValidity()).toBe(false);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'no match' } });
  expect(screen.getByText(t.autocompleteNoResults)).toBeTruthy();
  expect(input.checkValidity()).toBe(false);
  fireEvent.blur(input);
  expect(input.value).toBe('no match');
  expect(input.checkValidity()).toBe(false);
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input.value).toBe('All categories');
  fireEvent.mouseDown(input);
  fireEvent.click(screen.getByRole('option', { name: '1000IQD' }));
  expect(input.checkValidity()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(submit).toHaveBeenCalledOnce();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'unmatched' } });
  expect(input.checkValidity()).toBe(false);
  fireEvent.blur(input);
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(submit).toHaveBeenCalledOnce();
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input.value).toBe('1000IQD');
  expect(input.checkValidity()).toBe(true);
});
