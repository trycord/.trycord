# Trycord iPhone Home Screen release checklist

This is a presentation mode for the existing Trycord frontend. It must not
change feature permissions, API routes, service worker scope, or how tokens and
encrypted-device keys are stored. No user agent information leaves the browser.

## Target checkouts

- Regular Safari tab and Safari bookmark launched with Open as Web App off:
  regular Trycord.
- Home Screen app on iPhone: its own dock, navigation, Inbox, conversation,
  Communities and Settings presentation. Existing capabilities and deep links.
- iPad in both launch modes (including desktop-class user agent), Android
  standalone, desktop and native wrapper: existing presentation unchanged.

## Physical test before default rollout

1. On a notch/Dynamic Island phone, install using Safari's Share menu. Choose
   Open as Web App, launch the icon, background, and reopen. Repeat with Open as
   Web App off. Verify no reload loop and no forced install prompt.
2. Sign in with a test account from the Home Screen, check encrypted device
   enrollment, send and receive a DM and a channel message, and sign out. Verify
   no requirement to copy a Safari session token or device key. The Home Screen
   app may have its own browser-local state.
3. At both text-size extremes, open an existing message, reply, use emoji and
   attachment controls, and drag the keyboard toward dismissal. Rotate with
   keyboard closed and open, including a wide landscape phone. Any inactive
   toolbar must not trap focus; reachable composer and back actions are required.
4. Exercise each visible dock destination, community/channel links, back/forward,
   unread indicators, pinned and thread views, Marketplace, Activities (if
   enabled), Settings, admin and capability-restricted states. Compare to the
   desktop action, including failed saves and permission feedback.
5. Check safe areas, scroll restoration, reloads from deep links, offline and
   reconnection, reduced-motion and solid surfaces, VoiceOver order and labels.
   Test in-scope URLs and links intentionally meant to leave the app.
6. Only with the independent push and call backend enabled on a test instance,
   enable notifications by an explicit tap, lock the phone and verify a generic
   private DM/friend-request notice, deep link, and opt-out. Verify an accepted
   one-to-one call with real microphone permissions and audio routing.

Chromium responsive tests confirm the routed UI and layout, not physical iOS,
the installed WebKit keyboard or delivery to the phone.

## Candidate overview

- Navigation: the installed shell keeps the same five destinations and an
  independent Atlas sheet, including a wide landscape arrangement.
- Messages: Inbox, search, unread state, conversation, history and composer use
  the current messaging services and confirmation behavior.
- Communities: directory, overview, channel selection, collapsed categories and
  member/manager distinctions use the existing permission checks.
- Settings: installed-specific grouping and form styles do not substitute for
  existing persisted settings; the iPhone installation guide is informational.
- No separate web origin, E2EE storage migration, call backend rollout,
  notification transport change, analytics, or Pi restart in this candidate.
