import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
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

  it('validates combined stock while allowing an individual sale despite an invalid other row', () => {
    const exportRow = vi.fn();
    const exportAll = vi.fn((event) => event.preventDefault());
    function Screen() {
      const [rows, setRows] = useState([{ id: 1, category: 'EV1', quantity: '2' }]);
      return <BulkSaleScreen t={t} dashboard={dashboard} companies={companies} form={form} setForm={() => {}}
        rows={rows} setRows={setRows} addRow={() => setRows((current) => [...current, { id: 2, category: 'EV1', quantity: '1' }])}
        onExportRow={exportRow} onExportAll={exportAll} />;
    }
    render(<Screen />);
    fireEvent.click(screen.getByRole('button', { name: t.bulkMultiMode }));
    fireEvent.click(screen.getByRole('button', { name: t.bulkAddRow }));
    expect(screen.getByText(t.bulkTotalExceedsStock)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t.bulkRowQuantity(2)), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: t.bulkExportRow(1) }));
    expect(exportRow).toHaveBeenCalledWith({ id: 1, category: 'EV1', quantity: '2' });
    fireEvent.change(screen.getByLabelText(t.bulkRowCategory(1)), { target: { value: 'unselected text' } });
    fireEvent.click(screen.getByRole('button', { name: t.bulkExportRow(1) }));
    expect(exportRow).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: t.bulkRemoveRow(2) }));
    expect(screen.queryByLabelText(t.bulkRowQuantity(2))).toBeNull();
  });

  it('keeps rows on folder cancellation and removes recorded rows after a partial failure', async () => {
    const ar = messages.ar;
    const exportBulkSalesTxt = vi.fn()
      .mockResolvedValueOnce({ canceled: true })
      .mockResolvedValueOnce({ canceled: false, directory: '/exports', results: [
        { sale: { fileNumber: 'P-1' }, filePath: '/exports/P-1.txt', cardIds: [1], error: 'disk error' },
        { sale: { fileNumber: 'P-2' }, filePath: '/exports/P-2.txt', cardIds: [2] },
      ] });
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      listCompanies: vi.fn().mockResolvedValue(companies),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      exportBulkSalesTxt,
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navBulkSale }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkMultiMode }));
    await waitFor(() => expect(screen.getByLabelText(ar.recipientCompany).disabled).toBe(false));
    chooseOption(screen.getByLabelText(ar.recipientCompany), 'Buyer A');
    chooseOption(screen.getByLabelText(ar.bulkRowCategory(1)), '1000IQD');
    fireEvent.change(screen.getByLabelText(ar.bulkRowQuantity(1)), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkAddRow }));
    chooseOption(screen.getByLabelText(ar.bulkRowCategory(2)), '1000IQD');
    fireEvent.change(screen.getByLabelText(ar.bulkRowQuantity(2)), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportAll }));
    await waitFor(() => expect(exportBulkSalesTxt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: ar.bulkExportAll }).disabled).toBe(false));
    expect(screen.getByLabelText(ar.bulkRowQuantity(1)).value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportAll }));
    await screen.findByText(/P-1.*disk error/);
    expect(exportBulkSalesTxt).toHaveBeenLastCalledWith(expect.objectContaining({
      companyId: 1, rows: [{ category: 'EV1', quantity: 1 }, { category: 'EV1', quantity: 1 }],
    }));
    expect(screen.queryByLabelText(ar.bulkRowQuantity(1))).toBeNull();
  });

  it('records an individual row as TXT and removes it even when saving is canceled', async () => {
    const ar = messages.ar;
    vi.stubGlobal('btoa', (value) => Buffer.from(value, 'binary').toString('base64'));
    const sale = { id: 1, fileNumber: 'P-1', company: 'Buyer A', count: 1 };
    const recordBulkSale = vi.fn().mockResolvedValue({
      sale, cards: [{ id: 1, serial: '12345678901', pin: '01234567890123', category: 'EV1' }],
    });
    const saveFile = vi.fn().mockResolvedValue({ canceled: true });
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      listCompanies: vi.fn().mockResolvedValue(companies),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      recordBulkSale, saveFile,
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navBulkSale }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkMultiMode }));
    await waitFor(() => expect(screen.getByLabelText(ar.recipientCompany).disabled).toBe(false));
    chooseOption(screen.getByLabelText(ar.recipientCompany), 'Buyer A');
    chooseOption(screen.getByLabelText(ar.bulkRowCategory(1)), '1000IQD');
    fireEvent.change(screen.getByLabelText(ar.bulkRowQuantity(1)), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkAddRow }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportRow(1) }));
    await screen.findByText(ar.saleExportCanceled('P-1', 'TXT'));
    expect(recordBulkSale).toHaveBeenCalledWith(expect.objectContaining({
      category: 'EV1', quantity: 1, companyId: 1, exportFormat: 'txt',
    }));
    expect(saveFile).toHaveBeenCalledOnce();
    expect(screen.getByLabelText(ar.bulkRowQuantity(1)).value).toBe('');
    expect(screen.queryByLabelText(ar.bulkRowQuantity(2))).toBeNull();
  });
});
