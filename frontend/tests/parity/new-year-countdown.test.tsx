// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewYearCountdown } from '../../src/features/appearance/NewYearCountdown';

afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('New Year countdown', () => {
  it('counts down, celebrates at midnight and hides after New Year’s Day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T23:59:58+02:00'));
    render(<NewYearCountdown />);
    expect(screen.getByRole('timer').textContent).toContain('02Seconds');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('timer').textContent).toContain('01Seconds');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('timer')).toBeNull();
    expect(document.querySelectorAll('.tc-new-year-fireworks i')).toHaveLength(3);
    expect(screen.getByText('Happy New Year!')).toBeTruthy();
    act(() => {
      vi.setSystemTime(new Date('2027-01-02T00:00:00+02:00'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.queryByText('Happy New Year!')).toBeNull();
  });
  it('resynchronizes an inactive tab and releases timers on unmount', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T22:00:00+02:00'));
    const { unmount } = render(<NewYearCountdown />);
    act(() => {
      vi.setSystemTime(new Date('2026-12-31T23:30:25+02:00'));
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(screen.getByRole('timer').textContent).toContain('29Minutes35Seconds');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
