# IDEP Tools

[Open the sticker generator](https://tools.idep.workers.dev/)

Make transparent PNGs of scanned paper dots. Adjust the palette, spacing, grain, opacity, and shadows. Shuffle generates a fresh layout. The back arrow returns to the previous one.

Presentation exports default to 1920 × 1080 for slides. Select 3840 × 2160 under the preview for a 4K PNG.

Open `public/index.html` in a browser to run locally. The generator runs entirely on your device and uses ABC Areal if installed, with Arial as a fallback.

The `tools` Worker in the `idep` Cloudflare account serves static files from `public/`. Cloudflare Workers Builds automatically deploys pushes to `main` with `npx wrangler deploy`. Other branches have preview builds disabled.

The former Workers `idep` and `idep-tools` in the personal account redirect old links. To change their destination, edit `legacy/redirect.js` and deploy with `npx wrangler deploy --config legacy/wrangler.jsonc --name <worker-name>` for each former Worker in the personal account.

## [Animation Lab](https://tools.idep.workers.dev/animation/)

Side to side animates one ball over a full round trip. Travel is a percentage of the width available after subtracting the diameter. Preview and export share the motion function in `public/animation/motion.js`.

The browser exports a single 1920 × 1080 loop. GIFs repeat indefinitely at 25 fps and can have a transparent background. MP4s use H.264 at 60 fps with the selected background. Enable repeat in the slide player for continuous video. MP4 requires a browser with WebCodecs H.264 encoding support.

Run `python3 -m http.server 8000 --directory public` and open http://localhost:8000/animation/ for local development. The worker uses vendored ES modules from gifenc 1.0.3 and mp4-muxer 5.2.2 with their MIT licenses in `public/animation/vendor/`.

Drop, paste, or choose a slide PNG to preview it behind the ball. The image stays in browser memory and fits the canvas without cropping. MP4s and opaque GIFs include the frame. Transparent GIFs export only the ball so you can place it over the original slide. Copy params puts the current settings and optional frame filename and dimensions on the clipboard as JSON.

## Neha’s animation settings

[Open the editable sequence](https://tools.idep.workers.dev/animation/?mode=dots&preset=neha) or [start at Lines on the local server](http://localhost:8000/animation/?mode=lines&preset=neha). The five tabs share one [settings file](public/animation/presets/neha.json). The sequence runs from Lines through Cone, Line zoom, Long cone and Dots. Each tab starts from the previous tab’s final frame.

- Keep `&preset=neha` in the URL to work in a separate copy. The five tab links do this automatically. **Exit** returns to your regular settings.
- Edits stay in your browser. **Restore preset** reloads all five tabs’ settings from the checked-in file. Use this after changing the file locally.
- To share a revision, open **Dots → Sequence settings → Save JSON** and save the export as `public/animation/presets/neha.json`. The file includes the editable settings for all five tabs. The renderer calculates the long cone’s tip and opening from the camera and radius.

## Lines

Open [Lines](http://127.0.0.1:8764/animation/?mode=lines) on the current local server, or use `/animation/?mode=lines` on your development port.

- **Cone length** sets the horizontal distance from the first point to the center of the opening. **Opening** sets the rim diameter. Both use slide pixels and resize the whole scene around the shared starting point.
- **Free** keeps the notebook drawing and four independent takes. Dragging the orange endpoint in the oval changes only the final flick. Enter **End X** and **End Y** in slide pixels for unrestricted placement, including outside the cone. Editing X/Y returns to the original full-stroke adjustment.
- **Surface** wraps each line around the invisible cone. Only the last half-turn bends toward the target. **Loop size** changes how far the line bows away from the axis before meeting the rim. **Irregularity** varies the pitch, slant and radius of the turns.
- In either mode choose **Edit path** to show the shaded cone. Drag the orange endpoint anywhere in the dotted oval. **End radius** runs from the center (0%) to the rim (100%). **End angle** runs clockwise from the right. The guide is hidden during playback and export.
- **End dots** above the timeline toggles paper stickers on all layers. Select a line for its own **End dot** checkbox, color palette, custom color and diameter. Each dot lands at pen lift. All dots lie on the flat base and share its projected oval shape, even at the rim. Dot settings carry across both modes and are saved with the scene.
- Select a layer to change its color using a swatch, the color picker or a six-digit hex code. Under **Marker**, **Jitter** adds smooth changes in width along each stroke. At 0% the original pressure, taper and grain remain. Width, jitter, ink and pressure apply to every layer. Each line has its own repeatable variation pattern.
- Each mode remembers its own endpoints and handle edits. Loop count, size, irregularity, color and timing are shared. Changing the loop count or choosing **New take** clears manual loop offsets for that line in both modes. **Undo** restores the previous edit.
- Drag a timing bar to move a line or enter Start and Draw times. Hold sets the pause after the last line. **Solo** plays or exports one line from pen down.
- The browser saves the scene locally. **Save settings** downloads JSON for use on another browser or port. Older scenes open in Free with the original dark ink. MP4 and GIF exports include the selected colors and omit editing guides.

## Cone

Open [Cone](http://127.0.0.1:8764/animation/?mode=cone) in the same browser and on the same port as Lines. It starts on the completed drawing with every saved layer and sticker, even if you last previewed one line in Solo. The outline has its own settings. Changes to Lines update the starting frame automatically.

- **Match Lines** fits the dashed outline to the original guide without resetting stroke style or timing. Length and Opening are in slide pixels. Depth is the oval width as a percentage of its height. Base Y positions the center vertically.
- **Width**, **Dash**, **Gap** and **Color** apply only to the new outline. Each stroke fits a whole number of repeats so the oval closes cleanly.
- Use **Order** to draw the two sides first, trace the base first or draw both together. Start delays the first dash, Draw sets the animation time, and Hold keeps the finished drawing visible.
- **First frame** and **Last frame** show the two endpoints of this sequence. Click a timeline bar to play from that part. GIF and MP4 exports include the completed Lines drawing and the new animation.

## Line zoom

Open [Line zoom](http://127.0.0.1:8764/animation/?mode=line-zoom) in the same browser and on the same port as Cone. The camera starts on the completed Cone frame. Edits in Lines and Cone carry through automatically. Camera settings save separately.

- **Zoom out** ranges from 1× to 8×. The default 2× move leaves the drawing in the left half of the slide. Use **Left**, **Center** or **Right** for a preset, or drag the preview to set the final position. **Pan X** and **Pan Y** give precise offsets from center in slide pixels.
- **Start**, **Move** and **Hold** set the pause before the camera moves, the move duration and the pause at the end. Click a stage to play from it. Adjust easing and motion blur under **Motion**.
- Export the camera move as a 1920 × 1080 MP4 or GIF. GIF supports a transparent background.

## Long cone

[Long cone](http://127.0.0.1:8764/animation/?mode=long-cone) starts on the last Line zoom frame. The second dashed outline starts at the original tip in its new camera position. **Length** measures the horizontal distance from that tip to the far oval’s center. **End radius** sets half the oval’s height in slide pixels. **Depth** controls its width and **Base Y** moves it vertically. Adjust Line zoom if you need more room on the right.

## Dots

[Dots](http://127.0.0.1:8764/animation/?mode=dots) starts with both outlines complete. The initial dots use the sticker colors from Lines. Both new tabs save independently and support MP4 and GIF export.

- Select a numbered dot or click **Last frame** and drag a dot. Click an empty spot in the far oval to move the selected dot there. **End X** and **End Y** measure offsets from the center as percentages of the available radius on each axis. Positions follow the oval when it changes shape.
- **Speed** controls all flights. **Dot speed** multiplies the selected dot’s speed. **Stagger** sets the time between launches in seconds. Set it to zero for a simultaneous launch.
- Click a colored timeline bar to play from that launch. Use **+ Dot** and **Remove** for one to twelve dots. Each dot lands flat on the base with the same perspective as the far oval.

Run `node tests/sequence-settings.mjs`, `node tests/long-cone.mjs`, `node tests/line-zoom.mjs`, `node tests/cone.mjs`, `node tests/lines.mjs`, `node tests/camera.mjs` and `node tests/motion.mjs` from the root.
