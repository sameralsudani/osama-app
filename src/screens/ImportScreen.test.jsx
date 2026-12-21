import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import ImportDialogs from '../components/ImportDialogs.jsx';
import { messages } from '../i18n.js';
import ImportScreen from './ImportScreen.jsx';
import { cards, categories, chooseOption, dashboard, renderIdentifier, t } from './test-helpers.jsx';

const row = { category: 'EV1', files: ['cards.txt'], batchNumber: 'B1', cards: [{ expiresOn: '' }], expirationDates: [] };
function props() {
  return {
    t, language: 'en', dashboard, renderIdentifier,
    suppliers: [{ id: 1, name: 'Active supplier', active: true }, { id: 2, name: 'Inactive supplier', active: false }],
    importMetadata: { supplierId: '' }, setImportMetadata: vi.fn(), onManageSuppliers: vi.fn(),
    queue: {
      importRows: [{ id: 'file-1', kind: 'text', file: { name: 'cards.txt' } }],
      importOrders: [row], completedImports: new Map(), importExpirationDates: new Map(), importStatuses: new Map(),
      pasteCategory: '', pastedText: '', loadingImportFiles: false, uploadingImports: false,
      ...Object.fromEntries(['addImportFiles', 'removeImportRow', 'addPastedContent', 'setPasteCategory', 'setPastedText',
        'uploadImportRows', 'setResetQueueConfirmation', 'setImportExpirationDates', 'setDuplicateSearch',
        'setDuplicateOffset', 'setDuplicateReview', 'retryImportBatch'].map((name) => [name, vi.fn()])),
    },
  };
}

