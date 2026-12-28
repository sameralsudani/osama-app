import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import LoginGate from '../components/LoginGate.jsx';
import { messages } from '../i18n.js';

vi.mock('../App.jsx', () => ({ default: () => <div>Unlocked application</div> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('requires the recovery code to be saved and matching passwords before setup', async () => {
  const t = messages.ar;
  const setupLogin = vi.fn().mockResolvedValue();
  vi.stubGlobal('cardApp', {
    getLoginStatus: vi.fn().mockResolvedValue({ configured: false, authenticated: false }),
    prepareLoginSetup: vi.fn().mockResolvedValue('AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD-EEEEEEEE-FFFFFFFF'),
    setupLogin,
    getLicenseStatus: vi.fn().mockResolvedValue({ blocked: false, expiresAt: '2027-01-25T00:00:00.000Z' }),
  });
  render(<LoginGate />);
  fireEvent.click(await screen.findByRole('button', { name: t.loginStartSetup }));
  expect(await screen.findByText('AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD-EEEEEEEE-FFFFFFFF')).toBeTruthy();
  fireEvent.change(screen.getByLabelText(t.loginNewPassword), { target: { value: 'password1' } });
  fireEvent.change(screen.getByLabelText(t.loginConfirmPassword), { target: { value: 'password2' } });
  expect(screen.getByRole('button', { name: t.loginFinishSetup }).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(t.loginSavedCode));
  fireEvent.click(screen.getByRole('button', { name: t.loginFinishSetup }));
  expect(screen.getByRole('alert').textContent).toBe(t.loginPasswordMismatch);
  expect(setupLogin).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(t.loginConfirmPassword), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: t.loginFinishSetup }));
  expect(await screen.findByText('Unlocked application')).toBeTruthy();
  expect(setupLogin).toHaveBeenCalledWith('password1', 'AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD-EEEEEEEE-FFFFFFFF');
});

it('keeps the app locked on a login error and supports password recovery', async () => {
  const t = messages.ar;
  const login = vi.fn().mockRejectedValue(new Error('Incorrect password'));
  const recoverLogin = vi.fn().mockResolvedValue();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('cardApp', {
    getLoginStatus: vi.fn().mockResolvedValue({ configured: true, authenticated: false }),
    login,
    recoverLogin,
    getLicenseStatus: vi.fn().mockResolvedValue({ blocked: false, expiresAt: '2027-01-25T00:00:00.000Z' }),
  });
  try {
    render(<LoginGate />);
    const field = await screen.findByLabelText(t.loginPassword);
    expect(field.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: t.showPassword }));
    expect(field.type).toBe('text');
    expect(login).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t.hidePassword }));
    expect(field.type).toBe('password');
    fireEvent.change(field, { target: { value: 'incorrect' } });
    fireEvent.click(screen.getByRole('button', { name: t.loginButton }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Incorrect password'));
    expect(screen.queryByText('Unlocked application')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.loginForgotPassword }));
    fireEvent.change(screen.getByLabelText(t.loginRecoveryCode), { target: { value: 'saved-code' } });
    fireEvent.change(screen.getByLabelText(t.loginNewPassword), { target: { value: 'newpassword' } });
    fireEvent.change(screen.getByLabelText(t.loginConfirmPassword), { target: { value: 'newpassword' } });
    fireEvent.click(screen.getByRole('button', { name: t.loginResetPassword }));
    expect(await screen.findByText('Unlocked application')).toBeTruthy();
    expect(recoverLogin).toHaveBeenCalledWith('saved-code', 'newpassword');
  } finally {
    vi.restoreAllMocks();
  }
});
