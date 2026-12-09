import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import BulkSaleScreen from './BulkSaleScreen.jsx';
import { categories, chooseOption, dashboard, t } from './test-helpers.jsx';

const companies = [{ id: 1, name: 'Buyer A', saleCount: 0 }, { id: 2, name: 'Buyer B', saleCount: 0 }];
const form = { category: 'EV1', quantity: '2', companyId: '1', source: '', saleDate: '2025-01-01', exportFormat: 'txt' };
const multiDashboard = { ...dashboard, categories: [...dashboard.categories, { category: 'EV2', available: 3, sold: 0 }] };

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

  it('shows all categories and validates selections independently', () => {
    const exportRow = vi.fn();
    function Screen({ currentDashboard }) {
      const [rows, setRows] = useState([]);
      return <BulkSaleScreen t={t} dashboard={currentDashboard} categories={categories} companies={companies} form={form} setForm={() => {}}
        rows={rows} setRows={setRows} onExportRow={exportRow} onExportAll={() => {}} />;
    }
    const withLegacy = { ...multiDashboard, categories: [...multiDashboard.categories, { category: 'LEGACY', available: 1, sold: 0 }] };
    const { rerender } = render(<Screen currentDashboard={withLegacy} />);
    fireEvent.click(screen.getByRole('button', { name: t.bulkMultiMode }));
    expect(screen.getByLabelText(t.bulkSelectCategory('500IQD')).disabled).toBe(true);
    expect(screen.getByLabelText(t.bulkSelectCategory('LEGACY')).disabled).toBe(false);
    expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(t.bulkSelectCategory('1000IQD')));
    fireEvent.change(screen.getByLabelText(t.bulkQuantityForCategory('1000IQD')), { target: { value: '2' } });
    fireEvent.click(screen.getByLabelText(t.bulkSelectCategory('2000IQD')));
    for (const value of ['0', '1.5', '']) {
      fireEvent.change(screen.getByLabelText(t.bulkQuantityForCategory('2000IQD')), { target: { value } });
      expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(true);
    }
    fireEvent.change(screen.getByLabelText(t.bulkQuantityForCategory('2000IQD')), { target: { value: '4' } });
    expect(screen.getByText(t.bulkQuantityInvalid)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: t.bulkExportCategory('1000IQD') }));
    expect(exportRow).toHaveBeenCalledWith({ category: 'EV1', quantity: '2' });
    expect(exportRow).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByLabelText(t.bulkSelectCategory('2000IQD')));
    expect(screen.getByLabelText(t.bulkQuantityForCategory('2000IQD')).disabled).toBe(true);
    expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(false);
    rerender(<Screen currentDashboard={{ ...withLegacy, categories: withLegacy.categories.map((item) =>
      item.category === 'EV1' ? { ...item, available: 0 } : item) }} />);
    expect(screen.getByLabelText(t.bulkSelectCategory('1000IQD')).disabled).toBe(false);
    expect(screen.getByRole('button', { name: t.bulkExportAll }).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(t.bulkSelectCategory('1000IQD')));
    expect(screen.getByLabelText(t.bulkSelectCategory('1000IQD')).disabled).toBe(true);
  });

  it('protects Export All with a confirmed passphrase and keeps the existing cancellation behavior', async () => {
    const ar = messages.ar;
    const exportBulkSalesZip = vi.fn()
      .mockResolvedValueOnce({ canceled: true })
      .mockResolvedValueOnce({ canceled: false, archivePath: '/exports/sales.zip', results: [
        { sale: { fileNumber: 'P-1' }, fileName: 'P-1.txt', cardIds: [1], error: 'disk error' },
        { sale: { fileNumber: 'P-2' }, fileName: 'P-2.txt', cardIds: [2] },
      ] });
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(multiDashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      listCompanies: vi.fn().mockResolvedValue(companies),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      exportBulkSalesZip,
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navBulkSale }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkMultiMode }));
    await waitFor(() => expect(screen.getByLabelText(ar.recipientCompany).disabled).toBe(false));
    chooseOption(screen.getByLabelText(ar.recipientCompany), 'Buyer A');
    fireEvent.click(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')));
    fireEvent.change(screen.getByLabelText(ar.bulkQuantityForCategory('1000IQD')), { target: { value: '1' } });
    fireEvent.click(screen.getByLabelText(ar.bulkSelectCategory('2000IQD')));
    fireEvent.change(screen.getByLabelText(ar.bulkQuantityForCategory('2000IQD')), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportAll }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportProtected }));
    const enterPassphrase = () => {
      fireEvent.change(screen.getByLabelText(ar.bulkZipPassword), { target: { value: '482916' } });
      fireEvent.change(screen.getByLabelText(ar.bulkZipConfirmPassword), { target: { value: '482916' } });
      fireEvent.click(screen.getByRole('button', { name: ar.bulkZipCreate }));
    };
    enterPassphrase();
    await waitFor(() => expect(exportBulkSalesZip).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: ar.bulkExportAll }).disabled).toBe(false));
    expect(screen.getByLabelText(ar.bulkQuantityForCategory('1000IQD')).value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportAll }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportProtected }));
    enterPassphrase();
    await screen.findByText(/P-1.*disk error/);
    expect(exportBulkSalesZip).toHaveBeenLastCalledWith(expect.objectContaining({
      companyId: 1, format: 'zip', password: '482916',
      rows: [{ category: 'EV1', quantity: 1 }, { category: 'EV2', quantity: 2 }],
    }));
    expect(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')).checked).toBe(false);
    expect(screen.getByLabelText(ar.bulkSelectCategory('2000IQD')).checked).toBe(false);
  });

  it('requires matching passwords before starting the protected export', () => {
    const exportAll = vi.fn();
    function Screen() {
      const [rows] = useState([{ category: 'EV1', quantity: '2' }]);
      return <BulkSaleScreen t={t} direction="ltr" dashboard={dashboard} categories={categories} companies={companies} form={form} setForm={() => {}}
        rows={rows} setRows={() => {}} onExportRow={() => {}} onExportAll={exportAll} />;
    }
    render(<Screen />);
    fireEvent.click(screen.getByRole('button', { name: t.bulkMultiMode }));
    fireEvent.click(screen.getByRole('button', { name: t.bulkExportAll }));
    fireEvent.click(screen.getByRole('button', { name: t.bulkExportProtected }));
    const password = screen.getByLabelText(t.bulkZipPassword);
    expect(password.getAttribute('minlength')).toBe('6');
    expect(password.getAttribute('maxlength')).toBe('6');
    expect(password.getAttribute('inputmode')).toBe('numeric');
    fireEvent.change(password, { target: { value: '12ab56' } });
    expect(password.value).toBe('1256');
    fireEvent.change(password, { target: { value: '482916' } });
    fireEvent.change(screen.getByLabelText(t.bulkZipConfirmPassword), { target: { value: '482915' } });
    fireEvent.click(screen.getByRole('button', { name: t.bulkZipCreate }));
    expect(screen.getByRole('alert').textContent).toBe(t.bulkZipPasswordMismatch);
    expect(exportAll).not.toHaveBeenCalled();
  });

  it('exports only selected categories as ordinary TXT without asking for a PIN', async () => {
    const ar = messages.ar;
    const exportBulkSalesZip = vi.fn().mockResolvedValue({ canceled: false, directoryPath: '/exports', results: [
      { sale: { fileNumber: 'P-1' }, fileName: 'P-1.txt', cardIds: [1] },
    ] });
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(multiDashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      listCompanies: vi.fn().mockResolvedValue(companies),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      exportBulkSalesZip,
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navBulkSale }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkMultiMode }));
    await waitFor(() => expect(screen.getByLabelText(ar.recipientCompany).disabled).toBe(false));
    chooseOption(screen.getByLabelText(ar.recipientCompany), 'Buyer A');
    fireEvent.click(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')));
    fireEvent.change(screen.getByLabelText(ar.bulkQuantityForCategory('1000IQD')), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportAll }));
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportPlain }));
    await waitFor(() => expect(exportBulkSalesZip).toHaveBeenCalledWith(expect.objectContaining({
      format: 'txt-folder', companyId: 1, rows: [{ category: 'EV1', quantity: 1 }],
    })));
    expect(screen.queryByLabelText(ar.bulkZipPassword)).toBeNull();
    await waitFor(() => expect(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')).checked).toBe(false));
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
      getDashboard: vi.fn().mockResolvedValue(multiDashboard),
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
    fireEvent.click(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')));
    fireEvent.change(screen.getByLabelText(ar.bulkQuantityForCategory('1000IQD')), { target: { value: '1' } });
    fireEvent.click(screen.getByLabelText(ar.bulkSelectCategory('2000IQD')));
    fireEvent.change(screen.getByLabelText(ar.bulkQuantityForCategory('2000IQD')), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: ar.bulkExportCategory('1000IQD') }));
    await screen.findByText(ar.saleExportCanceled('P-1', 'TXT'));
    expect(recordBulkSale).toHaveBeenCalledWith(expect.objectContaining({
      category: 'EV1', quantity: 1, companyId: 1, exportFormat: 'txt',
    }));
    expect(saveFile).toHaveBeenCalledOnce();
    expect(screen.getByLabelText(ar.bulkSelectCategory('1000IQD')).checked).toBe(false);
    expect(screen.getByLabelText(ar.bulkQuantityForCategory('1000IQD')).value).toBe('');
    expect(screen.getByLabelText(ar.bulkSelectCategory('2000IQD')).checked).toBe(true);
    expect(screen.getByLabelText(ar.bulkQuantityForCategory('2000IQD')).value).toBe('2');
  });
});
