# Relay client material packing

The old WebGL2 material array allocated five full RGBA8 layers, including a neutral layer the shader never sampled. It submitted 320 KiB at level zero and used a nominal 426.7 KiB across its complete mip chain. That exceeded the existing strict **<96 KiB base upload** test.

The new layout submits four 128×128 shade-only layers in R8, two exact oxide flags packed into one-bit texels in R8UI layers, and two half-resolution coverage channels in R8. At native LOD every original shade and oxide sample round-trips exactly. At minification, the oxide uses area-averaged coverage and a mip chain. The shader blends native bits into coverage at the first LOD transition; the original 128-pixel shade retains its mip filtering and anisotropy.

| Layout | Base WebGL uploads | Nominal including mips |
|---|---:|---:|
| Original | 320 KiB | 426.7 KiB |
| Packed | 76 KiB | 100.0 KiB |

76 KiB is the actual sum of the three supplied texImage3D byte arrays: 65,536, 4,096 and 8,192 bytes. 100 KiB is calculated from format/level sizes, not measured VRAM residency. No texture dimensions or tested limit were reduced, and no optional compression extension is required. Material shade/oxide roles and every native sample remain intact. Geometry and server work are unchanged.

## Comparison

A/B fixture: both trees render actual Relay arena scenes with WebGL2 at 720×450, at level and oblique views in all four existing server arenas and the local Foundry sector. Both used Chromium software rendering. No color channel differed by more than 9/255 across the ten matched comparisons. The largest mean absolute color-channel difference was 0.105/255; the largest fraction of pixels differing by more than five channel values was 0.620%, in Ember Yard. Four shots were pixel-identical and most differences were isolated oxide filtering variations. Renderer error was zero. Logs include one-off render/readback times but are not throughput or physical-GPU claims.

The local Practice diagnostics and adaptive raster percentage are separate settings, off by default. Selected High/Ultra detail is not lowered by adaptive scaling. Effects such as HDR shadows, reflections, volumetrics and a shared WebGPU renderer are **not** included in this stage. Nothing is rendered on the server.

```sh
cd frontend
CHROME_BIN=<Chromium> node scripts/qa/relay-material-atlas-ab.cjs /tmp/relay-material-capture
```
