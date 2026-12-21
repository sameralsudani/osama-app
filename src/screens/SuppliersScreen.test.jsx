import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SuppliersScreen from './SuppliersScreen.jsx';
import { chooseOption, t } from './test-helpers.jsx';

const suppliers = [
  { id: 1, name: 'Supplier A', active: true, orderCount: 1, totalCards: 2, availableCards: 1, soldCards: 1 },
  { id: 2, name: 'Supplier B', active: false, orderCount: 0, totalCards: 0, availableCards: 0, soldCards: 0 },
];
function props() {
  return {
    t, direction: 'ltr', matchingSuppliers: suppliers,
    filters: { supplierSearch: '', supplierStatus: '', setSupplierSearch: vi.fn(), setSupplierStatus: vi.fn() },
    pagination: { supplierPageOffset: 0, supplierPageSize: 25, setSupplierOffset: vi.fn(), setSupplierPageSize: vi.fn() },
    openSupplierForm: vi.fn(), onViewOrders: vi.fn(), onToggleSupplier: vi.fn(),
  };
}

describe('SuppliersScreen', () => {
  it('changes filters and returns to the first page', () => {
    const p = props();
    render(<SuppliersScreen
      {...p}
    />);
    fireEvent.change(screen.getByPlaceholderText(t.supplierSearch), { target: { value: 'Supplier' } });
    chooseOption(screen.getByLabelText(t.status), t.supplierInactive);
    expect(p.filters.setSupplierSearch).toHaveBeenCalledWith('Supplier');
    expect(p.filters.setSupplierStatus).toHaveBeenCalledWith('inactive');
    expect(p.pagination.setSupplierOffset).toHaveBeenCalledTimes(2);
    expect(p.pagination.setSupplierOffset).toHaveBeenCalledWith(0);
  });

  it('routes edit, orders and activation actions to the correct supplier', () => {
    const p = props();
    render(<SuppliersScreen
      {...p}
    />);
    const active = screen.getByText('Supplier A').closest('tr');
    const inactive = screen.getByText('Supplier B').closest('tr');
    expect(within(active).getByText(t.supplierActive)).toBeTruthy();
    expect(within(inactive).getByText(t.supplierInactive)).toBeTruthy();
    fireEvent.click(within(active).getByRole('button', { name: t.editSupplier }));
    fireEvent.click(within(active).getByRole('button', { name: t.viewSupplierOrders }));
    fireEvent.click(within(inactive).getByRole('button', { name: t.reactivateSupplier }));
    expect(p.openSupplierForm).toHaveBeenCalledWith(suppliers[0]);
    expect(p.onViewOrders).toHaveBeenCalledWith(suppliers[0]);
    expect(p.onToggleSupplier).toHaveBeenCalledWith(suppliers[1]);
  });

  it('paginates suppliers on screen and shows all suppliers for printing', () => {
    const p = props();
    p.matchingSuppliers = Array.from({ length: 26 }, (_, index) => ({ ...suppliers[0], id: index + 1, name: `Supplier ${index + 1}` }));
    const { rerender } = render(<SuppliersScreen
      {...p}
    />);
    expect(screen.queryByText('Supplier 26')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.nextPage }));
    expect(p.pagination.setSupplierOffset).toHaveBeenCalledWith(25);
    p.pagination.supplierPageOffset = 25;
    rerender(<SuppliersScreen
      {...p}
    />);
    expect(within(screen.getByText('Supplier 26').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    rerender(<SuppliersScreen
      {...p}
      preparingPrint
    />);
    expect(within(screen.getByText('Supplier 1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    expect(within(screen.getByText('Supplier 26').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
  });
});
