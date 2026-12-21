import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DashboardScreen from './DashboardScreen.jsx';
import { dashboard, sales, t } from './test-helpers.jsx';

describe('DashboardScreen', () => {
  it('opens a recent sale without showing data-management actions', () => {
    const onOpenSale = vi.fn();
    render(<DashboardScreen
      t={t}
      dashboard={dashboard}
      sales={sales}
      onOpenSale={onOpenSale}
    />);
    expect(within(screen.getByRole('table')).getByRole('columnheader', { name: t.rowNumber })).toBeTruthy();
    expect(within(screen.getByText('1000IQD').closest('tr')).getAllByRole('cell')[0].textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: /Buyer A/ }));
    expect(onOpenSale).toHaveBeenCalledWith(1);
    expect(screen.queryByRole('button', { name: t.resetDatabase })).toBeNull();
  });

  it('shows empty inventory and sales states', () => {
    render(<DashboardScreen
      t={t}
      dashboard={{ ...dashboard, categories: [] }}
      sales={[]}
    />);
    expect(screen.getByText(t.importToSee)).toBeTruthy();
    expect(screen.getByText(t.noSalesYet)).toBeTruthy();
  });

  it('only shows categories with available cards and renumbers them', () => {
    const stock = { ...dashboard, total: 10, available: 2, sold: 8, categories: [
      { category: 'EV1', available: 0, sold: 7 },
      { category: 'EV2', available: 2, sold: 1 },
    ] };
    const { rerender } = render(<DashboardScreen
      t={t}
      dashboard={stock}
      sales={[]}
    />);
    const table = screen.getByRole('table');
    expect(within(table).queryByText('1000IQD')).toBeNull();
    expect(within(within(table).getByText('2000IQD').closest('tr')).getAllByRole('cell').map((cell) => cell.textContent))
      .toEqual(['1', '2000IQD', '2', '1', '3']);
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('8')).toBeTruthy();
    rerender(<DashboardScreen
      t={t}
      dashboard={{ ...stock, categories: [stock.categories[0]] }}
      sales={[]}
    />);
    expect(within(table).getByText(t.noAvailableCategories)).toBeTruthy();
  });
});
