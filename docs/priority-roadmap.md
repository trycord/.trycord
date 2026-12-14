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

The instance administrator can enable Sketch Together, Relay Practice and
Relay Versus independently in Configuration Centre → Activities. All default
to off. The authenticated activity listing does not probe media providers.

- **Solo:** Relay Practice loads a small 3D renderer on demand, runs its
  target drill entirely on the player device, and does not upload scores.
- **Versus:** 1v1 through 5v5; hosts choose equal teams within the instance
  limit, and the server locks the setup before starting. Team Tag sends
  inputs and snapshots via the existing authenticated gateway while the
  browser draws the first-person scene. The server owns position, collision,
  tagging, respawns, scoring, and round completion.

Both modes share three arenas: **Ember Yard** (a freight terminal with real
container rows and loading bays), **Switchback** (an underground maintenance
plant with alternated service gates), and **Signal Ring** (a relay lab with a
central core and perimeter corridors). Each has dedicated landmarks, signage,
and route markings backed by the same browser and server collision layout. Solo players choose before starting. Versus hosts
select the map before locking teams; the server validates and fixes that map
for everyone in the match. The minimap shows layout and your own heading only.

Relay Practice can toggle Enhanced physics before starting; both solo modes
run without server game-state traffic. In Versus, Configuration Centre →
Activities → Relay Versus physics defaults to **Auto**: it uses the smaller
known host/container memory ceiling and enables Enhanced at 4 GiB or more.
Choose **Lightweight** to force classic movement or **Enhanced** to override
the memory check. The equivalent deployment setting is
`TRYCORD_RELAY_PHYSICS=auto|lightweight|enhanced`. Changes apply only to new
matches. Enhanced adds acceleration, floor friction, air steering, gravity,
jumping (J), vertical aim, and wall sliding. The server owns Versus motion
and scoring. At most eight enhanced matches can run at once, within the
existing combined cap. Memory is an eligibility rule, not a capacity benchmark.

Five original low-poly tagger silhouettes are available in either mode.
The choice is local and cosmetic: it never changes cooldown, range, or
scoring. Versus uses team-specific player models; Practice keeps the drones.
Higher-detail graphics are deferred; any future graphics tier should run on
the player device independently from the server's movement mode.

Relay Practice and private Versus default to the voice channel’s activity
viewport, preserving the Trycord shell and existing voice connection. The
Activities lobby can still pop either one out separately, with a new-tab
fallback if blocked. Private entry always rechecks channel access.

Relay’s shared game viewport keeps Play, Loadout, Settings and How to Play
on the rendered scene, not in application chrome. Escape (or touch Menu)
opens a local pause overlay and releases pointer lock; server simulation and
other players continue. Loadout, graphics, and preferences are hidden
during play. Graphics, pointer capture, minimap visibility, stronger HUD
contrast and reduced visual motion are local preferences. Relay also has
synthesized game sounds with a separate mute and volume; audio unlocks
only after Play or an explicit sound preview. Touch players get direction
buttons, drag aim and Tag in landscape (plus Jump with Enhanced physics);
orientation lock depends on the browser.

Enable **Relay Quick Play** separately in the Activities configuration
(`TRYCORD_RELAY_QUICK_PLAY_ENABLED=on`). It is off by default. From Home or
Activities, players can explicitly queue for anonymous same-instance 1v1.
Quick Play respects blocks, does not expose the other account's ID in game
frames, and never opens a voice connection. The queue is capped at 64;
inactive seats expire. Matches still use the existing bounded simulation
and are not federated.

Relay Capture and additional modes are coming soon. This is a local preview,
not a hosted rollout; it uses one API process and has no ranked ladder
or cross-instance lobbies. Full 5v5 capacity is
exercised at the lobby/API level; the playable network proof is 1v1 in two
local desktop Chromium sessions.
