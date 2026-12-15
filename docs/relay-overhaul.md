# Relay overhaul verification

This change updates Relay inside the existing Trycord Activities viewport. It does
not change server simulation, collision rectangles, hitboxes, session authority,
permission checks, routes, or snapshot protocol. Graphics are rendered entirely
on the client. A Canvas 2D perspective renderer is still used; this is not a
claim that Relay has migrated to WebGL or WebGPU.

## Baseline and scope

| Area | RC9 baseline | This pass |
| --- | --- | --- |
| Arenas | Three shared two-dimensional collision plans with projected box geometry | Freight gantries outside the playable footprint, readable industrial modules, ceiling fixtures, wall trim and floor guidance without new cover |
| Visuals | Per-face fills followed by a separate fog draw | View frustum rejection before painting, a bounded colour cache, directional face tones, tinted depth, and five local resolution/detail presets |
| Models | Existing close/low-detail procedural robots and flat taggers | Connected mechanical leg and arm poses, five fictional tagger silhouettes with robot hands, training drones inside the existing hit radius |
| Multiplayer | Bounded authoritative match, input and room lifecycle; interpolated client positions | Same protocol and game rules, facing interpolation, rendering suppressed while document is hidden |
| Feedback | Master volume, short local cues, score and timer | Real four-bus mix, optional music and ambience, positional non-hit reactions from known gameplay positions; Practice hit marker |
| Interface | Internal menu, settings and old HUD | Clearer internal menu, labelled timed HUD, explicit multiplayer pause behaviour, map drawn from the actual collision plan |
| Administration | Activities in their own catalogue area | One operator-facing Features and availability area; old backend catalogue and editor bookmarks remain compatible |

The current game does not support traversal onto elevated geometry. Adding
walkable ramps or multiple floors requires an authoritative collision and spawn
design change, not decoration. There's no texture atlas, hardware 3D renderer,
advanced dynamic shadows, controller integration, server lag compensation,
skeletal asset pipeline, or complete loadout/reload simulation in this pass.
At this earlier checkpoint the models were cosmetic; the loadout section below supersedes that. No unrelated Trycord voice changes.

## Reproducing checks

- Build the production web client with `npm run build` in `frontend`.
- Run `npm run test:parity` in `frontend`.
- Run the Relay unit, lobby, Quick Play, readiness, settings and status suites
  using Node’s test runner from `backend`.
- Run `frontend/scripts/qa/relay-practice.cjs` and
  `frontend/scripts/qa/relay-versus.cjs` with `playwright-core` on `NODE_PATH`
  and a compatible Chromium executable in `CHROME_BIN`. Each uses a disposable
  instance. Set `RELAY_ART` and `RELAY_DETAIL` to capture actual game frames.
- In Instance Admin → Configuration Centre → Features and availability, change
  an activity switch and click its Save button. Practice and Versus appear only
  in an eligible voice channel; Quick Play is an instance-level opt-in. Voice
  availability and channel permissions still apply to private activities.
- For a renderer comparison, use a 640×360 canvas, Medium (the old Balanced
  preset), same spawn and a fixed yaw sweep. Record synchronous render duration
  and Canvas fill calls after the first 60 frames. This is a relative cost test,
  not a target FPS or hardware benchmark. The server baseline remains unchanged
  by the client-only presentation; bytes on the wire vary with roster IDs,
  state and transport framing.

## Local comparison

Headless Chromium, Medium, 120 sampled frames per map following 60 warm-up
frames, with the same yaw sweep:

| Map | Mean Canvas fills per frame, before → after | Median synchronous render, before → after |
| --- | ---: | ---: |
| Ember Yard | 798 → 394 | 1.4 → 0.8 ms |
| Switchback | 1,001 → 467 | 1.3 → 0.7 ms |
| Signal Ring | 882 → 429 | 1.6 → 0.8 ms |

This comparison does not measure isolated GPU time or device FPS. A disposable
10-player backend baseline measured an average 1,582 bytes per JSON snapshot
before transport framing. Server source and snapshot format did not change.
The two-client browser checks covered a shared tag and score, local pause while
the peer’s clock advances, and server-owned jumps in Enhanced mode. Device
Safari, controller play, public-network jitter and full WAN voice were not tested.

## Next pass: elevated Signal Ring

Private Signal Ring matches can opt into a raised service deck with two walkable
ramps. The same shared height profile drives the browser geometry and the
authoritative server's movement and terrain visibility. Its steep sides cannot
be climbed from floor level, and the player falls when leaving the edge. This
is a raised solid surface, not a second overlapping floor. Lightweight matches
and Quick Play stay flat. Enhanced solo practice can preview the raised map.

