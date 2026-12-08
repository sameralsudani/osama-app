import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OrdersScreen from './OrdersScreen.jsx';
import { chooseOption, renderIdentifier, t } from './test-helpers.jsx';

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
  it('resets pagination when filters change', () => {
    const p = props();
    render(<OrdersScreen {...p} />);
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
    render(<OrdersScreen {...p} />);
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
    const { rerender } = render(<OrdersScreen {...p} />);
    expect(screen.queryByText('ORD-26')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.nextPage }));
    expect(p.pagination.setOrderOffset).toHaveBeenCalledWith(25);
    rerender(<OrdersScreen {...p} preparingPrint />);
    expect(screen.getByText('ORD-26')).toBeTruthy();
  });

  it('returns the orders list to the top when paging or filtering', () => {
    const p = props();
    const { container, rerender } = render(<OrdersScreen {...p} />);
    const scroll = container.querySelector('.orders-table-scroll');
    scroll.scrollTop = 300;
    p.pagination.orderPageOffset = 25;
    rerender(<OrdersScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.filters.orderSearch = 'ORD';
    rerender(<OrdersScreen {...p} />);
    expect(scroll.scrollTop).toBe(0);
  });
});
