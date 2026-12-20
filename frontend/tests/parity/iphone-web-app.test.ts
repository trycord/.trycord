import { describe,expect,it } from 'vitest';
import { isIPhoneWebApp } from '../../src/platform/iphoneWebApp';

const iPhone='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const iPad='Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const desktop='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe('iPhone Home Screen presentation',()=>{
  it('accepts standard display mode and the legacy Apple property independently',()=>{
    expect(isIPhoneWebApp({userAgent:iPhone,standaloneDisplay:true})).toBe(true);
    expect(isIPhoneWebApp({userAgent:iPhone,appleStandalone:true})).toBe(true);
  });
  it('leaves ordinary Safari and a bookmark opened back in the browser unchanged',()=>{
    expect(isIPhoneWebApp({userAgent:iPhone})).toBe(false);
    expect(isIPhoneWebApp({userAgent:iPhone,standaloneDisplay:false,appleStandalone:false})).toBe(false);
  });
  it('does not style iPad (including desktop-class UA), desktop, Android or native shells',()=>{
    for(const userAgent of [iPad,desktop,'Mozilla/5.0 (Linux; Android 15) Mobile/123','iPhone','']) {
      expect(isIPhoneWebApp({userAgent,standaloneDisplay:true,appleStandalone:true})).toBe(false);
    }
    expect(isIPhoneWebApp({userAgent:iPhone,standaloneDisplay:true,nativeShell:true})).toBe(false);
  });
});
