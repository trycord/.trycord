# Emberglass rollout

Emberglass is a material hierarchy for the existing Trycord interface. It
does not replace the Ember, Slate, Paper, Dark/Light/System or custom palette
choices. Manrope, Lucide, density, font size and accent choices still come
from the existing systems. The canonical orange stays #FF4D24.

- Solid: primary reading surfaces, particularly message scroll areas.
- Smoked: navigation rails, member/details areas, voice and portal chrome.
- Frosted: contextual menus and dialogs. No live blur on the reading plane
  or mobile. The dialog scrim itself is never blurred.
- Illuminated: current navigation and selected states.
- Clear: decorative layers only, with no pointer interception.

Appearance retains the existing Panel surfaces choices. The quality control
sets real blur/illumination limits and the Custom slider changes floating
panel blur. Minimal, high contrast, Solid, reduced transparency and
data-saving states remove live blur; reduced-motion mode also suppresses
entrance motion. Profile ambience can be hidden on the viewing device without
changing the other account's published profile.

The previous marketplace is primarily community templates and theme import
is separate. These design changes add no installable marketplace content and
do not expand permissions, activity statistics, payments, or uploads. The
first Personal Spaces workflow must be tested separately with distinct
owner, friend and visitor sessions. New shop listings, custom layout packs,
shared-element navigation and app-wide surface-by-surface visual sign-off
remain out of scope for this foundation pass.

Browser validation (local test instance; no production traffic):

    npm --prefix frontend run build
    CHROME_BIN=/path/to/chromium node frontend/scripts/qa/emberglass.cjs

The QA script requires `playwright-core`. It records the actual computed
filter and message pane paint, initial layout, preference persistence, and
35 animation-frame spacings during an automated scroll. Timings are fixture
results, not a physical-device or messaging-latency benchmark.

## Official material and token contract

Emberglass is Trycord's default design language; Emberframe controls which
regions each destination mounts. Existing appearance preferences still
control contrast, tint, font and effect quality. Do not fork either system
for an individual workspace.

| Material | `data-eg-material` | Suitable surfaces |
| --- | --- | --- |
| Obsidian Solid | `obsidian-solid` | Chat history, long text and editor canvas |
| Smoked Glass | `smoked-glass` | Navigation and persistent secondary controls |
| Frosted Glass | `frosted-glass` | Floating dialogs and menus; apply once per stack |
| Ember Glass | `ember-glass` | Selected navigation and active controls |
| Crystal Glass | `crystal-glass` | Decorative, pointer-transparent overlays |

The existing short names remain compatible. Use `--eg-background`,
`--eg-surface-raised`, `--eg-text`, `--eg-text-secondary`, and the interaction
and status roles instead of raw palette swatches. Use the existing Manrope
and monospace font tokens, semantic headings and Lucide icons. Add
`data-eg-interactive` to opt into shared hover, press, selection and focus on
a custom control. Apply native interaction semantics independently; styling
does not make a div keyboard-accessible or disable an element.

Emberglass spacing uses 4 px increments; use `--eg-space-*` and named
`--eg-radius-*` for new surfaces. Use `--eg-layer-*` inside a workspace's
stacking context rather than using a larger arbitrary z-index. Existing
game fullscreen and application overlay stacking are independent migration
steps. Use `--eg-feedback`, `--eg-component`, `--eg-popover`,
`--eg-panel` and `--eg-workspace` with `--eg-ease`; never wait for a visual
transition before changing route, focus, or interaction state.

Balanced uses 8 px blur on eligible desktop overlays; Enhanced uses 16 px
and Ultra uses 24 px. The 32 px atmospheric token is reserved rather than
enabled by default. Custom still respects the existing saved blur slider.
Small screens, opaque modes and unsupported engines never receive live blur.
Theme Studio, scoped community theming, a full centralized component
migration, and device-level performance sign-off are tracked separately.

## Continuous surfaces and edge lighting

Discovery and template browsing share a continuous reading plane with simple
result separators. A call has one participant/media stage and a separate
control deck. Device selection is available inside an explicit disclosure
rather than filling the default call view. Chat message bubbles and grouping
are unaffected.

The workspace accent is clipped to the upper 44–116 CSS pixels, separate
from the content background. Navigation uses smoked surfaces; wider shadows
and a visible rim are reserved for floating overlays. Reduced-transparency,
high-contrast and minimal settings still win over decorative treatments.

Call rooms have a full-viewport flame visualizer under the smoked UI.
Its gradient swells with the existing local voice meter: unmuted mic
and audible peer tracks only, no extra capture or audio uploads. Frost
uses icy blue and Ember stays warm. The profile fallback keeps a small
decorative plume, not an audio visualizer. Reduced motion keeps a static
flame; minimal, solid, or reduced-transparency modes suppress it.
Call actions share width, height, radius and spacing, with short phone
labels and stable accessible names.
