// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useDirectionalSwipe, type SwipeDirection } from '../../src/ui/useDirectionalSwipe';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function mount(direction: SwipeDirection, { narrow = true, ignore = true } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: narrow }));
  const run = vi.fn();
  function Surface() {
    const swipe = useDirectionalSwipe(direction, run, ignore);
    return <div data-testid="surface" data-offset={swipe.offset} {...swipe.handlers}>
      <span>Words</span><button>Keep tapping</button>
    </div>;
  }
  const screen = render(<Surface />);
  const region = screen.getByTestId('surface');
  region.setPointerCapture = vi.fn(); // Synthetic events do not register an active browser pointer.
  function emit(type: string, dx: number, dy: number, extra: PointerEventInit = {}, target: HTMLElement = region) {
    fireEvent(target, new PointerEvent(type, {
      bubbles: true, isPrimary: true, pointerId: 7, pointerType: 'touch',
      clientX: 120 + dx, clientY: 120 + dy, ...extra,
    }));
  }
  return { emit, run, region, screen };
}

describe('mobile swipes', () => {
  it.each([['right', 75, 4], ['up', 2, -75], ['down', 5, 75]] as const)(
    'tracks a %s swipe and commits once on release', (direction, dx, dy) => {
      const { emit, run, region } = mount(direction);
      emit('pointerdown', 0, 0);
      emit('pointermove', dx, dy);
      expect(Number(region.dataset.offset)).toBeGreaterThan(60);
      expect(run).not.toHaveBeenCalled();
      emit('pointerup', dx, dy);
      expect(run).toHaveBeenCalledTimes(1);
      expect(region.dataset.offset).toBe('0');
    },
  );

  it('does not turn a vertical scroll into a reply when it later drifts sideways', () => {
    const { emit, run } = mount('right');
    emit('pointerdown', 0, 0);
    emit('pointermove', 3, 30);
    emit('pointermove', 120, 35);
    emit('pointerup', 120, 35);
    expect(run).not.toHaveBeenCalled();
  });

  it('cancels touches, reversals, multitouch, buttons and mouse drags', () => {
    const { emit, run, screen } = mount('right');
    emit('pointerdown', 0, 0);
    emit('pointermove', 70, 0);
    emit('pointercancel', 70, 0);
    emit('pointerup', 75, 0);
    emit('pointerdown', 0, 0);
    emit('pointermove', 70, 0);
    emit('pointerup', 20, 1);
    emit('pointerdown', 0, 0);
    emit('pointermove', 70, 0);
    emit('pointerdown', 34, 20, { isPrimary: false, pointerId: 8 });
    emit('pointerup', 90, 0);
    emit('pointerdown', 0, 0, {}, screen.getByRole('button'));
    emit('pointermove', 80, 0);
    emit('pointerup', 80, 0);
    emit('pointerdown', 0, 0, { pointerType: 'mouse' });
    emit('pointermove', 80, 0, { pointerType: 'mouse' });
    emit('pointerup', 80, 0, { pointerType: 'mouse' });
    expect(run).not.toHaveBeenCalled();
  });

  it('does not run app gestures at desktop widths', () => {
    const { emit, run } = mount('up', { narrow: false });
    emit('pointerdown', 0, 0);
    emit('pointermove', 1, -70);
    emit('pointerup', 1, -75);
    expect(run).not.toHaveBeenCalled();
  });
});
