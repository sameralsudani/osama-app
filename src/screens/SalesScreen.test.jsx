import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SalesScreen from './SalesScreen.jsx';
import { cards, renderIdentifier, sales, t } from './test-helpers.jsx';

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
  it('opens sale details and routes category-specific export and print actions', () => {
    const p = props();
    render(<SalesScreen {...p} />);
    const saleRow = screen.getByText('PRINT-2').closest('tr');
    fireEvent.click(within(saleRow).getByRole('button', { name: t.viewDetails }));
    fireEvent.change(screen.getByLabelText(t.saleCategory), { target: { value: 'EV2' } });
    fireEvent.click(screen.getByRole('button', { name: `${t.export} CSV` }));
    fireEvent.click(screen.getByRole('button', { name: t.printCards }));
    fireEvent.click(screen.getByRole('button', { name: t.close }));
    expect(p.openSaleDetails).toHaveBeenCalledWith(2);
    expect(p.details.setSaleCategory).toHaveBeenCalledWith('EV2');
    expect(p.pagination.setSaleCardsOffset).toHaveBeenCalledWith(0);
    expect(p.saveCardsFile).toHaveBeenCalledWith('csv', cards, sales[0]);
    expect(p.printSaleCards).toHaveBeenCalledWith(sales[0], 'EV1');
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

  it('renders all sale and card rows for print while keeping the on-screen page limited', () => {
    const p = props();
    p.sales = Array.from({ length: 26 }, (_, index) => ({ ...sales[0], id: index + 1, fileNumber: `FILE-${index + 1}` }));
    p.details.visibleSaleCards = Array.from({ length: 26 }, (_, index) => ({ ...cards[0], id: index + 1, cardId: `ID-${index + 1}` }));
    const { rerender } = render(<SalesScreen {...p} />);
    expect(screen.queryByText('FILE-26')).toBeNull();
    expect(screen.queryByText('ID-26')).toBeNull();
    rerender(<SalesScreen {...p} preparingPrint />);
    expect(screen.getByText('FILE-26')).toBeTruthy();
    expect(screen.getByText('ID-26')).toBeTruthy();
  });
});
