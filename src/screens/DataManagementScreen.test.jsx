import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import { categories, dashboard, t } from './test-helpers.jsx';

describe('Data management', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps backup, restore and reset behind the bottom sidebar tab and preserves their actions', async () => {
    let finishBackup;
    const backupDatabase = vi.fn(() => new Promise((resolve) => { finishBackup = resolve; }));
    const restoreDatabase = vi.fn().mockResolvedValue({ canceled: true });
    const resetDatabase = vi.fn().mockResolvedValue({ canceled: true });
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
      onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
      backupDatabase, restoreDatabase, resetDatabase,
    });
    const ar = messages.ar;
    const { container } = render(<App licenseStatus={{ blocked: false, expiresAt: '2027-01-25T00:00:00.000Z' }} />);
    const tab = await screen.findByRole('button', { name: ar.navDataManagement });
    expect(container.querySelector('.main-nav').lastElementChild).toBe(tab);
    expect(screen.queryByRole('button', { name: ar.backupDatabase })).toBeNull();
    expect(screen.queryByRole('button', { name: ar.restoreDatabase })).toBeNull();
    expect(screen.queryByRole('button', { name: ar.resetDatabase })).toBeNull();
    fireEvent.click(tab);
    expect(screen.getByText(ar.licenseReinstall)).toBeTruthy();
    expect(within(screen.getByText(ar.licenseReinstall).closest('section')).queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: ar.backupDatabase }));
    expect(backupDatabase).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: ar.backingUp }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: ar.restoreDatabase }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: ar.resetDatabase }).disabled).toBe(true);
    finishBackup({ canceled: true });
    await waitFor(() => expect(screen.getByRole('button', { name: ar.restoreDatabase }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: ar.restoreDatabase }));
    await waitFor(() => expect(restoreDatabase).toHaveBeenCalledWith('ar'));
    await waitFor(() => expect(screen.getByRole('button', { name: ar.resetDatabase }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: ar.resetDatabase }));
    await waitFor(() => expect(resetDatabase).toHaveBeenCalledWith('ar'));
    fireEvent.click(screen.getByRole('button', { name: ar.switchLanguageLabel }));
    expect(within(container.querySelector('.main-nav')).getByRole('button', { name: t.navDataManagement })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.backupDatabase })).toBeTruthy();
  });
});
