# Andromeda: implementation and verification

Andromeda is a 3D space strategy Activity inside Trycord. The in-game canvas is the game world, not a decorative background to a flat map. Menus and keyboard-accessible lists are controls, not replacement renderers. When no supported 3D backend can initialize, show that limitation rather than presenting a flat map as the game.

## Repository audit

- The existing Activity entry already checks authentication and instance availability. Keep the Activity catalogue, authenticated entry route, account scope, return navigation, and Trycord's separate voice service. Solo entry and per-activity availability are configurable; there is no Andromeda multiplayer campaign mode to preserve yet.
- The previous solo campaign had deterministic spiral, ring, elliptical and clustered layouts, sparse connected hyperlanes, survey-based information filtering, colonisation, basic production and research, bounded traditional rivals, and versioned browser-local replay saves. Those mechanics were usable but were not a complete 4X simulation.
- The prior display used a flat SVG map and an optional WebGPU starfield. Neither constituted 3D gameplay. The old starfield's results do not count as verification of the new scene.
- The graphical host belongs to the browser. Solo rules and deterministic generation can be imported without any rendering dependency; a future multiplayer service can use those pure rules and remain authoritative. Do not initialize a GPU module in the backend.

## Phase 1: working 3D navigation checkpoint

- Galaxy and stellar scenes share a single campaign and its survey-filtered projection. The galactic view is presentation geometry; elevation does not change established hyperlanes or saved campaign resolves. The stellar view uses compact local coordinates rather than astronomical distances in the same scene.
- The stellar catalogue is seeded by system identity and stable coordinates. It generates an emissive primary, planets, moons, rings, and bounded asteroid belts. The original, seamless planet albedo distinguishes rocky, terrestrial, gas and ice materials. These are currently visuals, not new settlement or tactical nodes.
- Barred spiral and irregular galaxy shapes extend the generator alongside the four original layouts. The existing cap is 384 systems. Do not claim a supported 1,000-system campaign until generation, rendering and longer simulations have been measured.
- Release gate: inspect a real signed-in campaign in both 3D views, orbit and select rendered objects, enter a surveyed stellar system, select a body, return without replacing the campaign, and save/reload it. Capture a before/after or representative actual screenshot and a moving view. Record browser/backend and whether the GPU is hardware or software. Check mobile gestures separately.
- Verification: a production TypeScript/Vite build, 6 frontend data tests and 14 backend tests passed, including disabled-instance launch enforcement. 48 prior shape/seed/size configurations match exactly as serialized data. The authenticated Activity was exercised in desktop Chromium on both WebGPU and WebGL 2 and in emulated landscape touch on WebGL 2. Mouse and touch picked visible systems, explored bodies could be focused, and the same campaign survived returning and reloading a local save. In an induced WebGPU device-loss event, the stellar view and selection continued on a real WebGL 2 canvas. No Safari or physical-device conclusions.
- An early WebGL 2 SwiftShader sample at 50 generated / 4 visible systems measured 50 desktop animation-frame intervals (median 16.7 ms, p95 100.1 ms) and 37 emulated touch intervals (median 16.8 ms, p95 150 ms) during scripted orbit input. A separate 384-generated-system startup also had only 4 visible systems. These short browser callback samples are not GPU timings, hardware performance, or evidence for a fully explored galaxy.
- Reproduce the mounted checks by building with `TRYCORD_STATIC_MOUNT=/app`, then running `CHROME_BIN=/path/to/chromium node frontend/scripts/qa/andromeda-3d.cjs` with `playwright-core` available. Set `QA_WEBGPU=1 QA_DESKTOP_ONLY=1 QA_REQUIRE_BACKEND=webgpu` for the desktop WebGPU path with the software Vulkan flags. The QA route uses a disposable, authenticated SQLite instance.

## Later milestones

| Phase | Goal | Intentionally not claimed yet |
| --- | --- | --- |
| 2 | Connected single-player 4X loop | Full empire creation, links between planetary development, resources and research |
| 3 | Ship design and tactical fleets | 3D design preview, modular hulls and real-time tactical simulation, sandbox |
| 4 | Strategic depth | Logistics, diplomacy, politics, infrastructure, capable autonomous empires |
| 5 | Connected campaigns | Authoritative multiplayer, reconnection, admin quotas, state visibility and persistence |
| 6 | Late-game play | Megastructures, crises, advanced progression and multiple victory paths |
| 7 | Broad polish and optimization | Native device matrix, audio, accessibility, low-end performance, release verification |

A visual render, a successful TypeScript build, and a mounted gameplay test are distinct gates. Record what each one proves.

## Strategy HUD and campaign calendar

