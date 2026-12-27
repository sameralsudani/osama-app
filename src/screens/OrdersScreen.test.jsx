import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrderPreview from '../components/OrderPreview.jsx';
import OrdersScreen from './OrdersScreen.jsx';
import { cards, chooseOption, renderIdentifier, t } from './test-helpers.jsx';

const orders = [
  { id: 1, orderNumber: 'ORD-1', company: 'Supplier A', category: 'EV1', quantity: 2, orderDate: '2025-01-01', batch: 'B1', status: 'pending' },
  { id: 2, orderNumber: 'ORD-2', company: 'Supplier A', category: 'EV1', quantity: 1, orderDate: '2025-01-02', batch: 'B2', status: 'completed' },
];
function props() {
  return {
    t, direction: 'ltr', orders, suppliers: [{ id: 1, name: 'Supplier A', active: true }], renderIdentifier,
    filters: { orderSearch: '', orderStatus: '', orderSupplier: '', setOrderSearch: vi.fn(), setOrderStatus: vi.fn(), setOrderSupplier: vi.fn() },
    pagination: { orderPageOffset: 0, orderPageSize: 25, setOrderOffset: vi.fn(), setOrderPageSize: vi.fn() },
    onImport: vi.fn(), openOrderAction: vi.fn(), setPreviewOrder: vi.fn(), exportOrderSummary: vi.fn(),
  };
}

