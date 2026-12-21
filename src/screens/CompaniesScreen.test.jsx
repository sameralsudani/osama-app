import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CompaniesScreen from './CompaniesScreen.jsx';
import { t } from './test-helpers.jsx';

it('searches and adds or edits buyer companies', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const companies = [{ id: 1, name: 'First buyer', saleCount: 2 }, { id: 2, name: 'Second buyer', saleCount: 0 }];
  render(<CompaniesScreen
    t={t}
    language="en"
    companies={companies}
    onSave={onSave}
  />);
  fireEvent.change(screen.getByLabelText(t.companySearch), { target: { value: 'second' } });
  expect(screen.queryByText('First buyer')).toBeNull();
  expect(within(screen.getByText('Second buyer').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: t.editCompany }));
  fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'Renamed' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  expect(onSave).toHaveBeenCalledWith({ id: 2, name: 'Renamed', pin: '' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: t.addCompany }));
  fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'New buyer' } });
  fireEvent.change(screen.getByLabelText(t.bulkZipPassword), { target: { value: '001234' } });
  fireEvent.change(screen.getByLabelText(t.bulkZipConfirmPassword), { target: { value: '001235' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  expect(screen.getByRole('alert').textContent).toBe(t.bulkZipPasswordMismatch);
  fireEvent.change(screen.getByLabelText(t.bulkZipConfirmPassword), { target: { value: '001234' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  expect(onSave).toHaveBeenLastCalledWith({ name: 'New buyer', pin: '001234' });
});

it('keeps the form open on errors and offers retry when loading fails', async () => {
  const onRetry = vi.fn();
  const onSave = vi.fn().mockRejectedValue(new Error('A company with this name already exists.'));
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { rerender } = render(<CompaniesScreen
      t={t}
      language="en"
      companies={null}
      onRetry={onRetry}
    />);
    expect(screen.getByRole('button', { name: t.addCompany }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: t.retry }));
    expect(onRetry).toHaveBeenCalledOnce();
    rerender(<CompaniesScreen
      t={t}
      language="en"
      companies={[]}
      onSave={onSave}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.addCompany }));
    fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'Buyer' } });
    fireEvent.change(screen.getByLabelText(t.bulkZipPassword), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText(t.bulkZipConfirmPassword), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
    expect((await screen.findByRole('alert')).textContent).toContain('already exists');
    expect(screen.getByRole('dialog')).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});

it('reveals only the requested PIN and hides it on demand or when editing', async () => {
  const onRevealPin = vi.fn().mockResolvedValue('001234');
  const companies = [
    { id: 1, name: 'First buyer', saleCount: 2, hasZipPin: true },
    { id: 2, name: 'No PIN', saleCount: 0, hasZipPin: false },
  ];
  render(<CompaniesScreen
    t={t}
    language="en"
    companies={companies}
    onRevealPin={onRevealPin}
  />);
  const first = within(screen.getByText('First buyer').closest('tr'));
  const second = within(screen.getByText('No PIN').closest('tr'));
  expect(first.getByText('••••••')).toBeTruthy();
  expect(second.queryByRole('button', { name: t.showCompanyPin('No PIN') })).toBeNull();
  fireEvent.click(first.getByRole('button', { name: t.showCompanyPin('First buyer') }));
  expect(await first.findByText('001234')).toBeTruthy();
  expect(onRevealPin).toHaveBeenCalledWith(1);
  fireEvent.click(first.getByRole('button', { name: t.hideCompanyPin('First buyer') }));
  expect(first.queryByText('001234')).toBeNull();
  fireEvent.click(first.getByRole('button', { name: t.showCompanyPin('First buyer') }));
  await first.findByText('001234');
  fireEvent.click(first.getByRole('button', { name: t.editCompany }));
  expect(first.queryByText('001234')).toBeNull();
});

it('shows a PIN reveal error without exposing a value', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<CompaniesScreen
      t={t}
      language="en"
      companies={[{ id: 1, name: 'Buyer', saleCount: 0, hasZipPin: true }]}
      onRevealPin={vi.fn().mockRejectedValue(new Error('Cannot unlock this company ZIP PIN. Edit the company and set it again.'))}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.showCompanyPin('Buyer') }));
    expect((await screen.findByRole('alert')).textContent).toContain('Cannot unlock');
    expect(screen.getByText('••••••')).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});