The [Stellaris presentation reference](https://store.steampowered.com/app/281990/Stellaris/)
informed the HUD layout: resource totals and income at the top, date and time
controls at the top right, command rail on the left, collapsible empire outliner
on the right, and camera and map tools below. The entire HUD remains layered
over the interactive 3D world. The UI and assets are Andromeda's own. Shipyard
and research panels, colony focus, the political and survey views, and the
resource indicators are backed by existing simulation state. Unimplemented
Stellaris systems are not presented as usable features.

Early game begins at 2120.01.01. The calendar enters midgame at 2400.01.01. The
month cap allows the milestone without changing ordinary conquest outcomes.
One month is thirty days and twelve months
make a year. Day-by-day time runs at five, ten, or twenty simulated days per
real second at 1×, 2× and 4×. The monthly boundary executes the existing
deterministic simulation step, including economic production, job completion
and rival decisions. Manual steps advance one day or to the next month while
time is paused. The UI reports actual days until completion. Daily ticks
reuse the economy snapshot; the game does not reproject the galaxy on every
day. Save version 2 persists the specific day, and version 1 saves reopen on
day one of their corresponding month without altering their replay history.

Browser verification of this HUD: Chromium at 1280×800 desktop and 390×844 /
844×390 emulated phone dimensions. Manual day, automatic day ticks, pause,
next-month boundary, exact day after saving/reloading, map-mode rendering,
stellar navigation and exit passed. Calendar/year rollover and v1 migration
also passed the simulation tests. The landscape run caught a command-rail
overlap with the bottom map tools; the layout now leaves that rail clear.

## Expansion checkpoint: colony economy and campaign outcomes

New solo campaigns default to late game in **2600** and a score decision in
**2700**. Set both years in campaign setup, or enable sandbox to skip scored
victory. There is a bounded simulation ceiling in 3000, shown as a limit and
not a victory. The victory-year score is 20 per colony, one per population
unit, and four per completed technology. Ties are not quietly awarded to the
player. Era labels and score timing work; crisis and late-era unlock mechanics
are not implemented.

Each owned system in a new campaign contains one aggregated settlement.
The colony panel shows population, housing, jobs, available workers, local
food, and alloy/science production. Agriculture increases food and housing
raises its capacity. Industry and research districts add jobs and raise
output when staffed; research prerequisites and costs are enforced. Industry
also draws food from the local supply. Shortages reduce available labor and
population. Construction uses the existing industry queue, charges on
submission, and changes the settlement only after completion. Rivals use
the same construction validator and can build farms, housing, or industry
at their home. Owner-filtered projections do not include rival demographics.

Version 3 stores campaign years, ruleset and command history. Colony changes
are reconstructed from legal commands and deterministic monthly updates.
Versions 1 and 2 replay with the classic economy and AI so old orders do
not become unaffordable or complete differently. They do not gain district
controls. The signed-in game still uses the existing per-account, per-instance
save key. This slice does not introduce server campaigns or a network protocol.

### Dependency ledger

| Workstream | Scope and remaining work |
| --- | --- |
| Galaxy and exploration | Working seeded stars, hyperlanes, survey/colonize loop, fog-aware projection and local orbital views. Persistent special geography, inhabitants, gateways, anomalies and events remain. |
| Economy and population | Working basic district construction, food, capacity, workforce and monthly output. A colony currently aggregates one settlement per owned system; species, migration, multiple planets, strategic resources, trade, markets and infrastructure remain. |
| Empire progression | Working limited research unlocks and deterministic rival expansion, plus score victory and sandbox. Empire creator, governance, leaders, traditions, multiple long-term objectives, fuller research and long-horizon AI remain. |
| Military and ships | Only existing civilian vessel roles. Modular construction, ship-level tactical battles, supply, orbital and planetary warfare, and megastructures remain. |
| Politics and crises | No shipped diplomacy, federation, senate, espionage, war settlement, vassal, ancient empire, or crisis systems yet. Calendar milestones do not imply those systems are done. |
| Persistence and delivery | Versioned local solo save/replay works. Server-authoritative campaigns, lobbies, reconnection, observer mode, incremental synchronization, worker-based replay, validated mod packs and scale above current measured limits remain. |

**Measured here:** 384 systems, 1,200 sandbox monthly steps, four conventional
rivals and all 384 settlements established. Median simulation was 171–585 ms
and median save replay was 217–515 ms across two cloud runs (the slower run
overlapped browser QA). This fixture has no human order log: its 203-byte save
is not a universal campaign size. Run
`node frontend/scripts/qa/andromeda-colonies-profile.mjs` to reproduce.
These are Node simulation timings, not browser FPS, phone performance, or
evidence of 2,000-system support.
