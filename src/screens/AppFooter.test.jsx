import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import LoginGate from '../components/LoginGate.jsx';
import { messages } from '../i18n.js';
import { categories, dashboard } from './test-helpers.jsx';

afterEach(() => vi.unstubAllGlobals());

it('shows the logo and attribution across languages and pages', async () => {
  vi.stubGlobal('cardApp', {
    getDashboard: vi.fn().mockResolvedValue(dashboard),
    listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
    listSales: vi.fn().mockResolvedValue([]),
    listCategories: vi.fn().mockResolvedValue(categories),
    listCompanies: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('0.1.11'),
    getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
    onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
  });

  render(<App />);
  const footer = await screen.findByRole('contentinfo');
  const attribution = `© ${new Date().getFullYear()} Masal - Samer Alsudani`;
  expect(within(footer).getByText(attribution)).toBeTruthy();
  const headerLogo = screen.getByRole('img', { name: 'Masal' });
  expect(headerLogo.closest('header')).toBeTruthy();
  expect(headerLogo.getAttribute('src')).toContain('masal-logo.png');
  const logo = footer.querySelector('img');
  expect(logo.getAttribute('src')).toContain('masal-logo.png');
  expect(logo.getAttribute('alt')).toBe('');
  fireEvent.click(screen.getByRole('button', { name: messages.ar.switchLanguageLabel }));
  expect(within(footer).getByText(attribution)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: messages.en.navBulkSale }));
  expect(within(footer).getByText(attribution)).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Masal' })).toBe(headerLogo);
});

it('confirms logout, preserves the app on failure, and requires sign-in again', async () => {
  const t = messages.ar;
  const logout = vi.fn().mockRejectedValueOnce(new Error('Busy')).mockResolvedValueOnce();
  const login = vi.fn().mockResolvedValue();
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('cardApp', {
    getLoginStatus: vi.fn().mockResolvedValue({ configured: true, authenticated: true }),
    getLicenseStatus: vi.fn().mockResolvedValue({ blocked: false, expiresAt: '2027-01-25T00:00:00.000Z' }),
    logout, login,
    getDashboard: vi.fn().mockResolvedValue(dashboard),
    listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
    listSales: vi.fn().mockResolvedValue([]),
    listCategories: vi.fn().mockResolvedValue(categories),
    listCompanies: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('0.1.12'),
    getAutomaticBackupStatus: vi.fn().mockResolvedValue(null),
    onAutomaticBackupStatus: vi.fn().mockReturnValue(() => {}),
  });
  try {
    render(<LoginGate />);
    fireEvent.click(await screen.findByRole('button', { name: t.logout }));
    let dialog = screen.getByRole('dialog', { name: t.logout });
    expect(within(dialog).getByText(t.logoutWarning)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: t.cancel }));
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t.logout }));
    dialog = screen.getByRole('dialog', { name: t.logout });
    fireEvent.click(within(dialog).getByRole('button', { name: t.logout }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('Busy');
    expect(screen.getByRole('button', { name: t.navHome })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: t.logout }));
    expect(await screen.findByLabelText(t.loginPassword)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.navHome })).toBeNull();
    fireEvent.change(screen.getByLabelText(t.loginPassword), { target: { value: 'password1' } });
    fireEvent.click(screen.getByRole('button', { name: t.loginButton }));
    expect(await screen.findByRole('button', { name: t.navHome })).toBeTruthy();
    expect(login).toHaveBeenCalledWith('password1');
  } finally {
    consoleError.mockRestore();
  }
});
