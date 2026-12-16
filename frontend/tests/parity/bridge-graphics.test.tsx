// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { BridgeGraphicsSelect, parseBridgeQuality, useBridgeGraphics } from '../../src/features/activities/BridgeGraphics';

afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });
function Settings() { return <BridgeGraphicsSelect {...useBridgeGraphics()}/>; }

test('fixed Medium remains the default and opting into Adaptive persists across entry points', () => {
  const initial = render(<Settings/>);
  expect((initial.getByLabelText('Graphics') as HTMLSelectElement).value).toBe('medium');
  fireEvent.change(initial.getByLabelText('Graphics'), { target: { value: 'adaptive' } });
  expect(initial.getByText('Adjusts render resolution in motion. Local to this device.')).toBeTruthy();
  initial.unmount();
  const reopened = render(<Settings/>);
  expect((reopened.getByLabelText('Graphics') as HTMLSelectElement).value).toBe('adaptive');
  reopened.unmount();
});

test('unavailable storage and invalid options fall back safely', () => {
  expect(parseBridgeQuality('__proto__')).toBe('medium');
  expect(parseBridgeQuality('ultra')).toBe('ultra');
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const result = render(<Settings/>);
  expect((result.getByLabelText('Graphics') as HTMLSelectElement).value).toBe('medium');
  fireEvent.change(result.getByLabelText('Graphics'), { target: { value: 'high' } });
  expect((result.getByLabelText('Graphics') as HTMLSelectElement).value).toBe('high');
  result.unmount();
});
