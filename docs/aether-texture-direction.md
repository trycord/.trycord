# Aether texture art direction

This is the research and rollout brief for the separate games-wide texture pass. It does not change any game outside Scrapline. Existing Relay, Bridge and Blackout all reference the Relay material enum; changing those layers globally would change three games at once without a visual review.

## Art standard

- Author the finish first. Prove what the surface is under light through base color, roughness and normal response. Do not bake light or broad specular highlights into base color. Use metalness to separate bare metal from paint, rubber and ceramic, not to make everything shiny.
- Give detail a job at three distances: broad values and landmarks for navigation, joints and wear in ordinary gameplay, then grain and machining texture for close inspection. Restrict wear to plausible contact, drainage, heat and repair areas. A random scratch generator, sharpening pass or bigger image is not a quality pass.
- Reuse tiling families for large surfaces, trim strips for modular edges, and targeted decals for seams, bolts, repairs or navigation. Palette changes alone do not turn one material into another. Model silhouettes, deep recesses and large panel breaks; do not ask normal maps to fix geometry.
- Default to original assets. If an outside base is needed, retain source, creator and license alongside the asset. Do not use proprietary reference game textures or meshes.

| Activity | Direction | How to judge it |
| --- | --- | --- |
| Scrapline | Powder-coat over galvanized metal, drawn alloy, molded rubber and industrial flooring. Paint should color the finish without recoloring vents or fasteners. | The build reads at chase distance; finishes and seams hold up in an orbiting close-up. Distinguish worn steel from paint in light without bloom. |
| Relay | Quiet concrete, painted steel and restrained tread. High contrast stays around deliberate wayfinding, not routine sightlines. Preserve team/crosshair contrast. | Matched combat view and an oblique floor view on every arena; hold existing material upload budgets and inspect mip shimmer. Don't resume the paused viewmodel work for this. |
| Bridge | Brushed or coated alloy, soft anti-glare console plastic, fabric and rubber deck surfaces. Instruments and interaction cues stay ahead of hull detail. | Pilot and crew stations at gameplay camera; verify instrument readability in dim and bright scenes. |
| Blackout | Damp concrete and corrosion where water collects, dry mineral floors elsewhere, patches of actual wall repair. Story and routes read with low light, not with extra gray noise. | Test the same room in ambient light and by flashlight; signage must stay legible and interactables distinct. |
| Andromeda | Orbital forms first: distinct cloud and ocean masks, recognizable landforms, atmospheric edge colors, winds on gas giants. Keep hull panel lines local to close inspection. | Compare galaxy, system and engineering zoom; inspect pole and longitude seams. Preserve procedural seed stability. |
| Terraforge | Original, crisp textural pixel art with legible silhouettes and top/side material differences. Richer lighting is a profile choice; never sand away the pixels. | Distinguish blocks at inventory size, in first person, and across chunk boundaries, with touch targets and low profile intact. |
| Sovereign / Containment | These source views use SVG maps and diagrams, not 3D terrain. Redesign chart fills, zoning and diagram substrates instead of applying realistic materials to the UI. | Use contrast checks and ordinary play zoom; overlays remain legible under graphics defaults. |

## Browser acceptance

Record per-scene first-load bytes, decoded/GPU allocation estimate, and P50/P95 browser frame time before and after at the same camera and resolution. Mipmap minified world textures; keep sRGB color separate from linear normal/roughness data. Prefer shared GPU resources and load only active scene packs. For disk-delivered textures, test KTX2 on representative desktop and touch devices; test the fallback and record the actual compressed format. A 2K PNG's download size is not its GPU memory. Preserve mobile support elsewhere; Scrapline itself is desktop-only.

Do not approve from a material sphere alone. Collect matched, uncropped gameplay shots at close, ordinary and distant views; include motion, glancing-angle surfaces, graphics presets and desktop/mobile equivalence where applicable. Visual quality, legibility and resource checks all gate release independently.

## First-party references

- [Insomniac: The Ultimate Trim](https://gdcvault.com/play/1022323/The-Ultimate-Trim-Texturing-Techniques)
- [Naughty Dog: Driving Innovation vehicle pipeline](https://media.gdcvault.com/GDC%2B2021/33713_GDC-2021-MatthewTJohns-ND.pdf)
- [Riot: The Art of VALORANT Map Environments](https://playvalorant.com/en-gb/news/dev/the-art-of-valorant-map-environments/)
- [Nixxes: Horizon terrain and building remaster](https://www.nixxes.com/project/horizon-zero-dawn-remastered/)
- [Mojang: Minecraft art team Q&A](https://www.minecraft.net/de-de/article/caves---cliffs--part-i--dev-q-a)
- [Khronos: KTX compression guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md)
