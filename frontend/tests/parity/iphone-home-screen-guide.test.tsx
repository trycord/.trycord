// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { IPhoneHomeScreenGuide } from '../../src/features/settings/IPhoneHomeScreenGuide';

const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

function setDevice(userAgent: string, standalone = false) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media, matches: standalone && media === '(display-mode: standalone)',
    addEventListener() {}, removeEventListener() {},
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('offers explicit iPhone installation steps without trying to install or asking for push', () => {
  setDevice(phone);
  const view = render(<IPhoneHomeScreenGuide />);
  expect(view.getByText('Add to Home Screen')).toBeTruthy();
  expect(view.getByText('Open as Web App')).toBeTruthy();
  expect(view.getByText(/may ask you to sign in again/)).toBeTruthy();
  expect(view.getByRole('link',{name:'Apple’s setup guide'}).getAttribute('href')).toContain('support.apple.com');
  expect(view.queryByRole('button')).toBeNull();
});

it('describes the installed experience without showing install steps again', () => {
  setDevice(phone, true);
  const view = render(<IPhoneHomeScreenGuide />);
  expect(view.getByText('You’re using the Home Screen layout.')).toBeTruthy();
  expect(view.queryByText('Add to Home Screen')).toBeNull();
});

it('leaves iPad and desktop Appearance untouched', () => {
  setDevice(phone.replace(/iPhone/g,'iPad'));
  const view = render(<IPhoneHomeScreenGuide />);
  expect(view.container.innerHTML).toBe('');
  setDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', true);
  view.rerender(<IPhoneHomeScreenGuide />);
  expect(view.container.innerHTML).toBe('');
});
