# Scrapline sign-in boundary

With VITE_SCRAPLINE_PREVIEW=1, an unauthenticated desktop visitor following
the direct Scrapline route (or an enabled legacy Velocity route) sees a
game-owned entry and a **Sign in with Trycord** link. It navigates to the
existing first-party sign-in screen on the selected Trycord instance. It
does not ask for a password in the game or run a second login flow.

- The canonical continuation is one exact internal path, /home/scrapline.
  The shared app router handles subpath mounts such as /app. Origin,
  protocol-relative, extra-path, query, fragment and duplicate return
  values do not qualify for the Scrapline continuation.
- The existing Trycord form, login endpoint, session store, MFA, error and
  approval policies stay in place. The renewed account sees only the
  preview and Activity capabilities that its instance authorizes. Existing
  desktop capability + mobile guard surrounds both the signed-out entry
  and the signed-in game; manually requesting the login URL is not a
  mobile workaround.
- This is not a downloadable app, a hosted identity service, or external
  account linking. It does not hand browser tokens to a second origin, use
  bot tokens as player identity, or turn the preview into a global account.
  Blueprints and the current game remain local under the existing rules.

## Existing reusable boundaries

The web application uses the existing first-party App/SignIn/AuthChallenge
routes, the established account API, and a session store scoped to its
selected backend. Developer API credentials and community-scoped bot
install grants authorize those particular integrations; they are not an
end-user sign-in provider. No standards-based identity provider for a
separate game application was verified in this source review.

## Future standalone application

Choose and review a supported provider rather than inventing a game-specific
token protocol. If Trycord is intended to be the identity provider, first
design and ship a real provider boundary: separately registered clients,
explicit issuers and instance trust, exact redirect registrations, existing
login/consent/MFA, narrow scopes, short sessions and reliable revocation.
Use the external system browser and a standards-based authorization-code
flow with PKCE in native/public clients; validate issuer, audience, session
and anti-replay protections using an established library. Store application
credentials in the platform's secure facilities rather than handing around
a current Trycord web session. Do not give the standalone game chat or
community scopes by default. Self-hosted instance selection, account linkage,
data migration and preview release are separate product decisions.

Primary standards: [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html),
[OAuth for Native Apps](https://www.rfc-editor.org/rfc/rfc8252), and
[OAuth security best current practice](https://www.rfc-editor.org/rfc/rfc9700).

## Verification

Build with VITE_SCRAPLINE_PREVIEW=1 and TRYCORD_STATIC_MOUNT=/app, then run
`CHROME_BIN=/path/to/chromium node frontend/scripts/qa/scrapline-signin.cjs`
with playwright-core available. The QA uses an isolated SQLite Trycord
instance and disposable real account, verifies a failed login does not
enter the game, follows the old alias to the exact canonical game return,
and checks desktop/mobile gating and refreshing the existing session.
No disposable secrets or live instance requests are used.
