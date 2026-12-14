"""Render install icons from the canonical Trycord marks (Inkscape and Pillow)."""
from io import BytesIO
from pathlib import Path
from subprocess import run

from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "trycord-assets" / "app"


def render(name, square=False):
    svg = (ASSETS / name).read_text(encoding="utf-8")
    svg = svg.replace("var(--cutout, #FF4D24)", "#FF4D24").replace("currentColor", "#18191D")
    if square:
        svg = svg.replace(' rx="112"', "", 1)
    result = run(["inkscape", "--pipe", "--export-type=png", "--export-filename=-"],
                 input=svg.encode("utf-8"), capture_output=True, check=True)
    with Image.open(BytesIO(result.stdout)) as source:
        return source.convert("RGBA")


def png(image, name, size, opaque=False):
    out = image.resize((size, size), Image.Resampling.LANCZOS)
    if opaque:
        assert out.getchannel("A").getextrema() == (255, 255)
        out = out.convert("RGB")
    out.save(ASSETS / name, optimize=True)


app = render("trycord-app-icon.svg")
tile = render("trycord-app-icon.svg", square=True)
# The maskable safe zone is a centered circle covering 40% of the width.
center = (tile.width - 1) / 2
ink = [(x, y) for y in range(tile.height) for x in range(tile.width)
       if tile.getpixel((x, y))[0] < 130]
assert ink and all((x - center) ** 2 + (y - center) ** 2 <= (tile.width * .4) ** 2 for x, y in ink)
favicon = render("favicon.svg")
png(app, "trycord-pwa-192.png", 192)
png(app, "trycord-pwa-512.png", 512)
png(tile, "trycord-pwa-maskable-512.png", 512, opaque=True)
png(tile, "trycord-touch-180.png", 180, opaque=True)
# Keep older documents that still request the original address working.
(ASSETS / "trycord-apple-touch-icon.png").write_bytes((ASSETS / "trycord-touch-180.png").read_bytes())
favicon.save(ASSETS / "trycord-web-favicon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64)])
