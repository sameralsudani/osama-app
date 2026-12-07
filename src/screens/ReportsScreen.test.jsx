import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReportsScreen from './ReportsScreen.jsx';
import { sales, t } from './test-helpers.jsx';

describe('ReportsScreen', () => {
  it('aggregates and ranks buyers while preserving links to sale records', () => {
    const onOpenSale = vi.fn();
    render(<ReportsScreen t={t} sales={[...sales, { ...sales[0], id: 3, fileNumber: 'PRINT-3', count: 4 }]} fromDate="" toDate="" onOpenSale={onOpenSale} />);
    const tables = screen.getAllByRole('table');
    const rows = within(tables[0]).getAllByRole('row');
    expect(within(rows[1]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Buyer A', '2', '6']);
    expect(within(rows[2]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Buyer B', '1', '3']);
    fireEvent.click(within(tables[1]).getAllByRole('button', { name: t.openFile })[1]);
    expect(onOpenSale).toHaveBeenCalledWith(2);
  });

  it('passes date filters and clear action to the parent', () => {
    const onFromDateChange = vi.fn(), onToDateChange = vi.fn(), onClearDates = vi.fn();
    render(<ReportsScreen t={t} sales={[]} fromDate="" toDate="" onFromDateChange={onFromDateChange} onToDateChange={onToDateChange} onClearDates={onClearDates} />);
    fireEvent.change(screen.getByLabelText(t.fromDate), { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText(t.toDate), { target: { value: '2025-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: t.allPeriods }));
    expect(onFromDateChange).toHaveBeenCalledWith('2025-01-01');
    expect(onToDateChange).toHaveBeenCalledWith('2025-01-31');
    expect(onClearDates).toHaveBeenCalledOnce();
    expect(screen.getByText(t.noSalesInPeriod)).toBeTruthy();
  });
});