describe('ImportScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('queues a header-based 500000 IQD TXT file as one category without uploading it', async () => {
    const importCards = vi.fn();
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listSuppliers: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      reserveBatchNumber: vi.fn().mockResolvedValue('20281201-001'),
      importCards,
    });
    const text = [
      'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
      '12345678901,012345678901234,500000.00,IQD,2028-07-31T00:00:00,EV500K,3,1551',
      '12345678902,112345678901234,500000.00,IQD,2028-07-31T00:00:00,EV500K,3,1551',
    ].join('\n');
    const file = new File([text], '500k.txt', { type: 'text/plain' });
    file.text = vi.fn().mockResolvedValue(text);
    const { container } = render(<App />);
    await screen.findByRole('button', { name: messages.ar.navImport });
    fireEvent.click(screen.getByRole('button', { name: messages.ar.switchLanguageLabel }));
    fireEvent.click(await screen.findByRole('button', { name: t.navImport }));
    chooseOption(screen.getByLabelText(t.category), '500000IQD');
    fireEvent.change(screen.getByLabelText(t.textFiles), { target: { files: [file] } });
    const queue = container.querySelector('.import-queue-panel');
    const category = await within(queue).findByText('500000IQD');
    const rows = within(queue).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(within(category.closest('tr')).getAllByRole('cell')[4].textContent).toBe('2');
    expect(within(queue).queryByText('100000IQD')).toBeNull();
    expect(importCards).not.toHaveBeenCalled();
  });

  it('routes file selection, removal, pasted content and active supplier selection', () => {
    const p = props();
    render(<ImportScreen
      {...p}
    />);
    const file = new File(['serial,pin'], 'new.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(t.textFiles), { target: { files: [file] } });
    expect(p.queue.addImportFiles.mock.calls[0][1]).toBe('text');
    expect(p.queue.addImportFiles.mock.calls[0][0].target.files[0]).toBe(file);
    fireEvent.click(screen.getByRole('button', { name: t.removeFile('cards.txt') }));
    expect(p.queue.removeImportRow).toHaveBeenCalledWith('file-1');
    fireEvent.change(screen.getByLabelText(t.pasteTextLabel), { target: { value: 'sample content' } });
    expect(p.queue.setPastedText).toHaveBeenCalledWith('sample content');
    const supplierSelect = screen.getByLabelText(t.supplierCompany);
    fireEvent.focus(supplierSelect);
    expect(screen.queryByRole('option', { name: 'Inactive supplier' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Active supplier' }));
    expect(p.setImportMetadata).toHaveBeenCalledWith({ supplierId: '1' });
  });

  it('uploads a row separately or all rows and updates fallback expiry', () => {
    const p = props();
    const otherRow = { ...row, category: 'EV2', batchNumber: 'B2', files: ['other.txt'] };
    p.queue.importOrders = [row, otherRow];
    render(<ImportScreen
      {...p}
    />);
    const first = screen.getByText('B1').closest('tr');
    expect(within(first).getAllByRole('cell')[0].textContent).toBe('1');
    fireEvent.click(within(first).getByRole('button', { name: t.upload }));
    fireEvent.click(screen.getByRole('button', { name: t.uploadAll }));
    expect(p.queue.uploadImportRows).toHaveBeenNthCalledWith(1, [row]);
    expect(p.queue.uploadImportRows).toHaveBeenNthCalledWith(2, [row, otherRow]);
    fireEvent.change(within(first).getByLabelText(new RegExp(t.fallbackExpirationDate)), { target: { value: '2026-01-01' } });
    expect(p.queue.setImportExpirationDates.mock.calls[0][0](new Map()).get('EV1')).toBe('2026-01-01');
  });

  it('only shows the missing-expiration column when pending cards need it', () => {
    const p = props();
    const datedRow = { ...row, category: 'EV2', batchNumber: 'B2', cards: [{ expiresOn: '2028-07-31' }], expirationDates: ['2028-07-31'] };
    p.queue.importOrders = [datedRow];
    const { rerender } = render(<ImportScreen
      {...p}
    />);
    expect(screen.queryByRole('columnheader', { name: t.fallbackExpirationDate })).toBeNull();
    expect(screen.getByText('2028-07-31')).toBeTruthy();

    p.queue.importOrders = [datedRow, row];
    rerender(<ImportScreen
      {...p}
    />);
    expect(screen.getByRole('columnheader', { name: t.fallbackExpirationDate })).toBeTruthy();
    expect(screen.getAllByLabelText(new RegExp(t.fallbackExpirationDate))).toHaveLength(1);
    expect(within(screen.getByText('B2').closest('tr')).getAllByRole('cell')).toHaveLength(9);

    p.queue.importOrders = [datedRow];
    p.queue.completedImports = new Map([['EV1', row]]);
    rerender(<ImportScreen
      {...p}
    />);
    expect(screen.queryByRole('columnheader', { name: t.fallbackExpirationDate })).toBeNull();
    expect(within(screen.getByText('B2').closest('tr')).getAllByRole('cell')).toHaveLength(8);
  });

  it('blocks invalid rows and allows retry without disabling other rows', () => {
    const p = props();
    p.queue.importOrders = [{ ...row, errorMessage: 'Invalid batch' }, { ...row, category: 'EV2', batchNumber: 'B2' }];
    render(<ImportScreen
      {...p}
    />);
    const invalid = screen.getByText('Invalid batch').closest('tr');
    expect(within(invalid).getByRole('button', { name: t.upload }).disabled).toBe(true);
    expect(within(screen.getByText('B2').closest('tr')).getByRole('button', { name: t.upload }).disabled).toBe(false);
    fireEvent.click(within(invalid).getByRole('button', { name: t.retry }));
    expect(p.queue.retryImportBatch).toHaveBeenCalledWith('EV1');
  });

  it('submits pasted content and disables uploads while importing', () => {
    const p = props();
    p.queue.pasteCategory = 'EV1';
    p.queue.pastedText = 'serial,pin';
    const { rerender } = render(<ImportScreen
      {...p}
    />);
    fireEvent.submit(screen.getByRole('button', { name: t.addPastedContent }).closest('form'));
    expect(p.queue.addPastedContent).toHaveBeenCalledOnce();
    p.queue.uploadingImports = true;
    rerender(<ImportScreen
      {...p}
    />);
    expect(screen.getByLabelText(t.excelFiles).disabled).toBe(true);
    expect(screen.getByLabelText(t.textFiles).disabled).toBe(true);
    expect(screen.getByRole('button', { name: t.importing }).disabled).toBe(true);
  });

  it('numbers duplicate review rows across pages', () => {
    const p = props();
    p.queue.duplicateReview = { category: 'EV1', cards };
    p.queue.matchingDuplicates = Array.from({ length: 51 }, (_, index) => ({
      ...cards[0], cardId: `ID-${index + 1}`,
    }));
    p.queue.duplicateOffset = 0;
    const { rerender } = render(<ImportDialogs
      queue={p.queue}
      t={t}
      renderIdentifier={renderIdentifier}
    />);
    expect(within(screen.getByText('ID-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    p.queue.duplicateOffset = 50;
    rerender(<ImportDialogs
      queue={p.queue}
      t={t}
      renderIdentifier={renderIdentifier}
    />);
    expect(within(screen.getByText('ID-51').closest('tr')).getAllByRole('cell')[0].textContent).toBe('51');
    p.queue.matchingDuplicates = [];
    rerender(<ImportDialogs
      queue={p.queue}
      t={t}
      renderIdentifier={renderIdentifier}
    />);
    expect(screen.getByText(t.noMatchingCards).getAttribute('colspan')).toBe('8');
  });
});
