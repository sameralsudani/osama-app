import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App.jsx';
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
