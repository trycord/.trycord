# Trycord iPhone Home Screen presentation

A Home Screen launch on iPhone opts into a distinct header, navigation dock
and workspace framing using Trycord's existing appearance tokens. The dock
and Atlas keep the established destinations and interactions. This is a
presentation branch, not a second application, route table, or backend. It
does not alter auth, persistent browser install metadata, browser-sync
behavior, Push API permission, or data sent by Trycord.

## Platform decisions

- [WebKit’s Safari 26 release notes](https://webkit.org/blog/17333/#every-site-can-be-a-web-app-on-ios-and-ipados)
  document that adding to Home Screen defaults to opening as a web app on
  iOS 26, regardless of site metadata. A person can turn **Open as Web App**
  off at installation and get a browser bookmark. Follow [Apple's install
  steps](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26);
  hostname, route, viewport width, or presence of a manifest alone never
  opts a session into the new view.
- Use standalone display mode or the explicit Apple standalone property
  only for a recognized iPhone (not a tablet-width/desktop-mode heuristic).
  Desktop-class user agent without an explicit iPhone identification takes
  the normal view. A native wrapper is not a Home Screen install.
- Apply Apple's [tab bar](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
  and [material hierarchy](https://developer.apple.com/design/human-interface-guidelines/materials)
  to Trycord's own chrome, not to the underlying chat. The gradient and
  accent treatments respect existing high contrast and solid panel
  settings, with no new motion and no claim of native Liquid Glass.
- The existing [safe-area strategy](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)
  keeps viewport-fit=cover and inset-aware top, bottom and side padding.
  The short-viewport composer rule is preserved. No new VisualViewport
  height override is added; [WebKit issue 336511](https://bugs.webkit.org/show_bug.cgi?id=336511)
  reports that it may not shrink with the software keyboard in installed
  landscape on iOS 27.3. Test the actual supported devices before adding
  viewport-specific adjustments.
- [WebKit's Safari 17.2 notes](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)
  explain that a Home Screen installation may copy cookies but not other
  local storage. Trycord uses browser-local bearer sessions and device
  state, so a first installation might require another sign-in or device
  enrollment. This does not attempt to sync tokens or keys across stores.
- [Web Push from iOS 16.4](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
  requires a Home Screen web app and an explicit user interaction before
  prompting. It is an independent capability, not a side effect of this
  shell. Never prompt simply because the presentation changed.

## Test status

On Trycord 5ffd3c5, the production build and three selector tests passed.
A local Chromium fixture mounted the actual built app with synthetic
per-context sessions and a mocked backend. It verified both selection
signals, switching by media event, regular browsing and installed iPad /
Android / desktop staying unchanged, authenticated requests to the same
fixture origin, and the same Atlas and DM route from the installed shell.
The screenshots depict that responsive Chromium rehearsal, not Safari or an
installed iPhone capture.

Before release, verify Safari's Add to Home Screen and the bookmark toggle
on a physical iPhone, then reopen, check a real login and encrypted-device
status, test keyboard height including portrait-to-landscape rotation and
back, home indicator and island insets, dynamic type, light/dark and
contrast, links in/out of scope, and any separate opt-in push workflow.

### Installed navigation refinement

The same five destinations remain available in landscape, including on iPhone
viewports wider than Trycord's regular compact breakpoint. The dock uses
horizontal icon labels to preserve vertical space when the landscape screen
is short. The active destination stays distinguishable from inactive items;
opening Atlas temporarily highlights its sheet control instead of presenting
two active items. Atlas community previews have an explicit Back control
inside the sheet and restore focus to the originating rail control.

This affects shell navigation only. An individual screen can still choose
its own responsive content layout. The landscape fixture checks clipping and
layout using a 956 × 440 CSS-pixel Chromium viewport; it is not evidence for
real nonzero safe-area insets, rotate/reflow timing, gestures, or software
keyboard behavior on iPhone.