The instance setting **Relay elevated arenas** is off by default
(`TRYCORD_RELAY_ELEVATED_ARENAS=false`). It is listed under Features and
availability. Private matches require Enhanced physics and updated clients in
both teams. If a lobby includes an older client, the server starts the flat
variant. The server validates movement independently; clients don't send height.
The setting affects new matches only.

The local interface also includes persistent HUD scale, HUD opacity, and
crosshair shape/colour; the lobby distinguishes actual hosted, filled, locked,
and active states. First-person tagger sway is purely cosmetic and is disabled
with reduced motion. Further work includes overlapping floors, larger map
reworks, controller bindings, asset/texture acceleration, and network quality
tests on physical devices.

## Fullscreen, touch and device-only effects

**Fullscreen** appears in Relay's main and pause menus; browsers without element
fullscreen use a viewport-sized in-app layer instead. This fallback does not
hide Safari's browser chrome. Exit returns to the same activity. Selection,
callout menus and drag previews are suppressed inside the game only.

On touch devices, a short tap fires while a drag aims. Tap-to-fire can be turned
off under Controls. Optional Practice aim assist slows touch rotation near a
visible target without snapping, changing the hit radius, or applying anything
to multiplayer. **Fire** remains available as a dedicated touch button.

Ember Yard freight fixtures, Switchback conduit architecture and Signal Ring
telemetry structures remain decorative, outside gameplay collision. Equipment
models and firing/confirmed Practice-hit particles are rendered locally. Effects
use a fixed, preset-limited number of drawing operations, add no network events,
and respect reduced motion. A real iPhone Safari run is still needed to confirm
hardware-specific fullscreen, capture and callout behaviour.

## Distinct weapon stats

Practice and updated multiplayer matches use the same weapon range and cycle
table. Close-range weapons trade range for recovery time or a wider tolerance;
the Beacon prism reaches farther but has the tightest tolerance and longest
recovery. Some Practice targets are deliberately out of range from spawn.

The server validates the equipped choice, applies its range and aim tolerance,
and owns the shot cooldown. Switching weapons does not reset a pending
cooldown; clients never submit damage, range, or hit results. Instance Admin
can turn **Relay weapon stats** off for new multiplayer matches
(`TRYCORD_RELAY_LOADOUT_STATS=false`). Older backends continue to use shared
stats. The menu shows which mode is active.

## 3D loadout inspection

Each weapon is an original low-poly mesh. The loadout and first-person view
project the same mesh on the player’s device: the loadout lets the player
rotate it with touch, mouse, buttons, or arrow keys and reset with Home.
The first-person pose is cached and only its sway/recoil transforms change
each frame. There is no model download, server rendering, or multiplayer state
for the inspection camera. Weapon stats and permissions are independent of the
model presentation.

## Match lifecycle and optional training opponent

Practice and multiplayer now show a dedicated results screen with the actual
round score and remaining time. Practice can restart locally; multiplayer
leaves through its existing lobby or Quick Play flow. A dropped connection
does not pretend to be a completed match.

Only the scoped, authenticated Relay input lane has a dedicated rate budget.
Watch, leave, chat and other gateway routes retain their existing budgets.
The client treats a new socket as reconnecting until it receives a scoped
match snapshot. Retries are bounded and the player can retry manually.
Weapon selections and movement remain authoritative. Input response time
represents send to observation of the server applying that input; it includes
the server tick and is not raw network ping.

Quick Play can offer a labeled training bot if its operator enables the
fallback and the queue has found no eligible person after 12 seconds.
Human matches take precedence. The server simulates the bot through the same
input, collision and scoring rules, caps bot sessions, and does not keep
the bot shooting after the human connection is lost. No external service,
generative AI, artificial profile, or fake participant is used.

### Remaining brief

| Item | Status |
| --- | --- |
| Embedded game art, local performance tiers, audio, HUD, touch and loadout | Implemented and covered locally; hardware Safari and real device matrix still pending |
| Prediction, server reconciliation and selective snapshots | Bounded Lightweight camera prediction respects wall margins; rejoin waits for a new snapshot. Enhanced prediction, command replay, deltas and lag compensation remain. |
| Multi-level traversal | Raised Signal Ring deck is available; overlapping floors and redesigned vertical arenas remain |
| Interface depth | Results and a measured connection readout are now wired; more game modes, objective UI and deeper accessibility/controller options remain |
| Graphics engine and distribution | Current software polygon renderer remains; hardware 3D migration, texture pipeline, and GPU-specific profiling remain |
| Release | Held for review; do not infer rollout from a local build |

