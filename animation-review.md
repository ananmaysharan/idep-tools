# Reviewing a camera move

Open the [camera path](http://localhost:8764/animation/?mode=zoom#path). Choose **Preview** to see the current shot. The arrow keys step through the animation in 1/60-second increments.

## Edit the path

- Drag empty space to orbit. Shift-drag to pan and scroll to zoom. **Reset view** restores the editor viewpoint.
- Drag a point across the slide or drag the curve between points to add a bend. Drag the orange arrow to change height. For exact placement, enter X, Y and Height in the upper right.
- **Undo** reverses one path edit. **Reset** restores the entire shot. Copy the settings before reloading if you want a record of your changes.

## What to look for

1. **Opening** — Compare at 1920 × 1080 against the slide PNG. Keep the word at its original position while changing the shot. Check the typeface is installed locally before adjusting the camera.
2. **Turn** — Watch the baseline and left margin. The word should stay level as the camera descends and moves left. Check the height in the path view.
3. **Landing** — Choose the final inset and zoom with the word still readable on the left. Check motion blur during playback and make sure the type is sharp at rest.
4. **Repeat** — Use **Copy params** to keep a record of the settings. Run `node tests/camera.mjs` and `node tests/motion.mjs` from the repo after changing the path or timing.

## Reference

In [Al Monk’s Rex film](https://x.com/almonk/status/2128540500143849507), watch 8.5–13 seconds. The pixel pattern gives way to the full terminal window. The angle carries through the change of scale. Around 16–21 seconds, focus separates panels and the pulse continues over the cut to black.

[The studio breakdown](https://x.com/almonk/status/2128782424326738428) shows the camera, material and rendering passes. For a single word, keep the live type on a projected plane. Use the same clock and camera pose for the animation and inspection view. Keep the slide white and the camera facing straight down. Sample several positions during the shutter interval for motion blur.
