# Local pen rehearsal

December 17, 2026. Thirteen pen recordings from December 15 were used for development. One had circles only. The final take at 20:22 UTC was reserved for separate validation.

| Recorded checks | Before | After |
| --- | ---: | ---: |
| Correct loop count after each lift within the frame | 909/917 | 917/917 |
| Drawn circles recognized at the end | 110/111 | 111/111 |
| Takes with no leftover circle strokes after conversion | 11/13 | 13/13 |
| Original handwriting strokes retained | 803/803 | 803/803 |

The geometry check replays all ink before conversion. A return arc along a previous circle counts as part of that circle. One immediate correction had turned a circle into handwriting. A later correction had left an extra arc on screen. Both now travel with their original circle through conversion and undo when drawn before conversion.

Timing matters. In a separate chronological replay, one correction came after the circles had already turned into stickers. It stayed as a new stroke. On an explicit request to remove the extra mark, the local resolver matched the one stroke over the named sticker. Deleting it preserved all 11 stickers and all three text blocks. Asking for stickers again leaves stray marks untouched.

| OCR preparation | Correct blocks before → after | Median time to apply before → after |
| --- | ---: | ---: |
| No preparation | 36 → 36 of 36 | 452 → 360 ms |
| 160 ms head start | 35 → 36 of 36 | 118 → 122 ms |
| 600 ms head start | 36 → 36 of 36 | 1 → 1 ms |

These are paired runs on the same Mac using PencilKit and Paddle Small with the existing spelling hints. Each take used the pen input available at the first identifiable font command, or the full recording if the command had no pen offsets. Scoring ignored title hyphen spacing and line wrapping. Name order and case mattered. One early command previously used a provisional name before an isolated word check finished. The paired runs used a 500 ms verification window. After a separate CPU stress test, the editor now allows up to 1 second when the optical reader finishes first and the pen reader is still pending.

Timing starts at a simulated font command and ends at the app state change. Voice recognition, startup, rendering and the preparation head start are excluded. Each run started with warm readers and reused the optical cache across delays. The slowest foreground sample went from 1,031 to 1,268 ms. Expect some variability. These are repeated takes of one cover by one writer.

## Reproduce

From `idep-tools`, run `node live/server.mjs`. In a second terminal in that folder, run the following. The pen check prints recognized text locally. Keep that output private.

```sh
node --test tests/ink.mjs tests/live.mjs tests/realtime.mjs
node live/check-circles.mjs
node live/check-ink.mjs "$HOME"/Downloads/idep-pen-2026-12-15T0*.json \
  "$HOME"/Downloads/idep-pen-2026-12-15T1*.json \
  "$HOME"/Downloads/idep-pen-2026-12-15T20-04*.json
```

In chronological order, the expected final circle counts were 6, 7, 10, 6, 8, 8, 8, 11, 11, 8, 8, 8 and 12. The expected handwriting stroke counts were 69, 65, 66, 0, 67, 65, 68, 67, 70, 65, 66, 68 and 67. The pen check reports each change in loop count as a pair of stroke index and new count. Each sketch has a run of circles after handwriting, with one extra retrace at stroke 4 in take 4, stroke 82 in take 9 and stroke 67 in take 10. The commands exercise the current checkout. Baseline measurements were captured before the changes.

The synthetic check uses seed 823773, separate from the tuning seed. Across 800 sets of noisy, tilted ovals, it recognized 1,590/1,600 two-stroke loops and 1,574/1,600 retraced loops without leaving ink, up from 0 and 1 respectively. All 800 ordinary ovals and 3,200 negative cases passed in both versions. Negative cases cover crossed shapes, attached stems, open arcs and boxes. A single continuous loop with the ends touching is still the most reliable gesture.