### First-person art refinement

Each loadout has its own camera framing, posed robot hands, and visible emitter
anchor. The inspection camera remains independent. Decorative firing particles
start at the projected emitter position; the actual hit ray remains authoritative
and does not use a model's visual emitter position. Mesh and hand poses are
cached locally and do not send any new graphics data to the server.

### Robot locomotion

Remote rigs now animate from their interpolated travel rather than from their
heading alone. The legs alternate planted and raised steps, following sideways
and backward movement as well as forward travel. Airborne legs tuck; landing
compresses the stance briefly. Steps and landings can be heard from nearby
players; the nearest cue wins when several footsteps occur in one frame,
keeping the audio workload bounded. Both detail tiers use the same poses.
Reduced motion keeps the neutral pose. Respawns and large corrections reset the
animation instead of playing a step across the map.

This is procedural animation in the existing browser renderer. There are no
new multiplayer fields, changes to collision or hitboxes, or added server work.
Additional movement modes, equipment-specific animation
states and a skeletal asset pipeline are not part of this batch.

### Mixed-version rehearsal

With the new client serving from its production build, point
`RELAY_LEGACY_CHECKOUT` at a local checkout of the older Trycord server when
running the Practice and Versus browser checks above. The known comparison is
product `87cb9844` (1.0.0-rc12) and the older backend in `3e0ff1f3`. Private
Practice works embedded, in a popout, and on its direct channel route.
Two local browser sessions stayed in an Enhanced match past the earlier
rate-limit window and recovered after one disconnected. The older match used
shared stats, flat terrain and no new acknowledgement or bot data. This did not
test the live host or establish physical iOS support.

### Two-client frame and gateway profile

Build the web client. From the repository root, with the same `NODE_PATH` and
`CHROME_BIN` as the browser checks, run:

```sh
QA_PORT=10205 RELAY_PROFILE=1 RELAY_PHYSICS=enhanced node frontend/scripts/qa/relay-versus.cjs
```

The check starts disposable SQLite, joins two authenticated Chromium sessions
to the same Enhanced Signal Ring match, and samples the visible game from the
same standing position. It alternates Medium (Balanced) and Low (Performance)
after warming each tier; the second player keeps the default graphics settings.
Each window measures the elapsed time between game paints and the synchronous
callback that drew the canvas, not GPU/compositor time. The gateway counts only
serialized Relay input and state payloads, excluding WebSocket framing, TLS,
compression and unrelated application events. These are local two-player
reference points, not a live-server bandwidth bill or an FPS guarantee on
phones, different browsers, larger lobbies or dense moving scenes.

Baseline: Chromium 159 headless, Linux x64, 1440 × 900 viewport, two 4.5-second
samples per preset, about 266–269 draws per sample:

| Preset | Canvas pixels | Median draw callback | p95 draw callback | Median / p95 draw interval |
| --- | ---: | ---: | ---: | ---: |
| Medium | 230,500 | 1.6 ms | 2.2–2.3 ms | 16.7 / 16.7–16.8 ms |
| Low (Performance) | 129,750 | 1.3 ms | 1.8–1.9 ms | 16.7 / 16.8 ms |

Per client, both presets received about 16.2–16.6 snapshots/s (about
1,142–1,143 bytes each, 18.5–19.0 kB/s) and sent about 11.75 inputs/s
(198–214 bytes each, 2.3–2.5 kB/s). The two presets did not meaningfully
change multiplayer traffic. Low reduces the canvas pixel budget by 44%;
at this vantage point the synchronous draw callback was about 19% shorter,
but the browser frame interval did not change.

An exact-pose arena projection cache was tried locally. It did not improve
Medium's repeated median (still 1.6 ms); Low stayed within 1.3–1.4 ms.
It was discarded rather than retaining complexity for an unmeasurable gain.
Next performance gate: repeat from active scenes with a larger roster and on
an actual mobile browser before deciding where to optimise.

### Full-lobby check

Use the same profiling command with `RELAY_TEAM_SIZE=5`. The test opens ten
separately authenticated Chromium contexts, joins and locks two full teams
through the game UI, confirms the shared arena and roster on every client,
and samples two perspectives. It then moves a second player, verifies the
first received that authoritative position, drops the first browser's
socket and waits for all ten clients to receive newer in-match snapshots.
The reconnected browser must also receive a fresh input acknowledgement.

