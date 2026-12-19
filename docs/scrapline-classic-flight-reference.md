# Scrapline: Classic Robocraft flight reference

Target the ordinary 2014–early 2015 build, test, fight and rebuild loop, not a combination of incompatible features from every era. The April 2015 overhaul kept the older rules under the name Classic Mode; distinguish it from the newer respawn and overclocking mode. Use only original or appropriately licensed art, interface, code and audiovisual assets.

## Primary sources and what to carry forward

- [Freejam’s June 2014 aerofoil notes](https://www.indiedb.com/games/robocraft/news/robocraft-gives-you-wings): aerofoils need speed for lift, angle and insufficient thrust can cause a stall, flap controls depend on position and orientation, and adding wheels can assist takeoff. Freejam also distinguished speed-dependent aerofoil lift from near-ground hover systems, so wings and hover units should not be interchangeable.
- [July 2014 Steam launch announcement](https://store.steampowered.com/news/posts/?appids=301520&enddate=1405776868): the player assembles wheel, jet and wing components and brings the resulting vehicle into team combat. The distinguishing relationship is that a build determines what the machine can do, not what vehicle template is selected.
- [Freejam’s April 2015 mechanics and Classic Mode notes](https://store.steampowered.com/news/posts/?appids=301520&enddate=1429969209): cutting a key structural connection can remove multiple connected blocks. Parts should lose their function after destruction and the same machine should handle differently.
- [Freejam’s September 2015 interview](https://www.moddb.com/games/robocraft/news/probing-the-mind-of-freejam-build-drive-and-fight-with-robocraft): the studio built around creating and improving different machines through experimentation, not a single prescribed design.

## Visual references (never package in the game)

- [Workshop and player-built aircraft](https://steamcommunity.com/sharedfiles/filedetails/?id=310110662): keep the craft legible; several functional components and their orientation can be read from its silhouette.
- [Aircraft over a launch pad](https://thegamesdb.net/game.php?id=22512): strong environmental scale cues and a clear separation between aircraft and terrain. Not evidence of a particular physics rule.
- [Canyon match screenshots](https://steamcommunity.com/app/301520/screenshots/): third-person horizon, natural chase framing, terrain landmarks and minimal HUD clutter.

## Runtime acceptance ladder

1. Place an engine, wings and structure directly in the first-person workshop. Save and launch the exact same build to the range, without loading a replacement craft.
2. Use the same input sequence to compare ground or low-speed flight, adequate airspeed, and an equivalent build with rotated or removed lift surfaces. Keep world units, graphics setup and camera comparable.
3. Destroy one working wing while moving and observe asymmetric or measurably diminished flight. Restore the blueprint and reproduce the original behavior. A pure health change or predetermined “destroyed aircraft” cutscene does not count.
4. Save actual full-viewport frames for the assembled build, airborne machine and damaged machine; pair stills with numerical samples or footage. Do not claim full Robocraft parity until there are complete matches and a meaningful garage-to-match-to-redesign loop.

## Local flight preview

- The proving ground runs the same blueprint and orientation basis as the workshop. Aerofoils have forward airspeed-dependent lift and bounded angle-of-attack loss; oriented thrusters consume energy. Increased mass changes takeoff behavior. Surface and motor forces are recomputed from still-connected parts after damage.
- Put a pair of default-orientation aerofoils left and right of the core, one default-orientation thruster at the rear, and a battery on top. From the proving ground, hold W to build speed. A/D banks and turns the craft, Q/E changes its pitch, and Space brakes when grounded. Set the thrust direction by rotating the component in the workshop rather than selecting a vehicle class.
- This is assisted arcade flight in a compact local practice range, not a fully simulated control surface, aerodynamic solver, aerial match, multiplayer, or server benchmark. A flight build remains in proving ground: the ground skirmish does not admit it. No proprietary assets are used. The flight-specific meshes and thumbnails are original and share the workshop renderer.

At an identical 145 ticks of full throttle in the deterministic regression, the intact build was 1.22 m above ground and level. Disabling one wing at tick 110 left the damaged build 0.36 m above ground and banked 18.1°. Removing both grounded it; repair restores the original blueprint. These are local simulation samples, not client or server performance measurements.
