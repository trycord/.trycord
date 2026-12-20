# Trycord npm packages

The `@trycord` npm scope is the namespace for official Trycord packages. A name marked planned is reserved in this project, not published to npm. Plans do not promise a release or API.

| Package | Status | Purpose |
| --- | --- | --- |
| [`@trycord/bot`](https://www.npmjs.com/package/@trycord/bot) | Published | Bot clients, slash commands, and bot gateway events. |
| `@trycord/sdk` | Planned | Public toolkit for building and integrating Aether-powered Trycord Activities. It does not expose or distribute the Aether engine. |
| `@trycord/aether` | Planned | A separate package name for Aether. Engine distribution remains private unless a public release is approved. |
| `@trycord/client` | Planned | General Trycord API client for applications that are not bots. |
| `@trycord/types` | Planned | Shared public API and event types, if multiple packages need them. |
| `@trycord/webhooks` | Planned | Helpers for applications that receive Trycord webhooks. |
| `@trycord/cli` | Planned | Terminal tools for Trycord developers and self-hosters. |
| `@trycord/ui` | Planned | Reusable Trycord interface components for developers. |
| `@trycord/continuum` | Planned | Tools for integrating with Trycord's federation protocol. |

Publish a package only when it has a documented public API, a tested build, and a clear reason to exist independently. Keep the bot SDK separate from the Activities SDK. Do not publish empty placeholder packages.

The legacy `trycord-botjs` package is a separate npm name. Existing installations are not renamed automatically. See [the bot SDK guide](sdk.md) for the current package.
