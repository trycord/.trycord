// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({ signOut: vi.fn(), clear: vi.fn(), setup: vi.fn(), enable: vi.fn(), status: vi.fn() }));
vi.mock('../../src/platform/session', () => ({ signOut: backend.signOut, clearLocalSession: backend.clear }));
vi.mock('../../src/platform/api', () => ({
  Api: { twoFactorStatus: backend.status, twoFactorSetup: backend.setup, twoFactorEnable: backend.enable },
}));
import { RequiredTwoStepSettings } from '../../src/screens/TwoStepSettings';

afterEach(() => { cleanup(); vi.clearAllMocks(); history.replaceState(null, '', '/'); });

describe('required enrollment preserves only invite return context', () => {
  it('keeps the invite after enrolling and acknowledging recovery codes', async () => {
    history.replaceState(null, '', '/invite/hello-qa');
    backend.status.mockResolvedValue({ enabled: false });
    backend.setup.mockResolvedValue({ secret: 'synthetic-setup-key' });
    backend.enable.mockResolvedValue({ recoveryCodes: ['synthetic-recovery-code'] });
    render(<RequiredTwoStepSettings />);
    fireEvent.change(screen.getByLabelText('Confirm your password'), { target: { value: 'testing-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get setup key' }));
    fireEvent.change(await screen.findByLabelText('Six digits from your authenticator'), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText('Confirm your password'), { target: { value: 'testing-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on two-step' }));
    fireEvent.click(await screen.findByRole('button', { name: 'I saved the codes. Sign in again' }));
    expect(location.pathname + location.search).toBe('/login?next=%2Finvite%2Fhello-qa');
    expect(backend.clear).toHaveBeenCalledOnce();
  });

  it('does not accept an external return when exiting required enrollment', async () => {
    history.replaceState(null, '', '/login?next=https%3A%2F%2Fother.example%2Finvite%2Fhello-qa');
    render(<RequiredTwoStepSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign-in' }));
    await waitFor(() => expect(location.search).toBe(''));
  });
});
