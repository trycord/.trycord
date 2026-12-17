# Personal Spaces: first local slice

Turn on **Administration → Features and availability → Personal Spaces**.
The default is off. Turning it off blocks publishing and removes the space
from the detailed profile payload; it does not delete published settings.

**Settings → Profile → Profile Studio** supports text and HTTPS link widgets,
two layouts, three palette choices, drag/keyboard ordering, undo/redo,
phone-width and audience previews, local drafts and publishing. New widgets
start private. The profile-level visibility gate still governs whether another
account can open a profile. Eligible viewers get only their permitted widgets,
with no visibility flags or IDs for excluded widgets. No script, embeds, remote
image fetches, external player, or marketplace code is accepted.

The nullable migration preserves existing bio, banner, decoration, tags and
profile music. Owner exports include the published configuration. Account
erasure clears it. Older clients without the new card keep their existing
behavior, as do community-specific compact profiles.

**Not implemented**: widget resizing, additional layers/media, presets,
scheduling, marketplace packs, activity widgets, compact card parity, selected
users/shared-community audiences, or federation of Personal Spaces. Desktop and
emulated phone widths are not physical-device or GPU measurements. Before this
slice, the lazy ProfilePages JavaScript was 3,621 gzip bytes; in the local
fixture it is approximately 6,000 gzip bytes, with approximately 1 KiB of CSS.
The visitor does not need a second network request for their projected widgets.

To verify: build the frontend, run `node --test backend/tests/integration/personal-space.test.js`,
then `CHROME_BIN=/path/to/chromium node frontend/scripts/qa/personal-space.cjs`
with `playwright-core` installed. The browser test uses a disposable local
instance and covers owner draft/publish and visitor viewing.
