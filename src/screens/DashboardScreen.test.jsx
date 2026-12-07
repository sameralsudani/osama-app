import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DashboardScreen from './DashboardScreen.jsx';
import { dashboard, sales, t } from './test-helpers.jsx';

describe('DashboardScreen', () => {
  it('opens a recent sale and protects reset when disabled', () => {
    const onOpenSale = vi.fn();
    const onReset = vi.fn();
    const props = { t, dashboard, sales, onOpenSale, onReset, resetting: false, resetDisabled: true };
    const { rerender } = render(<DashboardScreen {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Buyer A/ }));
    expect(onOpenSale).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: t.resetDatabase }).disabled).toBe(true);
    rerender(<DashboardScreen {...props} resetDisabled={false} />);
    fireEvent.click(screen.getByRole('button', { name: t.resetDatabase }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it('shows empty inventory and sales states', () => {
    render(<DashboardScreen t={t} dashboard={{ ...dashboard, categories: [] }} sales={[]} />);
    expect(screen.getByText(t.importToSee)).toBeTruthy();
    expect(screen.getByText(t.noSalesYet)).toBeTruthy();
  });
});
