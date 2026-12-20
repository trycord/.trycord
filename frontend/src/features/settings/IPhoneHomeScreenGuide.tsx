import { runningInNativeShell } from '../native/instanceBridge';
import { isIPhoneWebApp, useIPhoneWebApp } from '../../platform/iphoneWebApp';
import { SettingsPanel } from './SettingsSurface';

const appleGuide = 'https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26';

// Reuse the shell's explicit platform match independently of the current
// launch mode. Showing help cannot enable the Home Screen interface.
export function shouldShowIPhoneHomeScreenGuide(userAgent: string, nativeShell = false) {
  return isIPhoneWebApp({ userAgent, nativeShell, standaloneDisplay: true });
}

export function IPhoneHomeScreenGuide() {
  const installed = useIPhoneWebApp();
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (!shouldShowIPhoneHomeScreenGuide(userAgent, runningInNativeShell())) return null;
  return <SettingsPanel id="iphone-home-screen" title="iPhone Home Screen"
    description={installed ? 'You’re using the Home Screen layout.' : 'Open Trycord from your Home Screen for the iPhone layout.'}>
    {!installed ? <>
      <ol>
        <li>Open Trycord in Safari and tap Share.</li>
        <li>Choose <strong>Add to Home Screen</strong>.</li>
        <li>Leave <strong>Open as Web App</strong> on if shown, then tap Add.</li>
      </ol>
      <p className="tb-muted">Use the same Trycord account. The Home Screen app may ask you to sign in again or set up this device for encrypted chats.</p>
      <a href={appleGuide} target="_blank" rel="noopener noreferrer">Apple’s setup guide</a>
    </> : <p className="tb-muted">Open Trycord in a regular Safari tab to use the standard web layout.</p>}
  </SettingsPanel>;
}
