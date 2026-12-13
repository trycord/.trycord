import { useState, type FormEvent } from 'react';
import { Api, ApiError, type MfaChallenge, type SessionAnswer } from '../platform/api';
import { Button, Notice, TextField } from '../ui/primitives';

export function AuthChallenge({ challenge, onSuccess, onBack }: {
  challenge: MfaChallenge; onSuccess: (answer: SessionAnswer) => void; onBack: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || expired || !code.trim()) return;
    setBusy(true); setError('');
    try {
      onSuccess(await Api.verifySecondFactor({ challengeToken: challenge.challengeToken, code: code.trim() }));
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'CHALLENGE_EXPIRED') setExpired(true);
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.');
    } finally { setBusy(false); }
  }
  return <form className="tc-auth-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
    {error ? <Notice tone="bad">{error}</Notice> : null}
    <TextField label="Code" hint="Use six digits from your authenticator or a one-time recovery code."
      value={code} onChange={(event) => setCode(event.currentTarget.value)}
      autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
      autoFocus disabled={busy || expired} required />
    <Button className="tc-auth-submit" type="submit" disabled={busy || expired || !code.trim()}>
      {busy ? 'Checking…' : 'Finish signing in'}
    </Button>
    <div className="tc-auth-form-actions"><Button tone="quiet" onClick={onBack} disabled={busy}>Back to sign in</Button></div>
  </form>;
}
