// Who is signed in, as one small store.
//
// The token is the authority; the user object is what the server said about
// it. bootSession asks /api/users/me only when a token exists, and a 401 is
// the one answer that means the token is gone rather than the network being
// down - so only a 401 clears it.

import { Api, ApiError, type SessionAnswer, type SessionUser } from './api';
import { isBackendFailure } from './backendAvailability';
import { syncLegacyAccount } from './legacy';
import { createStore } from './store';
import { observeSessionRejection, readToken, writeToken } from './token';

export interface SessionState {
  status: 'loading' | 'signed-out' | 'signed-in' | 'two-step-required';
  user: SessionUser | null;
  error: string | null;
}

export const session = createStore<SessionState>({ status: 'loading', user: null, error: null });

const expiredSession = 'Your session ended. Sign in again to continue.';

function expireSession(): void {
  writeToken(null);
  syncLegacyAccount(null);
  session.set({ status: 'signed-out', user: null, error: expiredSession });
}

observeSessionRejection(() => {
  if (session.get().status === 'signed-in') expireSession();
});


let unavailableToken: string | null = null;

export function recoverBootSession(): void {
  if (unavailableToken && unavailableToken === readToken() && session.get().status === 'signed-out') void bootSession();
}

export async function bootSession(): Promise<void> {
  const token = readToken();
  unavailableToken = null;
  if (!token) {
    syncLegacyAccount(null);
    session.set({ status: 'signed-out', user: null, error: null });
    return;
  }
  try {
    const user = await Api.me();
    if (readToken() !== token) return;
    syncLegacyAccount(user);
    session.set({ status: 'signed-in', user, error: null });
  } catch (error) {
    if (readToken() !== token) return;
    if (error instanceof ApiError && isBackendFailure(error.status)) unavailableToken = token;
    if (error instanceof ApiError && error.code === 'MFA_REQUIRED') {
      syncLegacyAccount(null);
      session.set({ status: 'two-step-required', user: null, error: null });
      return;
    }
    if (error instanceof ApiError && error.status === 401 &&
      (error.code === 'AUTH_REQUIRED' || error.code === 'SESSION_REVOKED')) {
      expireSession();
      return;
    }
    // The instance may be unreachable; the token is not the problem, so it
    // is kept and the reason is shown instead of silently signing out.
    session.set({
      status: 'signed-out',
      user: null,
      error: error instanceof Error ? error.message : 'The session could not be read.',
    });
  }
}

export function signIn(answer: SessionAnswer): void {
  writeToken(answer.token);
  syncLegacyAccount(answer.user);
  session.set({ status: 'signed-in', user: answer.user, error: null });
  // The login response can omit presentation-only platform capabilities.
  // Load the authoritative account before offering any administrator links.
  if (typeof answer.user.isAdmin !== 'boolean') {
    void Api.me().then((user) => {
      if (readToken() !== answer.token || user.id !== answer.user.id) return;
      syncLegacyAccount(user);
      session.set({ status: 'signed-in', user, error: null });
    }).catch((error: unknown) => {
      if (readToken() !== answer.token) return;
      if (error instanceof ApiError && error.code === 'MFA_REQUIRED') {
        syncLegacyAccount(null);
        session.set({ status: 'two-step-required', user: null, error: null });
      }
      // Other failures keep the established session without admin links.
    });
  }
}

// A server-issued replacement token (for example after "sign out the others")
// is applied without asking who the user is again: the server just said.
export function applyToken(value: string): void {
  writeToken(value);
}

// Use when an account action already revoked the token on the server.
// A second authenticated logout would use a known-invalid credential.
export function clearLocalSession(): void {
  writeToken(null);
  syncLegacyAccount(null);
  session.set({ status: 'signed-out', user: null, error: null });
}

export async function signOut(): Promise<void> {
  try { await Api.logout(); } catch { /* the local session ends either way */ }
  clearLocalSession();
}
