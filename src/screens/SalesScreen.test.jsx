import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import SalesScreen from './SalesScreen.jsx';
import { cards, categories, chooseOption, dashboard, renderIdentifier, sales, t } from './test-helpers.jsx';

function props() {
  return {
    t, direction: 'ltr', sales, renderIdentifier,
    filters: { salesSearch: '', fromDate: '', toDate: '', setSalesSearch: vi.fn(), setFromDate: vi.fn(), setToDate: vi.fn() },
    pagination: {
      salesPageOffset: 0, salesPageSize: 25, setSalesOffset: vi.fn(), setSalesPageSize: vi.fn(),
      saleCardsPageOffset: 0, saleCardsPageSize: 25, setSaleCardsOffset: vi.fn(), setSaleCardsPageSize: vi.fn(),
    },
    details: {
      selectedSale: 1, setSelectedSale: vi.fn(), selectedSaleRecord: sales[0],
      saleCategories: ['EV1', 'EV2'], saleCategory: 'EV1', setSaleCategory: vi.fn(), visibleSaleCards: cards,
    },
    openSaleDetails: vi.fn(), saveCardsFile: vi.fn(), printSaleCards: vi.fn(),
  };
}

describe('SalesScreen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens sale details and routes category-specific export and print actions', () => {
    const p = props();
    render(<SalesScreen {...p} />);
    const dialog = screen.getByRole('dialog', { name: /Buyer A.*PRINT-1/ });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByText(cards[0].serial)).toBeTruthy();
    const saleRow = screen.getByText('PRINT-2').closest('tr');
    fireEvent.click(within(saleRow).getByRole('button', { name: t.viewDetails }));
    chooseOption(within(dialog).getByLabelText(t.saleCategory), '2000IQD');
    fireEvent.click(within(dialog).getByRole('button', { name: `${t.export} CSV` }));
    fireEvent.click(within(dialog).getByRole('button', { name: t.printCards }));
    fireEvent.click(within(dialog).getByRole('button', { name: t.close }));
    expect(p.openSaleDetails).toHaveBeenCalledWith(2);
    expect(p.details.setSaleCategory).toHaveBeenCalledWith('EV2');
    expect(p.pagination.setSaleCardsOffset).toHaveBeenCalledWith(0);
    expect(p.saveCardsFile).toHaveBeenCalledWith('csv', cards, sales[0]);
    expect(p.printSaleCards).toHaveBeenCalledWith(sales[0], 'EV1');
    expect(p.details.setSelectedSale).toHaveBeenCalledWith(null);
  });

  it('shows the selected sale buyer separately from the supplier on screen and in the printed list', () => {
    const p = props();
    p.details.visibleSaleCards = [{ ...cards[0], status: 'returned', company: 'Another buyer' }];
    const { container, rerender } = render(<SalesScreen {...p} />);
    const table = container.querySelector('.sale-detail-list table');
    expect(within(table).getByRole('columnheader', { name: t.company })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: t.supplierCompany })).toBeTruthy();
    const row = within(table).getByText('CARD-1').closest('tr');
    expect(within(row).getByText('Buyer A')).toBeTruthy();
    expect(within(row).getByText('Supplier A')).toBeTruthy();
    expect(within(row).queryByText('Another buyer')).toBeNull();
    p.details.selectedSaleRecord = sales[1];
    rerender(<SalesScreen {...p} preparingPrint />);
    expect(within(container.querySelector('.sale-detail-list table')).getByText('Buyer B')).toBeTruthy();
    expect(within(container.querySelector('.sale-detail-panel .print-only table')).getByText('Buyer B')).toBeTruthy();
    p.details.visibleSaleCards = [];
    rerender(<SalesScreen {...p} />);
    expect(within(container.querySelector('.sale-detail-list table')).getByText(t.noMatchingCards).getAttribute('colspan')).toBe('10');
  });

  it('opens a modal, keeps keyboard focus inside, and returns focus on close', () => {
    const p = props();
    p.details.selectedSale = null;
    p.details.selectedSaleRecord = null;
    const { rerender } = render(<SalesScreen {...p} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const trigger = within(screen.getByText('PRINT-1').closest('tr')).getByRole('button', { name: t.viewDetails });
    fireEvent.click(trigger);
    expect(p.openSaleDetails).toHaveBeenCalledWith(1);
    p.details.selectedSale = 1;
    p.details.selectedSaleRecord = sales[0];
    rerender(<SalesScreen {...p} />);
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: t.close });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(close);
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(p.details.setSelectedSale).toHaveBeenCalledWith(null);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on backdrop click without closing when clicking inside', () => {
    const p = props();
    render(<SalesScreen {...p} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.mouseDown(dialog);
    expect(p.details.setSelectedSale).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog.parentElement);
    expect(p.details.setSelectedSale).toHaveBeenCalledWith(null);
  });

  it('disables exports when there are no visible sale cards', () => {
    const p = props();
    p.details.visibleSaleCards = [];
    render(<SalesScreen {...p} />);
    expect(screen.getByRole('button', { name: `${t.export} CSV` }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: t.printCards }).disabled).toBe(true);
  });

  it('forwards search and date filters and prints all cards for a single category', () => {
    const p = props();
    p.details.saleCategories = ['EV1'];
    render(<SalesScreen {...p} />);
    fireEvent.change(screen.getByPlaceholderText(t.salesSearch), { target: { value: 'Buyer A' } });
    fireEvent.change(screen.getByLabelText(t.from), { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText(t.to), { target: { value: '2025-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: t.printCards }));
    expect(p.filters.setSalesSearch).toHaveBeenCalledWith('Buyer A');
    expect(p.filters.setFromDate).toHaveBeenCalledWith('2025-01-01');
    expect(p.filters.setToDate).toHaveBeenCalledWith('2025-01-31');
    expect(p.printSaleCards).toHaveBeenCalledWith(sales[0], undefined);
  });

  it('returns the sales list to the top when paging or filtering', () => {
    const p = props();
    const { container, rerender } = render(<SalesScreen {...p} />);
    const scroll = container.querySelector('.sales-table-scroll');
    scroll.scrollTop = 300;
    p.pagination.salesPageOffset = 25;
    rerender(<SalesScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.filters.salesSearch = 'Buyer';
    rerender(<SalesScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
  });

  it('returns the sale cards to the top when paging or changing category', () => {
    const p = props();
    const { container, rerender } = render(<SalesScreen {...p} />);
    const scroll = container.querySelector('.sale-detail-list .table-scroll');
    scroll.scrollTop = 300;
    p.pagination.saleCardsPageOffset = 25;
    rerender(<SalesScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.details.saleCategory = 'EV2';
    rerender(<SalesScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
  });

  it('renders all sale and card rows for print while keeping the on-screen page limited', () => {
    const p = props();
    p.sales = Array.from({ length: 26 }, (_, index) => ({ ...sales[0], id: index + 1, fileNumber: `FILE-${index + 1}` }));
    p.details.visibleSaleCards = Array.from({ length: 26 }, (_, index) => ({ ...cards[0], id: index + 1, cardId: `ID-${index + 1}` }));
    const { rerender } = render(<SalesScreen {...p} />);
    expect(screen.queryByText('FILE-26')).toBeNull();
    expect(screen.queryByText('ID-26')).toBeNull();
    p.pagination.salesPageOffset = 25;
    p.pagination.saleCardsPageOffset = 25;
    rerender(<SalesScreen {...p} />);
    expect(within(screen.getByText('FILE-26').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    expect(within(screen.getByText('ID-26').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    rerender(<SalesScreen {...p} preparingPrint />);
    const printSale = document.querySelector('.sales-panel .print-only');
    const printCards = document.querySelector('.sale-detail-panel .print-only');
    expect(within(within(printSale).getByText('FILE-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    expect(within(within(printCards).getByText('ID-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
  });

  it('shows print errors inside the open sale details popup', async () => {
    const ar = messages.ar;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue(sales),
      listCategories: vi.fn().mockResolvedValue(categories),
      getSaleCards: vi.fn().mockResolvedValue({ sale: sales[0], cards: [cards[0]] }),
      printSaleCategory: vi.fn().mockRejectedValue(new Error('Printer unavailable')),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ar.navSales }));
    const saleRow = (await screen.findByText('PRINT-1')).closest('tr');
    fireEvent.click(within(saleRow).getByRole('button', { name: ar.viewDetails }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: ar.printCards }));
    expect(await within(dialog).findByText(/Printer unavailable/)).toBeTruthy();
  });
});
