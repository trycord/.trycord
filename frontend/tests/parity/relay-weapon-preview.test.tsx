// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const draw = vi.hoisted(() => vi.fn());
vi.mock('../../src/features/activities/relayWeaponPreviewRenderer', () => ({ drawRelayWeaponPreview: draw }));

import RelayTaggerPicker from '../../src/features/activities/RelayTaggerPicker';

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); draw.mockClear();
});

it('draws the selected model, supports keyboard rotation, and resets without changing loadout stats', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { width: 400, height: 190, x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 190, toJSON: () => ({}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
  const onChange = vi.fn();
  const view = render(<RelayTaggerPicker value="carbine" onChange={onChange} />);
  const picture = view.getByRole('img', { name: /interactive 3D preview/ });
  await waitFor(() => expect(draw.mock.lastCall?.slice(1)).toEqual(['carbine', 400, 190, { yaw: -.45, pitch: .16 }, false]));
  fireEvent.keyDown(picture, { key: 'ArrowRight' });
  await waitFor(() => expect(draw.mock.lastCall?.[4].yaw).toBeCloseTo(-.3));
  fireEvent.keyDown(picture, { key: 'ArrowUp' });
  await waitFor(() => expect(draw.mock.lastCall?.[4].pitch).toBeCloseTo(.03));
  fireEvent.click(view.getByRole('button', { name: 'Reset view' }));
  await waitFor(() => expect(draw.mock.lastCall?.[4]).toEqual({ yaw: -.45, pitch: .16 }));
  expect(view.getByText('Bolt diameter')).toBeTruthy();
  view.rerender(<RelayTaggerPicker value="carbine" onChange={onChange} projectiles={false} />);
  expect(view.getByText('Aim tolerance')).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();
  view.rerender(<RelayTaggerPicker value="carbine" onChange={onChange} useStats={false} frost />);
  await waitFor(() => expect(draw.mock.lastCall?.[5]).toBe(true));
  expect(view.queryByText('Aim tolerance')).toBeNull();
});

it('keeps the existing loadout selector usable when canvas is not supported', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { width: 300, height: 130, x: 0, y: 0, left: 0, top: 0, right: 300, bottom: 130, toJSON: () => ({}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const onChange = vi.fn();
  const view = render(<RelayTaggerPicker value="carbine" onChange={onChange} />);
  expect((await view.findByRole('status')).textContent).toMatch(/couldn’t display the preview/);
  const select = view.getByRole('combobox', { name: 'Weapon' }) as HTMLSelectElement;
  const next = Array.from(select.options).find(option => option.value !== 'carbine');
  expect(next).toBeTruthy();
  fireEvent.change(select, { target: { value: next?.value } });
  expect(onChange).toHaveBeenCalledWith(next?.value);
});
