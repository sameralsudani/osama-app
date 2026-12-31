import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReportsScreen from './ReportsScreen.jsx';
import App from '../App.jsx';
import { categories, chooseOption, sales, t } from './test-helpers.jsx';

describe('ReportsScreen', () => {
  it('shows all sale details in one table and preserves links to sale records', () => {
    const onOpenSale = vi.fn();
    render(<ReportsScreen
      t={t}
      sales={[...sales, { ...sales[0], id: 3, fileNumber: 'PRINT-3', count: 4 }]}
      categories={categories}
      suppliers={[{ id: 1, name: 'Supplier A' }, { id: 2, name: 'Supplier B' }]}
      fromDate=""
      toDate=""
      onOpenSale={onOpenSale}
    />);
    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(1);
    expect(screen.queryByText(t.saleFileCount)).toBeNull();
    expect(screen.queryByText(t.totalCardsSold)).toBeNull();
    expect(screen.queryByText(t.companyCount)).toBeNull();
    const rows = within(tables[0]).getAllByRole('row');
    expect(within(rows[1]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '1', 'PRINT-1', 'Buyer A', categories.find(({ code }) => code === 'EV1').label,
      'Supplier A', '2025-01-01', '2', 'PDF', t.viewDetails,
    ]);
    expect(within(rows[2]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '2', 'PRINT-2', 'Buyer B', categories.find(({ code }) => code === 'EV1').label,
      'Supplier B', '2025-01-02', '3', 'TXT', t.viewDetails,
    ]);
    fireEvent.click(within(rows[2]).getByRole('button', { name: t.viewDetails }));
    expect(onOpenSale).toHaveBeenCalledWith(2);
  });

  it('uses only Sales-style filters and passes search and dates to the parent', () => {
    const onFromDateChange = vi.fn(), onToDateChange = vi.fn();
    const onSearchChange = vi.fn();
    render(<ReportsScreen
      t={t}
      sales={[]}
      fromDate=""
      toDate=""
      onFromDateChange={onFromDateChange}
      onToDateChange={onToDateChange}
      onSearchChange={onSearchChange}
    />);
    fireEvent.change(screen.getByLabelText(t.salesSearch), { target: { value: 'PRINT-1' } });
    fireEvent.change(screen.getByLabelText(t.from), { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText(t.to), { target: { value: '2025-01-31' } });
    expect(onFromDateChange).toHaveBeenCalledWith('2025-01-01');
    expect(onToDateChange).toHaveBeenCalledWith('2025-01-31');
    expect(screen.queryByRole('button', { name: t.allPeriods })).toBeNull();
    expect(screen.queryByLabelText(t.supplierCompany)).toBeNull();
    expect(screen.getByLabelText(t.category)).toBeTruthy();
    expect(screen.getByLabelText(t.company)).toBeTruthy();
    expect(onSearchChange).toHaveBeenCalledWith('PRINT-1');
    expect(screen.getByText(t.noSalesInPeriod)).toBeTruthy();
  });

  it('combines company and category filters while retaining all matching card suppliers', () => {
    const history = [
      {
        ...sales[0],
        count: 10,
        categories: ['EV1', 'EV2'],
        cardGroups: [
          { category: 'EV1', supplierId: 11, count: 3 },
          { category: 'EV2', supplierId: 12, count: 2 },
          { category: 'EV1', supplierId: 12, count: 1 },
          { category: 'EV2', supplierId: 11, count: 4 },
        ],
      },
      {
        ...sales[1],
        count: 5,
        cardGroups: [{ category: 'EV1', supplierId: 11, count: 5 }],
      },
    ];
    const filters = { category: '', company: '' };
    const reportProps = {
      t,
      sales: history,
      categories,
      companies: [{ id: 1, name: 'Buyer A' }],
      suppliers: [{ id: 11, name: 'Supplier A' }, { id: 12, name: 'Supplier B' }],
      fromDate: '',
      toDate: '',
      onCategoryChange: vi.fn((value) => { filters.category = value; }),
      onCompanyChange: vi.fn((value) => { filters.company = value; }),
    };
    const renderReport = () => <ReportsScreen
      {...reportProps}
      categoryFilter={filters.category}
      companyFilter={filters.company}
    />;
    const { rerender } = render(renderReport());
    chooseOption(screen.getByLabelText(t.category), categories.find(({ code }) => code === 'EV1').label);
    expect(reportProps.onCategoryChange).toHaveBeenCalledWith('EV1');
    rerender(renderReport());
    chooseOption(screen.getByLabelText(t.company), 'Buyer A');
    expect(reportProps.onCompanyChange).toHaveBeenCalledWith('1');
    rerender(renderReport());

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    const saleRow = within(table).getByText('PRINT-1').closest('tr');
    expect(within(saleRow).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '1', 'PRINT-1', 'Buyer A', categories.find(({ code }) => code === 'EV1').label,
      'Supplier A, Supplier B', '2025-01-01', '4', 'PDF', t.viewDetails,
    ]);
  });

  it('asks for Excel columns, then exports the filtered sales and category on confirm only', () => {
    const onExportHistory = vi.fn();
    const props = { t, sales, fromDate: '', toDate: '', companyFilter: '1', categoryFilter: 'EV1', onExportHistory };
    const { rerender } = render(<ReportsScreen {...props} />);
    const open = () => fireEvent.click(screen.getByRole('button', { name: t.exportSalesHistory }));
    const checkbox = (name) => screen.getByRole('checkbox', { name });
    const confirm = () => screen.getByRole('button', { name: t.confirmExport });
    open();
    fireEvent.click(screen.getByRole('button', { name: t.cancel }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onExportHistory).not.toHaveBeenCalled();
    open();
    fireEvent.click(checkbox(t.selectAllColumns));
    expect(confirm().disabled).toBe(true);
    fireEvent.click(checkbox(t.exportColumnLabels.serial));
    fireEvent.click(checkbox(t.exportColumnLabels.company));
    fireEvent.click(confirm());
    expect(onExportHistory).toHaveBeenCalledWith({ saleIds: [1], category: 'EV1', columns: ['serial', 'company'] });
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<ReportsScreen {...props} exportingHistory />);
    expect(screen.getByRole('button', { name: t.exportingSalesHistory }).disabled).toBe(true);
  });

  it('paginates history, resets after date changes, and prints every filtered sale', () => {
    const history = Array.from({ length: 31 }, (_, index) => ({
      ...sales[0], id: index + 1, fileNumber: `FILE-${index + 1}`,
    }));
    const onOpenSale = vi.fn();
    const props = { t, direction: 'ltr', sales: history, fromDate: '', toDate: '', onOpenSale };
    const { container, rerender } = render(<ReportsScreen
      {...props}
    />);
    const scroll = container.querySelector('.report-history-scroll');
    const pagination = screen.getByRole('navigation', { name: t.salesPagination });
    expect(within(scroll).getByText('FILE-1')).toBeTruthy();
    expect(within(scroll).queryByText('FILE-26')).toBeNull();
    scroll.scrollTop = 300;
    fireEvent.click(within(pagination).getByRole('button', { name: t.nextPage }));
    expect(scroll.scrollTop).toBe(0);
    expect(within(scroll).getByText('FILE-26')).toBeTruthy();
    expect(within(within(scroll).getByText('FILE-26').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    fireEvent.click(within(scroll).getAllByRole('button', { name: t.viewDetails })[0]);
    expect(onOpenSale).toHaveBeenCalledWith(26);
    rerender(<ReportsScreen
      {...props}
      fromDate="2026-01-01"
    />);
    expect(within(scroll).getByText('FILE-1')).toBeTruthy();
    rerender(<ReportsScreen
      {...props}
      preparingPrint
    />);
    expect(within(container.querySelector('.report-history .print-only')).getByText('FILE-31')).toBeTruthy();
    expect(within(within(container.querySelector('.report-history .print-only')).getByText('FILE-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
  });

  it('sends filtered report selections to the desktop exporter without fetching card history', async () => {
    const exportSalesHistory = vi.fn().mockResolvedValue({ canceled: false });
    const listSoldCardHistory = vi.fn();
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue({ categories: [] }),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue(sales),
      listCategories: vi.fn().mockResolvedValue(categories),
      listSuppliers: vi.fn().mockResolvedValue([]),
      listCompanies: vi.fn().mockResolvedValue([]),
      getVersion: vi.fn().mockResolvedValue('0.1.18'),
      exportSalesHistory,
      listSoldCardHistory,
    });
    const { unmount } = render(<App initialLanguage="en" />);
    try {
      fireEvent.click(await screen.findByRole('button', { name: t.navReports }));
      await screen.findByText('PRINT-1');
      fireEvent.click(screen.getByRole('button', { name: t.exportSalesHistory }));
      fireEvent.click(screen.getByRole('checkbox', { name: t.selectAllColumns }));
      fireEvent.click(screen.getByRole('checkbox', { name: t.exportColumnLabels.serial }));
      fireEvent.click(screen.getByRole('button', { name: t.confirmExport }));
      await waitFor(() => expect(exportSalesHistory).toHaveBeenCalledWith({
        saleIds: [1, 2], category: '', columns: ['serial'],
      }));
      expect(listSoldCardHistory).not.toHaveBeenCalled();
    } finally {
      unmount();
      vi.unstubAllGlobals();
    }
  });
});
