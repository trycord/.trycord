# Relay: browser FPS research

The goal is to make the character and the game state easier to read without increasing
server work or adding an installer.

| Reference | What Relay should borrow | What stays out |
| --- | --- | --- |
| [Poxel.io official gameplay](https://www.youtube.com/watch?v=gnHtAXm_ssk) | Put detail into the first-person silhouette and team targets, but keep the arena legible while turning. | Copying voxel characters, maps, or the progression system. |
| [Shell Shockers: reticle controls](https://bluewizard.com/shell-shockers-update-eggstreme-sports/) and [pointer lock guidance](https://bluewizard.com/shell-shockers-bug-fix/) | Make the reticle and active controls obvious. Keep explicit mouse capture and keyboard/touch alternatives. | Requiring pointer lock just to open a mode. |
| [War Brokers performance FAQ](https://www.warbrokers.io/FAQ.html) | Let each player choose rendering quality, and keep the game window separate from chat. | Shipping more geometry, shadows, or effects to every device. |
| [Mini Royale: common issues](https://faraway.gitbook.io/faq/game-issues-and-bugs/common-bugs) | Test graphics and connectivity separately. They produce different symptoms and need different settings. | Treating a better graphics preset as a networking improvement. |

## Current implementation

Balanced renders a 640 × 360 canvas and adds segmented armor, head and neck
construction, forearms, knee joints, boots, and lit identifiers to nearby
robot players. The lower-detail mesh is reused beyond nine world units.
Ember has broader shoulders and a reinforced jawline; Frost has a narrower
profile and an antenna. Color is a second cue rather than the only one.
Performance uses the existing 480 × 270 canvas and coarse meshes throughout;
it is the default for touch-first devices. Graphics are saved in the player’s
browser, independent of the instance’s physics mode. Neither changes the
arena collision, score calculation, or the data exchanged with the server.

The HUD keeps real practice progress or the actual two team scores and clock
in a separate, readable strip. The minimap still shows only the player’s own
position and heading. Cosmetics have no range, damage, or scoring effect.

## Where to go next

Profile a ten-player scene while turning through walls, plus a landscape game
on a real iPhone and a lower-power Android phone. Compare p95 frame time,
first playable load, and visual readability at the same camera pose. If CPU
painting no longer holds up, evaluate a small GPU-backed renderer with a
depth buffer, batched meshes, and a lower render resolution setting. Keep
the existing lightweight path rather than switching engines preemptively.
[MDN's WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
covers the batching and smaller-buffer tradeoffs.
