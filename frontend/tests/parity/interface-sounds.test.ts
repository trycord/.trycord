// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { interfaceSoundsEnabled, interfaceTone, setInterfaceSounds } from '../../src/platform/interfaceSounds';

afterEach(() => localStorage.clear());

it('defaults to silence and stores an explicit opt-in or opt-out', () => {
  expect(interfaceSoundsEnabled()).toBe(false);
  expect(setInterfaceSounds(true)).toBe(true);
  expect(interfaceSoundsEnabled()).toBe(true);
  expect(setInterfaceSounds(false)).toBe(true);
  expect(interfaceSoundsEnabled()).toBe(false);
});

it('ignores scripted and modified activations even with sounds enabled', () => {
  setInterfaceSounds(true);
  const root = document.createElement('main');
  const link = document.createElement('a');
  link.href = '/settings/security';
  root.appendChild(link);
  link.addEventListener('click', event => { event.preventDefault(); expect(interfaceTone(event, root)).toBeNull(); });
  link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  expect(interfaceTone({ isTrusted: true, ctrlKey: true, button: 0, target: link } as unknown as MouseEvent, root)).toBeNull();
});
