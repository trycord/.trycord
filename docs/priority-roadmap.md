# Trycord priorities

| Priority | Release goal |
| --- | --- |
| P0 | A safe deploy and rollback, authentication, sessions, permissions, encryption and message delivery. |
| P1 | A working, permission-checked admin route for each configurable feature, with typed settings, clear defaults and persistence. |
| P2 | Drafts, replies, reconnect, attachments, search and unread state. |
| P3 | DM calls, real network traversal, screen share, HD controls and bandwidth limits. |
| P4 | Roles, tickets, appeals, AutoMod and audit history. |
| P5 | Self-hosting, portable templates, backups, restore rehearsal and documentation. |
| P6 | Atlas, accessibility, mobile layouts, profiles and themes. |
| P7 | Activities and Relay, starting with browser-side solo practice. |
| P8 | Native secure storage, notifications, signed updates and device verification. |
| P9 | Bot portal, scoped API, gateway, SDK and installation links. |
| P10 | Continuum Mirror: cross-instance permissions, event sync, revocation and recovery. |

## P0 status on 14 December

The RC8 website is serving the expected frontend commit and release notes.
The official primary API returned HTTP 530 (Cloudflare 1033). The backup
answered HTTP 200 on RC2. The operator owns the primary-host recovery.
A working web deployment and previous SQLite/MariaDB restore rehearsals do
not establish readiness of the production backend. No stable release or
backend restart is part of these development changes.

## P7: Activities

The instance administrator can enable Sketch Together and Relay Practice
independently in Configuration Centre → Activities. Both default to off.
The authenticated activities listing does not probe media providers.
Relay Practice loads its renderer only after selection and processes rendering,
input and the solo round entirely on the player device. It does not record
or upload scores and it does not offer a multiplayer match.

Versus design: 1v1 through 5v5; the host selects equal team sizes within an
instance maximum, and that size is fixed when the round begins. Shared
multiplayer must validate membership and score on a small authoritative
match server; clients render and handle local input. A solo controls/play
test is not multiplayer verification. Do not expose a versus switch until
there is an implemented match flow behind it.
