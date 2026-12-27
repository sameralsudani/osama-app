import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import LicenseGate from '../components/LicenseGate.jsx';
import { t } from './test-helpers.jsx';

const active = { blocked: false, reason: null, expiresAt: '2027-01-25T00:00:00.000Z' };
afterEach(() => vi.unstubAllGlobals());

it('blocks normal access, allows backup/export, and explains reinstalling without IDs or renewal files', async () => {
  const bridge = {
    getLicenseStatus: vi.fn().mockResolvedValue({ ...active, blocked: true, reason: 'expired' }),
    backupDatabase: vi.fn().mockResolvedValue({ canceled: false, filePath: '/backup.sqlite' }),
    exportLicenseData: vi.fn().mockResolvedValue({ canceled: false, filePath: '/data.json' }),
  };
  vi.stubGlobal('cardApp', bridge);
  render(<LicenseGate initialLanguage="en">{() => <div>Normal app</div>}</LicenseGate>);
  await screen.findByText(t.licenseBlocked);
  expect(screen.queryByText('Normal app')).toBeNull();
  expect(screen.getByText(t.licenseExpiredDescription)).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('button', { name: /renewal/i })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: t.backupDatabase }));
  await screen.findByText(t.licenseDataSaved('/backup.sqlite'));
  fireEvent.click(screen.getByRole('button', { name: t.licenseExportData }));
  await screen.findByText(t.licenseDataSaved('/data.json'));
  expect(screen.queryByText('Normal app')).toBeNull();
});

it('unmounts normal app access when the main process reports expiry', async () => {
  let listener;
  vi.stubGlobal('cardApp', {
    getLicenseStatus: vi.fn().mockResolvedValue(active),
    onLicenseStatus: vi.fn((callback) => { listener = callback; return vi.fn(); }),
  });
  render(<LicenseGate initialLanguage="en">{() => <div>Normal app</div>}</LicenseGate>);
  await screen.findByText('Normal app');
  act(() => listener({ ...active, blocked: true, reason: 'expired' }));
  expect(screen.queryByText('Normal app')).toBeNull();
  expect(screen.getByText(t.licenseBlocked)).toBeTruthy();
});

it('fails closed when activation checks are unavailable', async () => {
  vi.stubGlobal('cardApp', {});
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<LicenseGate initialLanguage="en">{() => <div>Normal app</div>}</LicenseGate>);
    expect((await screen.findByRole('alert')).textContent).toContain(t.licenseRestart);
    expect(screen.queryByText('Normal app')).toBeNull();
  } finally {
    log.mockRestore();
  }
});