In two local Enhanced Signal Ring runs, every seat entered and the interrupted
client recovered without ending the match. Serialized state payloads measured
about 2.2 kB per update and ~36 kB/s per client; the two graphics presets used
the same payload format. All ten canvases and the server were on one host, so
draw timing in this fixture is a contention result, not a single-device FPS
measurement or a production load test.

## Depth-buffered renderer

Practice and the shared multiplayer game viewport now try WebGL 2 for arenas,
actors, and the first-person hand and equipment meshes. The browser uploads
arena geometry once per map and streams the visible actor geometry. Terrain,
animated meshes, world sign lettering, lighting and fog go through the depth
buffer; the first-person rig has its own depth pass to avoid clipping through
the world. The existing interaction canvas composites the result and still
draws the minimap and lightweight HUD effects. The separate Loadout turntable
remains on its previous renderer.

All five graphics presets retain the same resolution budgets and map
geometry. Simulation, hit detection, permissions, the network protocol and
voice are unchanged. Browsers without WebGL 2, or a session that loses its
graphics context, use the existing Canvas renderer without leaving the round.
Reopening the activity attempts WebGL again. Closing the activity frees its
graphics resources.

Browser verification on a disposable instance:
`RELAY_RENDERER=webgl2 RELAY_CONTEXT_LOSS=1 node frontend/scripts/qa/relay-practice.cjs`,
`RELAY_RENDERER=canvas2d node frontend/scripts/qa/relay-practice.cjs`, and
`RELAY_RENDERER=webgl2 RELAY_ELEVATED=1 node frontend/scripts/qa/relay-versus.cjs`.
The WebGL fixture uses Chromium's software rasterizer to exercise the GPU
pipeline deterministically; it is not a GPU performance benchmark. Native
hardware, Safari and browser variance need separate checks.

## Meridian Array and energy bolts

Meridian Array adds a 1120×664 arena (about 2.4× the original footprint)
with separate traversal bands, covered spawn wings and eight Practice drones.
The host's map picker reads the backend's advertised map IDs, so a newer UI
does not offer the new multiplayer map on an older backend. Practice remains
local. Walls use the same coordinates on the server and in the renderer.

Enhanced physics now uses Space for jump. F, Enter, click or the touch Fire
button launches a bolt. Lightweight mode still has no vertical movement.
Server-owned energy bolts take time to travel, advance against swept cover
and target bounds, and stop on the earliest hit. Receivers see bounded active
bolts and newer clients also get short-lived impact events. Practice uses the
same collision helper; old clients still receive the scores they understand.

WebGL draws emissive projectile meshes with the arena depth buffer and renders
the new surface materials locally. The five redesigned fictional equipment rigs
share their geometry with Loadout previews. Launch, impact, passing bolt,
footsteps and landing have original short sampled effects with the existing
volume and spatial mixes; no streams or sound files are sent in the game
protocol. The server still owns scores, mobility and match state.

For an integrated proof, run `RELAY_LARGE=1 RELAY_RENDERER=webgl2 node
frontend/scripts/qa/relay-versus.cjs` to enter Meridian Array in two separate
browser sessions and assert a travelling snapshot. Also run the Practice
browser fixture, including its non-WebGL fallback.

## Private-lobby training bots

Instance Admin → Features and availability → **Relay private lobby bots**
allows hosts to pick **Fill with bots and lock** instead of waiting for two
full teams. The setting is off by default and separate from the Quick Play
opponent fallback. Players who join before the lobby is locked keep their
seats. Empty seats are labeled **Training bot** and become match-local actors
when the host starts. Unlocking releases the reserved seats for people.

Bots use the ordinary server movement, energy bolts, cover and scoring. They
are not accounts, cannot join voice, and cannot be controlled through the
gateway. Private lobbies support one human and up to nine bots subject to the
instance team limit. Each API process caps bot matches at four and active bot
seats at eighteen, across private matches and Quick Play. Planning is bounded
and paused without a human viewer. The normal lobby and no-bot path are
unchanged. Turning the setting off prevents starting new bot-filled lobbies;
existing matches can finish.

Browser check: `RELAY_PRIVATE_BOTS=1 RELAY_RENDERER=webgl2 node
frontend/scripts/qa/relay-versus.cjs` opens a private 5v5, checks nine labeled
training seats, and waits for server-owned movement and scoring.

## Game entry and menu boundaries

