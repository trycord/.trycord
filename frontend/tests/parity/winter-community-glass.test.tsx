// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WinterCommunityGlass } from '../../src/features/community/WinterCommunityGlass';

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
  vi.setSystemTime(new Date('2026-12-23T21:59:59Z'));
  const { container, rerender } = render(<WinterCommunityGlass enabled />);
  expect(container.firstChild).toBeNull();
  rerender(<WinterCommunityGlass enabled preview />);
  expect(container.querySelector('.tc-winter-baubles i')).not.toBeNull();
  vi.setSystemTime(new Date('2027-01-09T22:00:00Z'));
  rerender(<WinterCommunityGlass enabled preview />);
  expect(container.firstChild).toBeNull();
});
