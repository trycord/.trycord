// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WinterCommunityGlass } from '../../src/features/community/WinterCommunityGlass';
import { WinterAppDecor } from '../../src/features/appearance/WinterAppDecor';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows only opted-in live decoration and removes it across the last instant', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-09T21:59:59Z'));
  const { container, rerender } = render(<WinterCommunityGlass enabled={false} />);
  expect(container.firstChild).toBeNull();
  rerender(<WinterCommunityGlass enabled />);
  const panel = container.querySelector('.tc-winter-glass');
  expect(panel?.getAttribute('aria-hidden')).toBe('true');
  expect(panel?.getAttribute('data-eg-material')).toBe('frosted-glass');
  expect(panel?.querySelectorAll('.tc-winter-snow i')).toHaveLength(12);
  act(() => vi.advanceTimersByTime(1000));
  expect(container.firstChild).toBeNull();
});

it('allows managers to preview before Christmas but not after expiry', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T21:59:59Z'));
  const { container, rerender } = render(<WinterCommunityGlass enabled />);
  expect(container.firstChild).toBeNull();
  rerender(<WinterCommunityGlass enabled preview />);
  expect(container.querySelector('.tc-winter-baubles i')).not.toBeNull();
  vi.setSystemTime(new Date('2027-01-09T22:00:00Z'));
  rerender(<WinterCommunityGlass enabled preview />);
  expect(container.firstChild).toBeNull();
});

it('app chrome is seasonal by default without a community setting and expires in an open tab', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T21:59:59Z'));
  const { container } = render(<WinterAppDecor />);
  expect(container.firstChild).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  const decor = container.querySelector('.tc-app-winter');
  expect(decor?.getAttribute('aria-hidden')).toBe('true');
  expect(decor?.querySelectorAll('button, a, input')).toHaveLength(0);
  expect(decor?.querySelector('svg')?.getAttribute('focusable')).toBe('false');
  expect(decor?.querySelectorAll('.tc-app-winter-bulb')).toHaveLength(5);
  expect(decor?.querySelectorAll('.tc-app-winter-flake')).toHaveLength(10);
  vi.setSystemTime(new Date('2027-01-09T22:00:00Z'));
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(container.firstChild).toBeNull();
});