Relay has one game viewport menu. Voice channels and the standalone Activities
tab expose one **Open Relay** entry; Practice, Private Lobbies, bot fill,
Quick Play, Loadout, Settings and help are destinations *inside* Relay, not
competing Trycord dialogs. Match results return to their in-game room or queue.
Leaving a Quick Play panel uses its existing leave action. Legacy Practice,
Versus and Quick Play URLs open the corresponding screen in the same viewport.
Home is for conversations; it does not fetch activity availability or launch
Relay. The dedicated Activities destination is available in the desktop rail
and mobile Atlas. Voice permissions and instance feature flags still apply.

### Ember Foundry texture and feedback pass (RC13)

Relay draws original pixel materials for chipped steel, aggregate concrete,
alloy and floor tread using one 64-pixel WebGL texture array. World-anchored
mapping and mipmaps retain crisp texels close up without imposing screen noise
at range. Potato and Canvas fallback keep the same map geometry with simpler
surfaces. Marks and sparks are bounded local effects of existing authoritative
cover impacts; they do not add server render work or gameplay packets.

The HUD shows the actual one-hit integrity state and recharge, not a fictional
health bar or magazine. Versus and Quick Play send the viewer only their own
recharge; older instances display no guessed charge. Practice reads its local
cooldown. No balance or spawning changes.

### Art and interaction references

