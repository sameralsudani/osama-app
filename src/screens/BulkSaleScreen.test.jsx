import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import BulkSaleScreen from './BulkSaleScreen.jsx';
import { dashboard, t } from './test-helpers.jsx';

const form = { category: 'EV1', quantity: '2', company: 'Buyer A', source: '', saleDate: '2025-01-01', exportFormat: 'txt' };

describe('BulkSaleScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('defaults to TXT but preserves a PDF choice when navigating between screens', async () => {
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
    });
    const ar = messages.ar;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: ar.navBulkSale }));
    const format = await screen.findByLabelText(ar.saleExportFormat);
    expect(format.value).toBe('txt');
    expect(screen.getByRole('button', { name: ar.confirmSaleAndExport('TXT') })).toBeTruthy();
    fireEvent.change(format, { target: { value: 'pdf' } });
    fireEvent.click(screen.getByRole('button', { name: ar.navHome }));
    fireEvent.click(screen.getByRole('button', { name: ar.navBulkSale }));
    expect(screen.getByLabelText(ar.saleExportFormat).value).toBe('pdf');
    expect(screen.getByRole('button', { name: ar.confirmSaleAndExport('PDF') })).toBeTruthy();
  });

  it('updates form values and submits a valid sale', () => {
    const setForm = vi.fn();
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(<BulkSaleScreen t={t} dashboard={dashboard} form={form} setForm={setForm} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(t.recipientCompany), { target: { value: 'Buyer B' } });
    expect(setForm).toHaveBeenCalledWith({ ...form, company: 'Buyer B' });
    fireEvent.click(screen.getByRole('button', { name: t.confirmSaleAndExport('TXT') }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it.each([
    ['zero quantity', { quantity: '0' }, false, false],
    ['fractional quantity', { quantity: '1.5' }, false, false],
    ['quantity over stock', { quantity: '3' }, false, false],
    ['blank company', { company: '  ' }, false, false],
    ['missing category', { category: '' }, false, false],
    ['loading', {}, true, false],
    ['saving', {}, false, true],
  ])('disables submission for %s', (_name, changes, loading, saving) => {
    render(<BulkSaleScreen t={t} dashboard={dashboard} form={{ ...form, ...changes }} loading={loading} saving={saving} />);
    expect(screen.getByRole('button', { name: saving ? t.savingSale : t.confirmSaleAndExport('TXT') }).disabled).toBe(true);
  });
});
