# Aether turn feedback

Containment and Sovereign use the existing browser-only Aether audio mixer
for optional turn and outcome feedback. The controls opt in per play session,
without creating an audio context or playing sound on arrival. Each game has
its own short synthesized motif. Existing text and status indicators remain
the source of game information; the cues do not change simulation, save data,
voice, or permission checks. Opening the game menu releases the mixer.

To exercise both authenticated solo routes on a disposable SQLite server,
build the frontend, then run `CHROME_BIN=/path/to/chromium node
frontend/scripts/qa/aether-turn-audio.cjs` with `playwright-core` available.