describe('OrdersScreen', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('resets pagination when filters change', () => {
    const p = props();
    render(<OrdersScreen
      {...p}
    />);
    fireEvent.change(screen.getByPlaceholderText(t.orderSearch), { target: { value: 'ORD' } });
    chooseOption(screen.getByLabelText(t.status), t.orderStatuses.completed);
    chooseOption(screen.getByLabelText(t.supplierCompany), 'Supplier A');
    expect(p.filters.setOrderSearch).toHaveBeenCalledWith('ORD');
    expect(p.filters.setOrderStatus).toHaveBeenCalledWith('completed');
    expect(p.filters.setOrderSupplier).toHaveBeenCalledWith('1');
    expect(p.pagination.setOrderOffset).toHaveBeenCalledTimes(3);
    expect(p.pagination.setOrderOffset).toHaveBeenCalledWith(0);
  });

  it('restricts fulfillment to pending orders and routes row actions', () => {
    const p = props();
    render(<OrdersScreen
      {...p}
    />);
    const pending = screen.getByText('ORD-1').closest('tr');
    const completed = screen.getByText('ORD-2').closest('tr');
    expect(within(completed).queryByRole('button', { name: t.fulfillOrder })).toBeNull();
    expect(within(completed).queryByRole('button', { name: t.cancelOrder })).toBeNull();
    fireEvent.click(within(pending).getByRole('button', { name: t.fulfillOrder }));
    fireEvent.click(within(completed).getByRole('button', { name: `${t.previewOrderCards}: ORD-2` }));
    fireEvent.click(within(completed).getByRole('button', { name: t.exportOrderSummary }));
    expect(p.openOrderAction).toHaveBeenCalledWith(orders[0], 'fulfill');
    expect(p.setPreviewOrder).toHaveBeenCalledWith(orders[1]);
    expect(p.exportOrderSummary).toHaveBeenCalledWith(orders[1]);
  });

  it('shows all rows when preparing print rather than just the current page', () => {
    const p = props();
    p.orders = Array.from({ length: 26 }, (_, index) => ({ ...orders[0], id: index + 1, orderNumber: `ORD-${index + 1}` }));
    const { rerender } = render(<OrdersScreen
      {...p}
    />);
    expect(screen.queryByText('ORD-26')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.nextPage }));
    expect(p.pagination.setOrderOffset).toHaveBeenCalledWith(25);
    rerender(<OrdersScreen
      {...p}
      preparingPrint
    />);
    expect(screen.getByText('ORD-26')).toBeTruthy();
  });

  it('returns the orders list to the top when paging or filtering', () => {
    const p = props();
    const { container, rerender } = render(<OrdersScreen
      {...p}
    />);
    const scroll = container.querySelector('.orders-table-scroll');
    scroll.scrollTop = 300;
    p.pagination.orderPageOffset = 25;
    rerender(<OrdersScreen
      {...p}
    />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.filters.orderSearch = 'ORD';
    rerender(<OrdersScreen
      {...p}
    />);
    expect(scroll.scrollTop).toBe(0);
  });

  it('opens saved deletion reports, exports the full snapshot, and prints all deleted cards', async () => {
    const report = {
      id: 7, orderNumber: 'O-00000001', supplier: 'Original Supplier', category: 'EV1',
      quantity: 26, deletedCardCount: 26, orderDate: '2026-12-01', deletedAt: '2026-12-26T12:00:00.000Z',
      batch: 'B1', status: 'completed',
      cards: Array.from({ length: 26 }, (_, index) => ({
        cardId: `CARD-${index + 1}`, serial: `SERIAL-${index + 1}`, pin: '01234567890123', category: 'EV1', expiresOn: '', batch: 'B1',
      })),
    };
    const { cards: deletedCards, ...summary } = report;
    vi.stubGlobal('cardApp', {
      listOrderDeletionReports: vi.fn().mockResolvedValue([summary]),
      getOrderDeletionReport: vi.fn().mockResolvedValue(report),
    });
    const p = props();
    p.language = 'en';
    p.exportDeletionReport = vi.fn().mockResolvedValue({ canceled: false });
    const { rerender } = render(<OrdersScreen {...p} />);
    fireEvent.click(screen.getByRole('button', { name: t.deletionReportsTitle }));
    await screen.findByText(summary.orderNumber);
    fireEvent.click(screen.getByRole('button', { name: t.viewDetails }));
    await screen.findByText('CARD-1');
    expect(window.cardApp.getOrderDeletionReport).toHaveBeenCalledWith(7);
    expect(screen.queryByText('CARD-26')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.exportDeletionReport }));
    await screen.findByText(t.fileSaved('CSV'));
    expect(p.exportDeletionReport).toHaveBeenCalledWith(report);
    expect(deletedCards).toHaveLength(26);
    rerender(<OrdersScreen {...p} preparingPrint />);
    expect(screen.getByText('CARD-26')).toBeTruthy();
    expect(screen.getByText('Original Supplier')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.deletionReportsTitle }));
    await screen.findByText(summary.orderNumber);
    fireEvent.click(screen.getByRole('button', { name: t.ordersTitle }));
    expect(screen.getByText('ORD-1')).toBeTruthy();
  });

  it('reports deletion-history loading failures explicitly', async () => {
    vi.stubGlobal('cardApp', {
      listOrderDeletionReports: vi.fn().mockRejectedValue(new Error('Read failed')),
      getOrderDeletionReport: vi.fn(),
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<OrdersScreen {...props()} language="en" />);
      fireEvent.click(screen.getByRole('button', { name: t.deletionReportsTitle }));
      expect((await screen.findByRole('alert')).textContent).toContain('Read failed');
    } finally {
      log.mockRestore();
    }
  });

  it('numbers order preview cards across pages and restarts after search', async () => {
    const getOrderCards = vi.fn().mockResolvedValue({ cards: [cards[0]], total: 26 });
    vi.stubGlobal('cardApp', { getOrderCards });
    render(<OrderPreview
      order={orders[0]}
      language="en"
      t={t}
      direction="ltr"
      pageSize={25}
      setPageSize={vi.fn()}
      onClose={vi.fn()}
      onCardDeleted={vi.fn()}
      renderIdentifier={renderIdentifier}
    />);
    const first = await screen.findByText('CARD-1');
    expect(within(first.closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: t.nextPage }));
    await screen.findByText('CARD-1');
    expect(getOrderCards).toHaveBeenLastCalledWith(1, expect.objectContaining({ offset: 25 }));
    expect(within(screen.getByText('CARD-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    fireEvent.change(screen.getByLabelText(t.orderCardsSearch), { target: { value: 'CARD-1' } });
    await screen.findByText('CARD-1');
    expect(getOrderCards).toHaveBeenLastCalledWith(1, expect.objectContaining({ offset: 0, query: 'CARD-1' }));
    expect(within(screen.getByText('CARD-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
  });
});
