# Scrapline Art Bible

This is the controlling Scrapline art and VFX brief. It supersedes earlier directions to pursue gritty industrial realism for this Activity. Other Aether Activities keep their own art direction. Aether may get reusable render and VFX improvements, but the palette and effects recipes belong to Scrapline.

## Look and priorities

- Match the owner's classic references: thin cyan lights around a dark build grid, solid bright modular bodies, white tapered aerofoils whose edges take the player's paint, and shrouded propulsion with a clear working direction. The parts should read when seen from the chase camera. Saturated trim and smooth shells come before microdetail.
- Use classic Robocraft's clear construction/navigation and colorful combat. Modernize shaders, lighting, response, and effect layering instead of trying to make it photographic. Avoid rust, camouflage, rivets, military-grounded silhouettes, visual noise and indiscriminate bloom. Use original or properly licensed assets; reference pictures are not assets.
- Prioritize a coherent family of cubes, wedges, slopes, corners, curves/prisms, beams and aero parts. Use intentional silhouette and integrated joints for wheels, tracks, hover blades, thrusters, rotors, legs, reactors and shields. Keep mount sizes exact and smooth parts visually compatible.
- Keep environment silhouettes colorful and legible: sculpted rock and terrain, clean technological structures and distinctive landmarks, visual contrast between teams and effects, enough lighting for the shape to remain readable. Use appropriate PBR, anti-aliasing, shadows, reflections and atmospheric depth. Do not mask readability issues with dirt or fog.

## Scale, hulls and paint

- The intended construction standard is 0.325 m. Keep a complete vehicle the
  same size when comparing grids. Design the small structural parts around one
  half-cell; larger equipment reserves multiple cells. Tires, lift surfaces
  and propulsion should shape the overall silhouette rather than disappear
  into the hull. Do not depict an experimental editor as a deployed save format.
- Build the silhouette before adding surface detail. Use low wedges for
  leading edges and matching corners to turn those edges. Make structural
  faces read as smooth satin painted armor or ceramic composite, not stone.
  At driving distance a continuous painted panel should read first and its
  joints second. Use narrow trim and shallow bevels; no thick black seams,
  large bolts or noisy maps. Paint belongs to coherent patches and edge strips.
- For hangar images, use indirect fill and one clear key to show hull curves.
  Keep deck lighting useful for alignment rather than tracing every surface in
  cyan. Show an eye-level construction shot as well as a chase or inspection
  shot. Use identical lighting and framing for before/after decisions.
- Use the original [Steam Workshop captures](https://steamcommunity.com/sharedfiles/filedetails/?id=371274837)
  for in-bay scale and controls, this [small-block aircraft](https://steamcommunity.com/sharedfiles/filedetails/?id=353309552)
  for silhouette, and this [desert volley](https://steamcommunity.com/sharedfiles/filedetails/?id=364503298)
  for effect and landscape readability. [Sequel captures](https://steamcommunity.com/app/1991140/screenshots/)
  guide large clean panels and shrouded hardware only. No reference screenshot
  or proprietary component is used as a game asset.

## Energy language and VFX

- Weapon silhouettes must read as fictional energy machines: dedicated luminous core/emitters, rotating mounts, charge-responsive emissive regions, distinct colors, and brief light contribution on release. Rapid pulses need a tight white-hot core, colored close envelope, short directional trail and compact contact response. No plain colored marble.
- Plasma: turbulent bright central mass, soft colored envelope, residual trail energy, radial burst and shockwave. Rail: strong progressive charge, fast narrow directional tracer and tightly focused impact. Beam: coherent bright core and quieter outer glow, animated fluctuations, exact target endpoint and sustained contact. Guided: actual trajectory trails, propulsion glow and clear moving silhouette. Arc: short branching paths anchored to real targets, reduced flicker. Repair: separate support hue, local restoration effects only when a part is actually restored. Heavy artillery and defensive emitters must get identifiable replayable rhythms when their real gameplay lands.
- Remove visual and functional contribution when a component fails. Local damage calls for energy, sparks and (where appropriate) some smoke; a detached section should keep its shape. Escalate large destruction through separate mechanical failures and energy events rather than one repeated explosion. Propulsion visuals must follow the actual thrust, motion, surface and part state.
- Aether target: pooled bounded particle budgets; GPU simulation where supported and CPU fallback; camera-facing sprites and mesh particles, ribbons and exact beams, animated sprite sheets, additive and alpha blending, depth-aware soft intersections, turbulence and inherited velocity, optional collision, shape and opacity curves, distance LOD. Scene-owned effects must never generate gameplay damage. Tone mapping/exposure, thresholded HDR bloom and local lighting are separate features, not synonyms for an additive halo.
- Keep all cosmetic particle work on the client. Reduce motion and flashing on request, and enforce hard bounds under simultaneous bursts.

## Acceptance and current limits

Before calling an art pass complete, compare actual Workshop frames, close-up parts and playable scenes beside the owner's references. Test idle, charge, release, travel and impact in game; use a developer-only VFX area with slow motion and more than one light setup. Profile actual client timings, draw calls, particle count and memory; do not infer client GPU performance from software screenshots. Test destruction and restart/reload so state-driven effects do not survive a torn-down viewport. Do not remove any functional construction or combat mechanics to obtain attractive captures.

The current local slice verifies the cyan Workshop, reference-shaped aerofoils and shrouded thrusters, player paint and mirroring, Red Basin, and one mounted energy weapon with travel, pooled glow and localized impact. The WebGL2 review now verifies selective HDR bloom and key shadows alongside this combat loop. It does not provide a WebGPU particle simulation, a complete prop/weapon library, a complete dedicated VFX lab, shield objectives/team combat, or a full graphical reconstruction. Track these as open items, not as visual promises.
