# Scrapline implementation audit

Working baseline: local 21370cba (previous launch-bay rebuild), followed by an isolated construction-focused integration. Production and live data are not an acceptance environment. The browser build remains opt-in and desktop-only. Preview legacy Velocity links open Scrapline; the archived vehicle source is not being promoted as a separate game.

## Original Robocraft: design evidence

[Freejam's 2015 Maximum Freedom announcement](https://store.steampowered.com/news/posts/?appgroupname=Robocraft&appids=301520&enddate=1438088998) describes removing old construction-tier restrictions while retaining matching by robot ranking. Its [2019 movement and capacity work](https://store.steampowered.com/news/posts/?appids=301520&enddate=1551108238&feed=steam_community_announcements) changed those limits and handling as the game evolved. These are useful design precedents, not a single timeless ruleset. Separate understandable match budgets from technical limits; don't constrain creative experimentation to a ranking band.

[Freejam's Share–Drive–Fight expansion announcement](https://www.gamespress.com/ROBOCRAFT-Share-Drive-Fight-expansion-is-now-live) describes building different types of moving vehicles and fighting in teams. The supplied reference images show the actual 3D machine as the editor, recognizable locomotion parts, capacity per part, branched unlocks and visibly different larger machines. Scrapline uses original meshes, thumbnails, branding and source; no reference art is shipped. Our workbench keybindings are intentional modern defaults, not a claim about exact historical keys.

## What was in the baseline

| Area from product brief | Baseline classification | Current increment and what remains |
| --- | --- | --- |
| 1–3, 25: Game loop and workshop | Functional but incomplete: one cubical draft in orbit, save/restore, one local duel. | First-person pointer lock, six-direction construction aim, repeat, hotbar, orientation and inspection orbit. Loading and game-owned menu exist. No dedicated creative sandbox mode or polished lifecycle for networking. |
| 2, 4–5: Components and capacity | Prototype: eight one-cell types and uniform face adjacency; no capacity or resource cost table. | Nine real rendered parts including tracks, capacity presets with local admission, cost metadata and a separate 1,024-cell technical limit. No multisized occupancy, sockets, assembly-cost economy, articulation hardware or advanced factory exports. |
| 6–8, 14–15: Physics, controls, proving ground | Prototype: aggregate wheel/hover dynamics, auto-contact selection, follow camera and flat test yard. | Opposed tracks can pivot; losing one changes handling. Proper ground/range save/restore consumes the actual blueprint. Practice heightfield is shared by simulation/rendering. Upright tracks only. No wing, rotor, leg or hybrid flight dynamics, collision props, cockpit, sophisticated controls grouping or calibrated real physics. |
| 9–12: Damage and repair | Functional but incomplete: per-part health and graph separation, removal from render, discrete core loss, practice restore. | Track loss/repair verified through the simulation and exercised by the browser flow. No per-material propagation, moving debris bodies, timed regen, repair emitters or alternate end rules. |
| 13, 16–18: Combat and mode breadth | Prototype: one local arcade pulse and opponent, scoring/results; no real queue. | Local duel still functional; not authoritative online. No independently operable weapons, multiple complete modes, AI teams or matchmaker. |
| 19–20, 22: Progression, economy, community factory | Missing. | Nonfunctional navigation removed instead of presenting it as gameplay. Platform-safe persistence and identity interfaces don't implement these systems. |
| 21, 26: Garage and platform | Prototype: one browser-local save under embedded account identity. | Eight scoped local slots, select/create/rename/duplicate, actual 3D preview, first-party sign-in and gated route. No server persistence, external OAuth client, dedicated standalone distribution, parties, invitations, multiplayer or shared publishing. |
| 23–24: Maps and visual standard | Prototype: one small deck and yard. | Authored industrial assets and heightfield, actual runtime thumbnails, but neither a competitive map set nor production-quality graphical coverage. |
| 27: Aether and Pi | Functional but incomplete: client-rendered only, shared lifecycle; local fixed-step simulation. | Shared bounded clock and viewport isolation regression. No server/client replication, Pi load characteristics, hardware WebGPU parity, large online-simulation budgets or generic renderer rewrite. |
| 28–30: Release evidence | Incomplete. | Track simulation fixtures, actual browser verification and art we can review. Full conditions below are required before claiming completion. |

Construction still rejects disconnected edits instead of treating them as temporary drafts; allowing and labeling them requires a separate save-versus-deploy schema policy. Current placement is integer lattice precision with one-cell footprints, not per-socket physics. Standard position/order/rotations from old archives are retained.

## Acceptance ledger

| Required end-to-end case | Current status |
| --- | --- |
| Construct four wheels | Existing workshop supports it; validate the full first-person build-to-drive path rather than relying on factory/test geometry. |
| Tracks | Powered wheels/hover/track fixtures; two correctly placed tracks can counter-rotate. Browser review is recorded separately from isolated engine tests. |
| Stable aircraft, walking robot, hybrid | Missing. No catalog placeholder will masquerade as either. |
| Lose wheel, sever connection | Local dynamics and distinct detached graph island are implemented; detached debris physics/animation is not complete. |
| Lose wing, lose weapon | Missing. |
| Repair restore | Practice reinstantiates all original components from the saved model, not a replacement canned vehicle. |
| Full AI-filled multiplayer-style match | One local duel exists; AI-fill and team-match proof missing. |
| Progression reward and unlock | Missing. |
| Save and reload | Browser-local, scoped to account/host; multi-slot support. Persistence across servers and account transfer is missing. |
| Publish/download community blueprint | Missing. Local file import/export is not community publishing. |
| Multiplayer independent player designs | Missing. No backend physics is silently simulated as online. |
| Validated colossal machine | Missing. Existing 1,024-cell technical ceiling is fixed. Large preset numbers do not authorize a larger machine. |
| Runtime recordings of all systems | Incomplete. Individual gameplay proofs are not evidence for unimplemented systems. |

## Development sequence, in conjunction with Aether

Continue child lanes on independently tested source. Each integration should name an actual shared interface (timestamped input, blueprint schema, auth/persistence, renderer lifecycle), its consumer, rollback edge and exact mounted verification. Block releases at integration if the consumer doesn't work. Keep Aether environment, materials and input infrastructure reusable; keep Scrapline's assembly, matchmaking rules and progress in the game. Existing Trycord communication, credentials and deployment continue independently. Don't advance PvP, monetization, data migration or host limits on a UI-only proof.
