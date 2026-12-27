import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import InventoryScreen from './InventoryScreen.jsx';
import { cards, chooseOption, dashboard, renderIdentifier, t } from './test-helpers.jsx';

function props() {
  return {
    t, dashboard, cards, totalCards: 2, renderIdentifier,
    filters: { search: '', statusFilter: '', categoryFilter: '', setSearch: vi.fn(), setStatusFilter: vi.fn(), setCategoryFilter: vi.fn(), setOffset: vi.fn() },
    selection: { selectedIds: [], setSelectedIds: vi.fn(), setSaleDialogOpen: vi.fn(), exportSelectedCards: vi.fn(), printingSale: false, setReturningCard: vi.fn() },
  };
}

describe('InventoryScreen', () => {
  it('uses one footer pagination below the table without a separate results summary', () => {
    const p = props();
    p.pagination = <nav aria-label="Inventory pagination">Page controls</nav>;
    const { container } = render(<InventoryScreen {...p} />);
    expect(screen.getAllByRole('navigation', { name: 'Inventory pagination' })).toHaveLength(1);
    expect(screen.queryByText(t.searchResults(p.totalCards))).toBeNull();
    expect(container.querySelector('.inventory-list-panel').lastElementChild).toBe(
      screen.getByRole('navigation', { name: 'Inventory pagination' }),
    );
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('resets the page when changing search, status or category', () => {
    const p = props();
    render(<InventoryScreen
      {...p}
    />);
    fireEvent.change(screen.getByPlaceholderText(t.searchCard), { target: { value: 'serial' } });
    chooseOption(screen.getByLabelText(t.status), t.sold);
    chooseOption(screen.getByLabelText(t.category), '1000IQD');
    expect(p.filters.setSearch).toHaveBeenCalledWith('serial');
    expect(p.filters.setStatusFilter).toHaveBeenCalledWith('sold');
    expect(p.filters.setCategoryFilter).toHaveBeenCalledWith('EV1');
    expect(p.filters.setOffset).toHaveBeenCalledTimes(3);
    expect(p.filters.setOffset).toHaveBeenCalledWith(0);
  });

  it('selects only available cards and returns a sold card', () => {
    const p = props();
    render(<InventoryScreen
      {...p}
    />);
    expect(screen.getByLabelText(t.selectCard('CARD-2')).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(t.selectAllAvailable));
    const update = p.selection.setSelectedIds.mock.calls[0][0];
    expect(update([])).toEqual([1]);
    fireEvent.click(screen.getByRole('button', { name: t.returnToInventory }));
    expect(p.selection.setReturningCard).toHaveBeenCalledWith(cards[1]);
  });

  it('numbers cards before the selection column and continues across pages', () => {
    const p = props();
    const { rerender } = render(<InventoryScreen
      {...p}
      pageOffset={0}
    />);
    expect(screen.getByRole('columnheader', { name: t.rowNumber })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: t.company })).toBeTruthy();
    expect(within(screen.getByText('CARD-2').closest('tr')).getByText('Buyer A')).toBeTruthy();
    expect(within(screen.getByText('CARD-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    expect(within(screen.getByText('CARD-2').closest('tr')).getAllByRole('cell')[0].textContent).toBe('2');
    rerender(<InventoryScreen
      {...p}
      pageOffset={25}
    />);
    expect(within(screen.getByText('CARD-1').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
    rerender(<InventoryScreen
      {...p}
      cards={[]}
      pageOffset={0}
    />);
    expect(screen.getByText(t.noMatchingCards).getAttribute('colspan')).toBe('12');
  });

  it('exposes sale and export actions for selected cards', () => {
    const p = props();
    p.selection.selectedIds = [1];
    p.selection.printingSale = true;
    render(<InventoryScreen
      {...p}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.recordSale }));
    fireEvent.click(screen.getByRole('button', { name: t.exportCsv }));
    fireEvent.click(screen.getByRole('button', { name: t.clearSelection }));
    expect(p.selection.setSaleDialogOpen).toHaveBeenCalledWith(true);
    expect(p.selection.exportSelectedCards).toHaveBeenCalledWith('csv');
    expect(p.selection.setSelectedIds).toHaveBeenCalledWith([]);
    expect(screen.getByRole('button', { name: t.recordSaleAndPrint }).disabled).toBe(true);
  });

  it('returns to the top when the page or filters change', () => {
    const p = props();
    const { container, rerender } = render(<InventoryScreen
      {...p}
      pageOffset={0}
      pageSize={25}
    />);
    const scroll = container.querySelector('.inventory-card-area .table-scroll');
    scroll.scrollTop = 300;
    rerender(<InventoryScreen
      {...p}
      pageOffset={25}
      pageSize={25}
    />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.filters.search = 'serial';
    rerender(<InventoryScreen
      {...p}
      pageOffset={0}
      pageSize={25}
    />);
    expect(scroll.scrollTop).toBe(0);
  });
});
