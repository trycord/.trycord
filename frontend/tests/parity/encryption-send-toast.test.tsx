// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { confirmEncryptionSend, dismissEncryptionSendToast } from '../../js/ui/encryption-send-toast.js';

const options = { warning: 'The key changed.', preference: 'test-chat' };
afterEach(() => {
  dismissEncryptionSendToast();
  localStorage.clear();
  document.body.replaceChildren();
});

it('does not steal focus or submit without an explicit decision', async () => {
  const box = document.createElement('textarea');
  document.body.append(box);
  box.focus();
  const result = confirmEncryptionSend(options);
  expect(document.activeElement).toBe(box);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Keep draft' }));
  expect(await result).toBe(false);
  const next = confirmEncryptionSend(options);
  fireEvent.click(screen.getByRole('button', { name: 'Send without encryption' }));
  expect(await next).toBe(true);
});

it('remembers inline preference but cancels consent when a draft or route changes', async () => {
  document.body.innerHTML = '<form class="tb-message-composer"><textarea></textarea></form>';
  const box = document.querySelector('textarea')!;
  box.focus();
  const result = confirmEncryptionSend(options);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Keep future warnings inline in this chat' }));
  fireEvent.input(box);
  expect(await result).toBe(false);
  const next = confirmEncryptionSend(options);
  const warning = screen.getByRole('region', { name: 'Encryption warning' });
  expect(warning.classList.contains('tc-encryption-send--inline')).toBe(true);
  expect(warning.parentElement).toBe(box.parentElement);
  window.dispatchEvent(new Event('trycord:navigate'));
  expect(await next).toBe(false);
  expect(warning.isConnected).toBe(false);
  const other = confirmEncryptionSend({ ...options, preference: 'other-chat' });
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  dismissEncryptionSendToast();
  expect(await other).toBe(false);
});
