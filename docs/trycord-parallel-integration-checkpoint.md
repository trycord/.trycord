# Trycord / Aether parallel integration

Build connected projects in independent review branches. The live Trycord, Cloudflare and Pi are not this review environment.

| Lane | Shared boundary | Evidence and release constraint |
| --- | --- | --- |
| Trycord / Genesis | Instance lifecycle, authenticated identity, feature gates, recoverable deployment. | Previously verified Genesis Week 1 recovery source was rehearsed on an isolated combined Aether branch; production-style app build plus 25 frontend and 15 backend tests passed there. It is not deployed or merged into the Scrapline review. |
| Aether | One client renderer lifecycle, fixed-step work budget, frame profiling, material roles, distance-driven visual phases. | WebGL context loss/recovery, resize and dispose are per-viewport. Neither presentation cost nor bone state belongs on the Pi. WebGPU proof is the shared renderer fixture and must not be generalized to every title. |
| Scrapline | Game-owned viewport, integer grid and blueprint authority; embedded storage and sign-in ports. | Desktop-only review uses real Trycord login before the game. Garage saves are browser-local; no alternate account provider, remote persistence or standalone package. Ground tracks and wheels follow actual chassis movement; traversable heightfield exists in practice only. |
| Relay | Separate client viewmodel camera, hand sockets, authored body rig assets, independent gameplay aim. | All ten items in the separate local Relay branch were mounted at 1440×810 and 1920×810. Weapon-switch capture uses a QA-only clock; actual gameplay timing was unchanged. Existing low-ready and reload are cosmetic; third-person locomotion, detailed hands and weapons are not art-approved by this proof. |
| Bridge | Existing simulated coolant power and heat drive client-only fan, shutters and readout. | Authenticated WebGL2 fixture verified on, off, restart, pause, and reduced motion. No extra simulation loop or player-state replication. Interactive doors and crew animation are not delivered. |
| Andromeda | Shared Three host and renderer lifecycle; gameplay-driven state vs presentation-only motion. | Mounted campaign route and orbit after closing Scrapline, plus mobile touch proof. Mining station exposes real operational state; the ship preview effects are not campaign fleet animation. |
| Terraforge | Separate Aether voxel worker and first-person/touch preview. | Recovered a development-only reference branch, built and tested worker and mounted desktop/touch gameplay with two isolated saves. Not merged into the current integration branch. |
| Metropolis | Future Aether avatar/authoring interface; renderer need not assume any one game's animation model. | No source or mounted route in the inspected checkout. Do not count as a game or claim human/facial animation. |

## Animation adoption

- **Authored human motion:** verify a licensed/imported clip set on the actual skeletal rig, then gait blending, foot contact, upper-body masks and event timing. Procedural IK can correct contacts; it is not a replacement for authored motions. No current change delivers this set.
- **Mechanical motion:** use signed distance for wheel rotation and each side of a tracked machine; differential yaw changes left/right travel even in a pivot. Use live system state for ship machinery. Keep CPU/input/gameplay deterministic independently of local presentation samples.
- **Network plans:** transport gameplay actions, states, and timing, not per-bone graphical transforms. Where real networked modes do not exist, don't report interpolation tests as remote-session proof.
- **Release:** test the real app router, same-document title exit and old-canvas disposal, desktop-only direct links, touch-supported titles and preview-disabled behavior. Use fixed release decisions until superseded. No product push or restart from this branch.

This checkpoint is not a claim that the full environment, UI, physics, or animation briefs are complete.
