import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import { categories, dashboard, t } from './test-helpers.jsx';

describe('Data management', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows backup status and folder controls in the header across pages', async () => {
    let updateStatus;
    const configureAutomaticBackup = vi.fn().mockResolvedValue({ canceled: true });
    const backupStatus = { directory: '/backups', lastBackupAt: '2026-12-29T05:31:52Z', lastBackupPath: '/backups/latest.sqlite' };
    vi.stubGlobal('cardApp', {
      getDashboard: vi.fn().mockResolvedValue(dashboard),
      listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
      listSales: vi.fn().mockResolvedValue([]),
      listCategories: vi.fn().mockResolvedValue(categories),
      getVersion: vi.fn().mockResolvedValue('1.0.0'),
      getAutomaticBackupStatus: vi.fn().mockResolvedValue(backupStatus),
      onAutomaticBackupStatus: vi.fn((listener) => { updateStatus = listener; return () => {}; }),
      configureAutomaticBackup,
    });
    const { container } = render(<App initialLanguage="en" licenseStatus={{ blocked: false, expiresAt: '2027-01-25T00:00:00.000Z' }} />);
    const toggle = await screen.findByRole('button', { name: t.automaticBackupStatus });
    const header = container.querySelector('.topbar');
    expect(header.contains(toggle)).toBe(true);
    expect(container.querySelector('.page-content .automatic-backup-notice')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const details = header.querySelector('.automatic-backup-notice');
    expect(details.textContent).toContain('/backups/latest.sqlite');
    fireEvent.click(within(details).getByRole('button', { name: t.automaticBackupChangeFolder }));
    await waitFor(() => expect(configureAutomaticBackup).toHaveBeenCalledOnce());
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(within(container.querySelector('.main-nav')).getByRole('button', { name: t.navDataManagement }));
    act(() => updateStatus({ directory: '/backups', error: 'Drive unavailable' }));
    const errorToggle = screen.getByRole('button', { name: t.automaticBackupAttention });
    expect(within(header).getByRole('status').textContent).toContain('Drive unavailable');
    fireEvent.click(errorToggle);
    expect(header.querySelector('.automatic-backup-notice').textContent).toContain('Drive unavailable');
    act(() => updateStatus({ directory: '/backups', running: true }));
    expect(within(header.querySelector('.automatic-backup-notice')).getByRole('button', { name: t.automaticBackupChangeFolder }).disabled).toBe(true);
    act(() => updateStatus({ restartRequired: true }));
    expect(header.querySelector('.automatic-backup-notice').textContent).toContain(t.backupRestart);
    expect(within(header.querySelector('.automatic-backup-notice')).queryByRole('button')).toBeNull();
    act(() => updateStatus({ directory: '' }));
    expect(screen.getByRole('button', { name: t.automaticBackupSetup })).toBeTruthy();
    expect(within(header.querySelector('.automatic-backup-notice')).getByRole('button', { name: t.automaticBackupChooseFolder })).toBeTruthy();
    act(() => updateStatus({ directory: '/backups', unavailableBackups: 7 }));
    expect(within(header).getByRole('status').textContent).toContain(t.automaticBackupUntracked(7));
    expect(header.querySelector('.automatic-backup-notice').textContent).toContain(t.automaticBackupUntracked(7));
  });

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
