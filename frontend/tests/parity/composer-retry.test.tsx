// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversationDraft } from '../../src/features/messages/useConversationDraft';
import { useComposerWriteLock } from '../../src/features/messages/useComposerWriteLock';

const context = vi.hoisted(() => ({
  owner: 'reader',
  origin: 'https://instance.example.test',
  listener: () => {},
}));
vi.mock('../../src/platform/config', () => ({ backendUrl: () => context.origin }));
vi.mock('../../src/platform/session', () => ({
  session: {
    get: () => context.owner ? { status: 'signed-in', user: { id: context.owner } } : { status: 'signed-out' },
    subscribe: (listener: () => void) => { context.listener = listener; },
  },
}));
beforeEach(() => {
  context.owner = '';
  context.listener();
  context.origin = 'https://instance.example.test';
  context.owner = 'reader';
  context.listener();
});
afterEach(cleanup);

describe('draft delivery identity', () => {
  it('reuses the nonce across a remount until the same draft is confirmed', () => {
    const first = renderHook(() => useConversationDraft('dm', 'one'));
    act(() => first.result.current.update('Message '));
    const nonce = first.result.current.nonceForSend('Message');
    expect(nonce).toMatch(/^[a-f0-9]{32}$/);
    first.unmount();
    const next = renderHook(() => useConversationDraft('dm', 'one'));
    expect(next.result.current.draft).toBe('Message ');
    expect(next.result.current.nonceForSend('Message')).toBe(nonce);
    act(() => next.result.current.clearIfSent('Message', nonce!));
    expect(next.result.current.draft).toBe('');
    act(() => next.result.current.update('Message'));
    expect(next.result.current.nonceForSend('Message')).not.toBe(nonce);
    expect(localStorage.length).toBe(0);
  });

  it('does not clear a new draft when the previous send finishes late', () => {
    const view = renderHook(() => useConversationDraft('channel', 'one'));
    act(() => view.result.current.update('One'));
    const firstNonce = view.result.current.nonceForSend('One');
    act(() => view.result.current.update('Two'));
    act(() => view.result.current.update('One'));
    const nextNonce = view.result.current.nonceForSend('One');
    expect(nextNonce).not.toBe(firstNonce);
    act(() => view.result.current.clearIfSent('One', firstNonce!));
    expect(view.result.current.draft).toBe('One');
  });

  it('does not let a stale account post or mutate a new instance’s draft', () => {
    const first = renderHook(() => useConversationDraft('dm', 'one'));
    act(() => first.result.current.update('private'));
    const nonce = first.result.current.nonceForSend('private');
    context.origin = 'https://other.example.test';
    act(() => context.listener());
    expect(first.result.current.isCurrentDraftOwner()).toBe(false);
    expect(first.result.current.nonceForSend('private')).toBeNull();
    const next = renderHook(() => useConversationDraft('dm', 'one'));
    expect(next.result.current.draft).toBe('');
    act(() => next.result.current.update('private'));
    expect(next.result.current.nonceForSend('private')).not.toBe(nonce);
  });

  it('claims a composer write synchronously before React changes the buttons', () => {
    const view = renderHook(useComposerWriteLock);
    act(() => {
      expect(view.result.current.beginWrite()).toBe(true);
      expect(view.result.current.beginWrite()).toBe(false);
    });
    expect(view.result.current.sending).toBe(true);
    act(() => view.result.current.finishWrite());
    expect(view.result.current.sending).toBe(false);
    act(() => expect(view.result.current.beginWrite()).toBe(true));
  });
});
