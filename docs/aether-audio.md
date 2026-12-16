# Aether activity audio

Nightglass uses a reusable local Web Audio graph with effect and environment
gain buses. The existing oscillator envelopes and directional stereo pan are
unchanged. Text cues remain available even if sound cannot start.

Sound is off until the player turns it on. Game volume is local to this
browser and does not change call volume or multiplayer state. Hiding the
document stops the active cues; opening the game menu or leaving the game
closes the graph. Resuming the game lets the player enable sound again. Rapid
cues are throttled and the mixer bounds concurrent voices. The environment
bus can be reused by future activities; there is no ambient playback,
occlusion, reverb, or distinct bus sliders in this slice.

Build the frontend and run `CHROME_BIN=/path/to/chromium node
frontend/scripts/qa/aether-audio.cjs` with `playwright-core` available. This
checks the authenticated solo route and actual browser audio nodes, not
speaker output, audio latency, or sound quality on physical devices.
