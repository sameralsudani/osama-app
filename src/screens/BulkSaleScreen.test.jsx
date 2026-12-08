import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import BulkSaleScreen from './BulkSaleScreen.jsx';
import { categories, chooseOption, dashboard, t } from './test-helpers.jsx';

const companies = [{ id: 1, name: 'Buyer A', saleCount: 0 }, { id: 2, name: 'Buyer B', saleCount: 0 }];
const form = { category: 'EV1', quantity: '2', companyId: '1', source: '', saleDate: '2025-01-01', exportFormat: 'txt' };

describe('BulkSaleScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('defaults to TXT but preserves a PDF choice when navigating between screens', async () => {
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      listCompanies: vi.fn().mockResolvedValue(companies),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
    });
    const ar = messages.ar;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navBulkSale }));
    const format = await screen.findByLabelText(ar.saleExportFormat);
    expect(format.value).toBe('TXT');
    expect(screen.getByRole('button', { name: ar.confirmSaleAndExport('TXT') })).toBeTruthy();
    chooseOption(format, 'PDF');
    fireEvent.click(screen.getByRole('button', { name: ar.navHome }));
    fireEvent.click(screen.getByRole('button', { name: ar.navBulkSale }));
    expect(screen.getByLabelText(ar.saleExportFormat).value).toBe('PDF');
    expect(screen.getByRole('button', { name: ar.confirmSaleAndExport('PDF') })).toBeTruthy();
  });

  it('updates form values and submits a valid sale', () => {
    const setForm = vi.fn();
    const onSubmit = vi.fn((event) => event.preventDefault());
    const { rerender } = render(<BulkSaleScreen t={t} dashboard={dashboard} companies={companies} form={form} setForm={setForm} onSubmit={onSubmit} />);
    chooseOption(screen.getByLabelText(t.recipientCompany), 'Buyer B');
    expect(setForm).toHaveBeenCalledWith({ ...form, companyId: '2' });
    rerender(<BulkSaleScreen t={t} dashboard={dashboard} companies={companies} form={{ ...form, companyId: '2' }} setForm={setForm} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: t.confirmSaleAndExport('TXT') }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it.each([
    ['zero quantity', { quantity: '0' }, false, false],
    ['fractional quantity', { quantity: '1.5' }, false, false],
    ['quantity over stock', { quantity: '3' }, false, false],
    ['blank company', { companyId: '' }, false, false],
    ['unknown company', { companyId: '3' }, false, false],
    ['missing category', { category: '' }, false, false],
    ['loading', {}, true, false],
    ['saving', {}, false, true],
  ])('disables submission for %s', (_name, changes, loading, saving) => {
    render(<BulkSaleScreen t={t} dashboard={dashboard} companies={companies} form={{ ...form, ...changes }} loading={loading} saving={saving} />);
    expect(screen.getByRole('button', { name: saving ? t.savingSale : t.confirmSaleAndExport('TXT') }).disabled).toBe(true);
  });
});
