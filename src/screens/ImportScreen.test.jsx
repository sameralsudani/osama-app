import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ImportScreen from './ImportScreen.jsx';
import { dashboard, renderIdentifier, t } from './test-helpers.jsx';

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
  it('routes file selection, removal, pasted content and active supplier selection', () => {
    const p = props();
    render(<ImportScreen {...p} />);
    const file = new File(['serial,pin'], 'new.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(t.textFiles), { target: { files: [file] } });
    expect(p.queue.addImportFiles.mock.calls[0][1]).toBe('text');
    expect(p.queue.addImportFiles.mock.calls[0][0].target.files[0]).toBe(file);
    fireEvent.click(screen.getByRole('button', { name: t.removeFile('cards.txt') }));
    expect(p.queue.removeImportRow).toHaveBeenCalledWith('file-1');
    fireEvent.change(screen.getByLabelText(t.pasteTextLabel), { target: { value: 'sample content' } });
    expect(p.queue.setPastedText).toHaveBeenCalledWith('sample content');
    const supplierSelect = screen.getByLabelText(t.supplierCompany);
    expect(within(supplierSelect).queryByText('Inactive supplier')).toBeNull();
    fireEvent.change(supplierSelect, { target: { value: '1' } });
    expect(p.setImportMetadata).toHaveBeenCalledWith({ supplierId: '1' });
  });

  it('uploads a row separately or all rows and updates fallback expiry', () => {
    const p = props();
    const otherRow = { ...row, category: 'EV2', batchNumber: 'B2', files: ['other.txt'] };
    p.queue.importOrders = [row, otherRow];
    render(<ImportScreen {...p} />);
    const first = screen.getByText('B1').closest('tr');
    expect(within(first).getAllByRole('cell')[0].textContent).toBe('1');
    fireEvent.click(within(first).getByRole('button', { name: t.upload }));
    fireEvent.click(screen.getByRole('button', { name: t.uploadAll }));
    expect(p.queue.uploadImportRows).toHaveBeenNthCalledWith(1, [row]);
    expect(p.queue.uploadImportRows).toHaveBeenNthCalledWith(2, [row, otherRow]);
    fireEvent.change(within(first).getByLabelText(new RegExp(t.fallbackExpirationDate)), { target: { value: '2026-01-01' } });
    expect(p.queue.setImportExpirationDates.mock.calls[0][0](new Map()).get('EV1')).toBe('2026-01-01');
  });

  it('blocks invalid rows and allows retry without disabling other rows', () => {
    const p = props();
    p.queue.importOrders = [{ ...row, errorMessage: 'Invalid batch' }, { ...row, category: 'EV2', batchNumber: 'B2' }];
    render(<ImportScreen {...p} />);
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
    const { rerender } = render(<ImportScreen {...p} />);
    fireEvent.submit(screen.getByRole('button', { name: t.addPastedContent }).closest('form'));
    expect(p.queue.addPastedContent).toHaveBeenCalledOnce();
    p.queue.uploadingImports = true;
    rerender(<ImportScreen {...p} />);
    expect(screen.getByLabelText(t.excelFiles).disabled).toBe(true);
    expect(screen.getByLabelText(t.textFiles).disabled).toBe(true);
    expect(screen.getByRole('button', { name: t.importing }).disabled).toBe(true);
  });
});
