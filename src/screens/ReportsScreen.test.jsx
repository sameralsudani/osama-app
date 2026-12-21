import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReportsScreen from './ReportsScreen.jsx';
import { sales, t } from './test-helpers.jsx';

describe('ReportsScreen', () => {
  it('aggregates and ranks buyers while preserving links to sale records', () => {
    const onOpenSale = vi.fn();
    render(<ReportsScreen
      t={t}
      sales={[...sales, { ...sales[0], id: 3, fileNumber: 'PRINT-3', count: 4 }]}
      fromDate=""
      toDate=""
      onOpenSale={onOpenSale}
    />);
    const tables = screen.getAllByRole('table');
    const rows = within(tables[0]).getAllByRole('row');
    expect(within(rows[1]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['1', 'Buyer A', '2', '6']);
    expect(within(rows[2]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['2', 'Buyer B', '1', '3']);
    fireEvent.click(within(tables[1]).getAllByRole('button', { name: t.openFile })[1]);
    expect(onOpenSale).toHaveBeenCalledWith(2);
  });

  it('passes date filters and clear action to the parent', () => {
    const onFromDateChange = vi.fn(), onToDateChange = vi.fn(), onClearDates = vi.fn();
    render(<ReportsScreen
      t={t}
      sales={[]}
      fromDate=""
      toDate=""
      onFromDateChange={onFromDateChange}
      onToDateChange={onToDateChange}
      onClearDates={onClearDates}
    />);
    fireEvent.change(screen.getByLabelText(t.fromDate), { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText(t.toDate), { target: { value: '2025-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: t.allPeriods }));
    expect(onFromDateChange).toHaveBeenCalledWith('2025-01-01');
    expect(onToDateChange).toHaveBeenCalledWith('2025-01-31');
    expect(onClearDates).toHaveBeenCalledOnce();
    expect(screen.getByText(t.noSalesInPeriod)).toBeTruthy();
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
    fireEvent.click(within(scroll).getAllByRole('button', { name: t.openFile })[0]);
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
});
