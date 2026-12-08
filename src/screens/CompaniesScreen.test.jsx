import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CompaniesScreen from './CompaniesScreen.jsx';
import { t } from './test-helpers.jsx';

it('searches and adds or edits buyer companies', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const companies = [{ id: 1, name: 'First buyer', saleCount: 2 }, { id: 2, name: 'Second buyer', saleCount: 0 }];
  render(<CompaniesScreen t={t} language="en" companies={companies} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText(t.companySearch), { target: { value: 'second' } });
  expect(screen.queryByText('First buyer')).toBeNull();
  expect(within(screen.getByText('Second buyer').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: t.editCompany }));
  fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'Renamed' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  expect(onSave).toHaveBeenCalledWith({ id: 2, name: 'Renamed' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: t.addCompany }));
  fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'New buyer' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  expect(onSave).toHaveBeenLastCalledWith({ name: 'New buyer' });
});

it('keeps the form open on errors and offers retry when loading fails', async () => {
  const onRetry = vi.fn();
  const onSave = vi.fn().mockRejectedValue(new Error('A company with this name already exists.'));
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { rerender } = render(<CompaniesScreen t={t} language="en" companies={null} onRetry={onRetry} />);
    expect(screen.getByRole('button', { name: t.addCompany }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: t.retry }));
    expect(onRetry).toHaveBeenCalledOnce();
    rerender(<CompaniesScreen t={t} language="en" companies={[]} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: t.addCompany }));
    fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'Buyer' } });
    fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
    expect((await screen.findByRole('alert')).textContent).toContain('already exists');
    expect(screen.getByRole('dialog')).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});
