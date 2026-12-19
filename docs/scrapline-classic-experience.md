# Scrapline: the classic Robocraft experience

Scrapline uses the build–drive–fight loop from the original Robocraft, with original assets and a dedicated desktop Aether viewport. Reference screenshots and footage do not belong in the shipped game. Screens and rules changed across versions; do not combine every historic feature and describe the result as an exact old build.

| Surface | Reference | Scrapline rule |
|---|---|---|
| Garage and first-person Workshop | [2014 build fixture](https://steamcommunity.com/sharedfiles/filedetails/?id=295865483) | Keep the actual vehicle and scale cues central, with part choice and construction capacity at the edges. Allow concept designs as optional starters, never as replacements for the player's craft. |
| Part inventory | [Original game community guide](https://steamcommunity.com/sharedfiles/filedetails/?id=371274837) | Use render-derived parts thumbnails, useful statistics, and fast comparisons. A new component needs a readable shape and original gameplay role, not just another paint. |
| Tech tree | [Freejam's 2014 tree/HUD update](https://www.indiedb.com/games/robocraft/news/spectator-mode-new-tech-tree-and-new-hud-goodies) | Visible branches, compact prerequisite links, and unlocked/available/locked states readable without color. Research should unlock a way of building, not a pure tier buff. Free building and testing must remain available. |
| Motion and feedback | [Robocraft October 2014 trailer](https://www.indiedb.com/games/robocraft/videos/robocraft-october-2014-trailer) | Readable articulation, a brief firing impulse, visible travel, and impact against an actual part. Derive those from gameplay events; separate shots from static mesh presentation. |
| Battle scene and results | [Freejam's 2015 arena and progression notes](https://store.steampowered.com/news/posts/?appgroupname=Robocraft&appids=301520&enddate=1438088998) | Keep the horizon, vehicle, opponents and feedback readable. Use clearly distinct terrain and landmark scale. End with a simple outcome and earned progression then give the player a short route back to revising that exact build. |

Quality bars: evaluate both still composition and runtime motion, keep authored art separate from playability, and do not claim team or online completion from a local duel. Each activity keeps its own rules; common rendering and motion remain client-side. Keep account-specific local saves scoped and distinguish them from server-authoritative game state.

## Clean old-school art pass

The [2014 Rail concept preview](https://www.moddb.com/news/sneak-peak-at-rail-guns) uses generous clean shells, contrasting energy features and a readable mount at distance. Use that clarity instead of weathering and riveted hard-surface styling: remove exposed fasteners, keep broad paint fields and readable silhouette, and let function be expressed by motion and light. The PIP-2 art revision retains the existing grid mount and animation nodes.
