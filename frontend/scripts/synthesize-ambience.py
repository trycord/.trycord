"""Regenerate Trycord's original ambient loops (Python stdlib + FFmpeg)."""
from pathlib import Path
import math
import struct
import subprocess
import tempfile
import wave

RATE, SECONDS = 32000, 12
OUT = Path(__file__).resolve().parents[1] / "assets" / "music"
TRACKS = {
    "ember-room": (48, 55, 60, 64, 67),
    "quiet-orbit": (45, 52, 57, 60, 64),
    "first-light": (50, 57, 62, 66, 69),
}
TAU = math.tau
OUT.mkdir(parents=True, exist_ok=True)
for index, (name, notes) in enumerate(TRACKS.items()):
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / "source.wav"
        with wave.open(str(source), "wb") as wav:
            wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            samples = bytearray()
            for sample in range(RATE * SECONDS):
                t = sample / RATE
                value = 0.0
                for voice, pitch in enumerate(notes):
                    hz = 440 * 2 ** ((pitch - 69) / 12)
                    phase = TAU * hz * t
                    breath = 0.67 + 0.23 * math.sin(TAU * t * (voice % 2 + 1) / SECONDS + voice + index)
                    value += (math.sin(phase) + 0.16 * math.sin(phase * 2 + voice)
                              + 0.07 * math.sin(phase * 3)) * breath * (0.075 - voice * 0.01)
                fade = min(1.0, t / .5, (SECONDS - t) / .5)
                samples.extend(struct.pack("<h", round(value * fade * 32767)))
            wav.writeframes(samples)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-map_metadata", "-1",
                        "-c:a", "libmp3lame", "-b:a", "64k", str(OUT / (name + ".mp3"))], check=True)