| Reference | What Relay should borrow | What stays out |
| --- | --- | --- |
| [Poxel.io official gameplay](https://www.youtube.com/watch?v=gnHtAXm_ssk) | Put detail into the first-person silhouette and team targets, but keep the arena legible while turning. | Copying voxel characters, maps, or the progression system. |
| [Shell Shockers: reticle controls](https://bluewizard.com/shell-shockers-update-eggstreme-sports/) and [pointer lock guidance](https://bluewizard.com/shell-shockers-bug-fix/) | Make the reticle and active controls obvious. Keep explicit mouse capture and keyboard/touch alternatives. | Requiring pointer lock just to open a mode. |
| [War Brokers performance FAQ](https://www.warbrokers.io/FAQ.html) | Let each player choose rendering quality, and keep the game window separate from chat. | Shipping more geometry, shadows, or effects to every device. |
| [Mini Royale: common issues](https://faraway.gitbook.io/faq/game-issues-and-bugs/common-bugs) | Test graphics and connectivity separately. They produce different symptoms and need different settings. | Treating a better graphics preset as a networking improvement. |

## Activities expansion: foundation audit

Verified baseline: product RC13, before the shared activity framework.

| Surface | Existing behavior and what to reuse | Gap |
| --- | --- | --- |
| Registration and discovery | The Activities directory, Atlas, channel launcher and legacy discovery route already work. Relay and Sketch are implemented in product main. | Discover from a shared catalogue without loading renderers. Andromeda was not found in this checkout; its registration and lifecycle are unverified. |
| Identity and access | Existing Trycord auth, verified-account checks, voice-channel visibility, CONNECT, bans, timeouts and platform restrictions gate Relay. Sketch additionally checks the live voice seat. Relay Quick Play is a separate, authenticated entry without a voice dependency. | No generic launch/join/host policy combining instance, community, channel and session restrictions. |
| Lifecycle and gateway | Relay already has private lobby rosters, a Quick Play queue, ephemeral matches and authoritative WebSocket state with gateway admission and connection rechecks. Sketch sessions are capped in memory. | No shared durable campaigns, common resource budget, general matchmaking or administrative session monitoring. Current Relay kill switches end affected games, not drain them. Do not silently change that contract. |
| Administration | The typed instance settings catalogue persists live changes and supports the existing deployment authority rules, including `TRYCORD_ENV_AUTHORITY`. | Add only controls actually enforced by every admission path. Scope future multiplayer, solo, AI and persistence policies separately. |
| Client and capacity | Relay uses browser WebGL with Canvas fallback and runs solo simulation on the same device. The match loop only starts for a live session, with hard caps of 16 matches, 8 Enhanced, 4 bot matches and 18 bots per process, plus no-audience cleanup. | No measured mixed-workload Wispbyte capacity. Existing disposable Relay snapshots are a bandwidth baseline, not a host capacity claim. Test physical mobile devices and voice continuity separately. |

First foundation change: register Relay and Sketch and resolve their existing
mode flags from one table. Discovery keeps its existing response contract,
including the omitted disabled Quick Play flag. The registry neither allocates
sessions nor advertises planned games.

Next: introduce explicit admission policy with tests for discovery, HTTP and
gateway paths; then add bounded resource accounting and a drain policy before
exposing global controls. Reuse Relay's current lobby and transport until the
shared lifecycle can prove equivalent permission and reconnect behavior.
Validate that lifecycle with a small but complete Bridge mission before adding
new activity entries. No new activity, settings switch, or capacity target is
released by this audit.

### Activities expansion checkpoint

| Activity | Implemented and tested locally | Not implemented |
| --- | --- | --- |
| Bridge | Walkable WebGL command deck and six shared stations, solo and channel-scoped crew modes. Multiplayer uses the same ship rules with server authority, host seat assignment, reconnectable links and crew takeover on explicit leave. Both mode gates default off. | Long-term campaigns, public matchmaking, additional ships and missions, proximity voice, full art/audio polish and measured native/device capacity. |
| Andromeda | Early solo campaign: four deterministic galaxy shapes, 16–384 systems, scout missions and fog of war, colonization, resource production, two research unlocks and up to four deterministic rivals. A local save can resume the same simulation by replaying validated orders. The internal menu and map are available only when the instance enables the solo campaign. | Ship design and fleets, diplomacy, advanced economies, strategic victory paths, authoritative multiplayer, cross-device saves and production load testing. |
| Relay | Existing match caps use a synchronous process-local reservation that is released on close or failed setup. The configured logic and wire formats are unchanged. | Cross-activity reservation integration, capacity benchmarks and configurable draining. |
| Containment | Shattered Refrain: original solo signal-recovery scenario with two coupled stations, crew assistance, an observer option, three stages and one local replay save. Admin-gated and default-off. | Shared facility multiplayer, additional scenarios, persistent campaign and hardware/load profiling. |
| Velocity | Meridian Loop solo race with three handling setups, zero to five rule-based rivals, directional checkpoints, standings, recovery, local 3D chase camera, keyboard/touch controls and a default-off launch gate. | Vehicle contact, controller support, more circuits and modes, richer presentation, authoritative multiplayer and physical-device profiling. |
| Sovereign | Common Ground solo civic scenario: authored four-region atlas, accountable budgets and grain, delayed infrastructure, autonomous neighbors, trade and real mutual aid, peaceful victory or failure, one device-local replay save. Default-off launch gate. | Multiplayer, longer campaigns, multiple scenarios, deeper political and economic systems. |
| Blackout | Nightglass Observatory, an 11-room solo expedition with linked puzzles, a threat that reacts to noise and light, limited lamp charge and decoys, two companion roles, and a device-local replay save. Default-off launch gate. | Cooperative play, animated 3D environments, spatial sound and additional expeditions. |

Bridge's default-off setting uses the existing configuration catalogue and
`TRYCORD_BRIDGE_SOLO_ENABLED`. It gates the authenticated launch endpoint and
official client. Disabling blocks new launches; a local mission already open
can finish. Bridge does not claim that delivered solo assets can be remotely
revoked. Local rendering and simulation don't create server sessions.

Validation: 17 focused backend tests, four Bridge engine/UI tests, production
web build, and a mounted Chromium smoke covering direct-link denial,
Activities launch, pause/resume, mobile-width touch controls and disabling.
The simulated crew completed the entire rescue in automated tests. No
hardware performance numbers or production playability are claimed.

Andromeda's `TRYCORD_ANDROMEDA_SOLO_ENABLED` switch is off by default. It
controls the authenticated, no-store launch check and discovery. Current
campaigns allocate no backend simulation state; the gameplay code loads only
after authorisation and operates on the player's device. Saves are partitioned
by instance and account in browser storage, with one manually saved slot.
Disabling blocks future launches without deleting saves or revoking already
delivered client assets. There is no multiplayer admission or ranking yet.

Andromeda's local checkpoint passed 15 focused backend tests and the web
build. A mounted Chromium run verified the disabled direct link and deferred
code loading, surveyed and colonized a system through the actual UI, saved
and reloaded, checked iPhone-width layout, and confirmed the live toggle
blocked new launches. No production deployment or hardware benchmarking.

The five-station Bridge revision replaced the original top-down pilot view.
Chromium verified selecting every station, taking over engineering and moving
reactor power, pausing and resuming, letting the crew complete the rescue,
mobile-width touch navigation inside the cockpit, and disabled direct links.
Four focused simulation/UI tests and the web build passed. It remains local.


The walkable Bridge deck uses the existing depth-buffered client renderer
with a same-geometry Canvas fallback and five rendering scales. The viewscreen
is a physical aperture: exterior vessels move with the shared mission state,
and loss of console power changes the in-world displays. Science identifies
the hazard to unlock the sheltered route; sensor and shield wear affects
their real capabilities, and Engineering uses finite repair kits.

Nine focused tests and the web build passed. Mounted software-WebGL Chromium
verified physical camera translation, all six consoles, complete rescue with
crew, touch-width interaction and the default-off backend launch gate. No
hardware framerate claims, multiplayer claim or deployment.


Bridge multiplayer uses `TRYCORD_BRIDGE_MULTIPLAYER_ENABLED`. Eligible users
with channel access can discover a crew lobby and share a link. The server
owns ship state, checks the viewer's station on every gameplay action, disallows
nonmembers from reading snapshots, and allocates at most four sessions with
one active lobby or mission per channel. Disabling blocks creation, joining,
and starting; current members may finish. Closing all browser tabs does not
create a resident simulation timer; state advances on demand from the server
clock. Sessions are ephemeral and not persisted. Explicit leave hands the seat
to crew; a reconnecting existing member retains their seat and sequence.

Validated the crew mode in two independently signed-in Chromium contexts:
lobby discovery and link, host assignment, cross-client movement, reload,
feature drain and AI handoff. This checkpoint uses bounded HTTP polling, not
a WebSocket transport, and does not claim measured maximum host capacity.

Containment uses `TRYCORD_CONTAINMENT_SOLO_ENABLED`. Its abstract signal
puzzle does not model real industrial equipment. Live discovery and direct
launch are gated independently; already-running local games and scoped local
saves are retained if the switch is disabled.


Velocity uses `TRYCORD_VELOCITY_SOLO_ENABLED`. The client advances fixed
50 ms ticks and renders the same authored circuit data independently. Each
opponent drives the same car physics as the player without car-to-car contact.
The server authorizes launch but does not allocate a race simulation. Eleven
focused backend tests covered admission, fixed inputs, checkpoint direction,
distinct handling and finishes. A Chromium worker matched a deterministic
Node run. No production capacity or hardware FPS is claimed.
Mounted Chromium additionally verified the actual 3D circuit, keyboard
acceleration, race HUD, pause/resume, mobile-width touch layout and the
default-off launch gate. The engine regression completed a player-driven race
and a separate eight-lap race with five AI finishers.


Sovereign uses `TRYCORD_SOVEREIGN_SOLO_ENABLED`. The client advances one
simulated month per validated order. Save data contains the version, scenario,
seed and bounded action history, not editable resource totals. The launch
endpoint is authenticated and does not create a server simulation. Disabling
blocks new launches; a running local game can finish and local saves remain.


Blackout uses `TRYCORD_BLACKOUT_SOLO_ENABLED`. The observatory is a
turn-based navigation and extraction scenario rendered from the actual room
graph. The client projects only visible threat cues; the local simulation
does not expose raw threat coordinates to the interface. New launches are
authenticated and gated; disabling does not terminate an open solo run or
delete its device-local save. No server tick loop is allocated.

Mounted Chromium verified Sovereign’s charter victory through construction
and diplomacy, Blackout’s full extraction sequence, and save recovery,
direct-entry gating, and mobile-width controls for both.

### Activity admission switches

Open Instance Admin → Features → Features and availability. On phones,
choose Features from the category list first. Each game has a top-level
switch and an expandable row for its individual modes and limits.
The availability label describes instance policy, not a particular player's
permissions or lobby capacity. Settings edited in different sections can be
reviewed and saved together with **Save all**.

Under **Shared availability**, the global Activities switch and independent
Solo and Multiplayer switches control all games. Each defaults on to
preserve existing installations. A registered mode still needs its own
enabled setting and any required voice/channel permissions. The server
enforces the effective policy on direct entry and matchmaking, not just
discovery. The deployment seeds `TRYCORD_ACTIVITIES_ENABLED`,
`TRYCORD_ACTIVITIES_SOLO_ENABLED`, and `TRYCORD_ACTIVITIES_MULTIPLAYER_ENABLED`
using normal instance settings precedence: saved admin values override
seeds unless deployment authority is configured to give the environment
precedence. See the deployment settings reference for that authority mode.

Existing Bridge crews can finish while new crew admissions and match starts
are denied. Relay matches stop when the mode becomes disabled; Sketch access
is denied. Already-open solo games remain local and can finish. No save data
is deleted. These switches do not claim remote revocation of downloaded
assets or implement configurable suspension and termination policies.

Each registered game has an independent master switch in the Activities
availability subsection. Relay's switch covers its solo missions, Practice,
Versus, Quick Play, and Beacon Hold; Bridge's covers both Rescue and Crew. Single-mode games and Sketch
Together can also be disabled individually. Switching a game back on
restores the prior mode choices. Global and solo/multiplayer restrictions
still apply; enabling a game is never sufficient to bypass them or channel
permissions. The deployment variables `TRYCORD_RELAY_ENABLED`,
`TRYCORD_BRIDGE_ENABLED`, `TRYCORD_ANDROMEDA_ENABLED`,
`TRYCORD_CONTAINMENT_ENABLED`, `TRYCORD_VELOCITY_ENABLED`,
`TRYCORD_SOVEREIGN_ENABLED` and `TRYCORD_BLACKOUT_ENABLED` seed these
switches without changing the existing defaults. Sketch retains its existing
`TRYCORD_SKETCH_ENABLED` setting. Instance-level switches do not alter
community voice or modify local save files.

### Playable iteration

- Relay supports a device-local left-handed touch layout in Practice and
  Versus; pointer cancel/leave releases movement.
- Bridge's Science and Navigation stations share a radiation surge forecast
  based on actual sensor condition and comms power. An automated helm can wait
  for a safer crossing.
- Containment adds Quiet Crossing, with a different starting state and a
  forecast Glow surge every fourth round. Original scenario saves still load.
- Velocity adds Breakwater Run, a second authored circuit with a distinct
  starting grid, checkpoint sequence, map and harbor geometry. Rivals remain
  non-contact.
- Sovereign adds optional food conservation: pay coin and suspend growth to
  stretch grain supplies for three months.
- Blackout adds a single-use hush field. It temporarily muffles local puzzle
  sounds without preventing sightings or interrupting decoys.
- Andromeda can run a second survey alongside the main mission if the player
  builds another surveyor; both active routes are restored on load.

These changes do not add co-op to solo-only activities, persistent Bridge
campaigns, or cross-device saves.

### Tempered Signal: Relay game-feel pass

Relay projects a shared virtual emitter anchor through the first-person model
and reuses it for the initial position of each travelling bolt. Swept checks
from the player to the emitter and along the bolt's path stop hits through
cover. Practice uses the same trajectory rules; the multiplayer server owns
movement, contact and scoring. Visual trails never extend behind the origin.
[Epic’s projectile implementation](https://dev.epicgames.com/documentation/en-us/unreal-engine/implementing-projectiles-in-unreal-engine)
and [Unity’s sweep-based collision guidance](https://docs.unity3d.com/2023.2/Documentation/Manual/sweep-based-ccd.html)
inform these choices; no engine assets or code were imported.

Full integrity is 100. The carbine deals 34 (three hits), sidearm 26 (four),
compact 28 (four), bullpup 40 (three), and scout 52 (two). Range, cycle time
and aiming tolerance still differ. The scoring server snapshots damage at
launch; an equipment change does not modify the bolt already in flight.
These starting values prioritize avoiding one-hit downs, not a claim of
competitive balance. [Blizzard's published notes on health and burst damage](https://overwatch.blizzard.com/en-gb/news/24064843/)
are a design reference, not a balance target. Older servers without integrity
metadata retain their existing binary display; the multi-hit match rules
require the updated backend.

Multiplayer yaw conversion matches Practice on mouse, touch and keyboard.
Loading screens show which stage is pending instead of guessing an asset
percentage.

### Activity availability is a release gate

Every registered Activity has a live administrator switch. Every new mode has
its own switch and defaults off. The server validates that each switch is unique,
belongs to the Activities settings catalogue, is immediately effective, and
isn't hidden behind another setting. Admin → Configuration → Features and
availability renders these registered switches without a second frontend
allowlist. This does not replace admission tests on each mode's real HTTP or
gateway entry point. The Activity availability workflow covers registration,
dashboard presentation and representative direct entry tests.

Signal Recovery is an opt-in standalone solo mission: link two stations, then
extract. Beacon Hold is an independently opt-in private co-op defense mission
for up to four people in an eligible voice channel. It has authoritative
movement, traveling virtual bolts and shared outcomes, and is separate from
Team Tag and Quick Play. Its rooms are process-local and resource-bounded;
there is no public PvE matchmaking or persistent campaign.

Nightglass keeps the room-based survival simulation with first-person
presentation, physical door and equipment interaction, optional game audio,
and map controls as an alternative. The new ruleset warns before the powered
spindle attracts the Wisp and offers a one-use alcove. Older V1 saves retain
V1 behavior.
