# Aether standalone game acceptance

Trycord provides launch, identity, sessions, permissions and voice. The
fixed Activity host owns browser fullscreen and focus restoration but does
not draw a navigation bar or game settings. Game menus invoke the fullscreen
capability from inside the game. Denied or absent native fullscreen leaves the
CSS viewport intact.

## Presentation contract

The game uses one viewport-sized surface. Its renderer takes the entire
surface, independently of screen-space HUD dimensions. Game-owned HUDs and
menus are layered over it without allocating layout space around the world.
The game decides which layers receive input. A blocking solo screen makes
scene controls and HUD inert without discarding the scene; the game explicitly
owns pausing simulation. Multiplayer continues on the authority when local
menus open. User-facing GPU errors and retry belong to the game, and visible
loading stages must correspond to real initialization rather than invented
percentages. Neither the launcher's navigation nor browser-native modal
dialogs are part of gameplay.

`AetherGameStage` is the first shared screen-space composition component.
It handles layered placement and delegates Escape to the game. It does not
replace each game's HUD, simulation, asset pipeline or input. Responsive
controls, pointer lock, keyboard navigation, touch, accessibility, controller
support, world-space widgets and actual per-game settings remain individual
verification gates. No new server or gameplay authority was introduced.

## Candidate status

- **Andromeda:** Galaxy and stellar rendering fill the CSS viewport. Orders,
  camera controls, campaign notifications, configuration, save and pause use
  in-stage layers. The pause checkpoint retains the same renderer and camera
  and stops local campaign rounds. Render scale persists locally per account
  and instance; it adjusts only the graphics buffer. Startup has real
  admission/loading status, and unavailable 3D can be retried without losing
  the campaign. In-game exit is confirmed when a campaign exists.
- **Relay / Velocity:** Retain their own display controls in their existing
  game interfaces. Neither gains missing matchmaking, career, replay or
  other modes in this checkpoint.
- **Bridge / Containment / Sovereign / Blackout:** Optional fullscreen now
  lives in each game's existing UI. These do not yet meet the scene/HUD
  contract in every mode; no full migration is claimed. Bridge crew uses the
  same display action without changing its server-controlled simulation.
- **Acceptance pending:** Complete per-title menu-to-results journeys;
  complete input, graphics, audio and accessibility settings; authored HUD
  and world-space UI where relevant; controller and real-device checks;
  authoritative lobby, spectating, reconnect and voice checks as applicable;
  minimize/restore; save/achievement/replay compatibility; measured device,
  asset and server performance. Browser emulation and successful compilation
  are not final acceptance.

The mounted Andromeda QA script is
`frontend/scripts/qa/andromeda-standalone.cjs`. Build the frontend and provide
`CHROME_BIN` and `playwright-core`. It uses a disposable authenticated Trycord
instance, not a local mock game page. `QA_HOST_CATALOG=1` checks launch and
containment for the seven solo Activity entries; it does not certify their
complete gameplay. `QA_PROFILE=desktop|phone|landscape` limits the browser
profiles. Captured renders are QA output, not bundled assets.

## Measured checkpoint

Chromium 145 with software WebGL 2 exercised the launcher, configuration,
galaxy orbit, stellar navigation, pause/resume, save and confirmed exit on
a 1280×800 desktop, 390×844 emulated portrait phone and 844×390 emulated
landscape phone. The scene and canvas bounds matched every CSS viewport;
orders could intercept touches only when open. Changing render scale from
75% to 100% changed the measured backing widths from 960 to 1280,
292 to 390, and 633 to 844 pixels, respectively. It did not change CSS
size or round state. The separate `QA_RETRY_GPU=1` run deliberately blocks
the 3D context at startup, advances the campaign, releases the fixture
block and retries in the game. This verifies recovery, not hardware GPU
performance. No physical device or controller was used.

## Bridge command deck

Solo and shared crew use the game-owned stage. The cockpit is full-window;
briefing and debrief occupy the screen layer, and actions and gauges overlay
the cockpit. Closing the station drawer gives the entire scene back to the
player, rather than resizing the scene. The full window also has one bounded
backing-buffer scale so very wide or tall displays don't distort the camera.
Solo pauses its existing mission tick. The crew exit confirmation stops local
look/step input, not the authoritative mission. No flight physics, seat
permissions, voice routing or network protocols changed.

Chromium with SwiftShader verified solo on desktop, emulated portrait and
landscape: launch, exact canvas bounds, engineering controls, walking or look,
pause/resume and confirmed exit. The shared lobby test joined two real
disposable accounts with distinct seats through a local Trycord instance,
kept the authoritative clock running behind the leave prompt, and released
the departing navigation seat. This does not claim voice media continuity,
physical-device QA, new maps, or a full station redesign. Reproduce through
`frontend/scripts/qa/bridge-standalone.cjs` with `QA_CREW=1`.

## Main-branch integration

This release combines the Aether runtime, Andromeda campaign work and Bridge
cockpit with the supported production launcher. It retains Relay's analog
touch controls, team rounds and current app authentication, permissions, and
voice/video paths. Velocity keeps the current playable cars; rejected
Chameleon art and other unapproved vehicle experiments are not part of this
release.
