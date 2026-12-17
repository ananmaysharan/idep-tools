# Sticker generator

Unzip the whole folder and keep it in place. In the Figma desktop app, open a Design file and choose Plugins → Development → Import plugin from manifest… Select the included manifest.json. Each teammate imports it once on their own computer.

Run Sticker generator from Plugins → Development. Choose Single stickers and click a color to add one movable layer at the center of the active slide or Design viewport. Repeated clicks stack at the center. For a full pattern, choose Pattern, adjust the preview, then click Insert stickers.

- In Design, the plugin creates a transparent frame at the selected size. Double-click a dot to select it inside the frame, then drag. On Mac, Command-click also selects a nested layer.
- In Slides, focus one slide before inserting. The plugin adds a transparent 1920 × 1080 frame at the slide origin. Double-click a sticker to move it independently.
- Each sticker uses a transparent image fill, rendered at 2× up to 4096 × 4096 pixels. Its paper, dye and shadow move together. Opacity is editable on the layer.
- Shuffle changes the preview. Inserting again creates new layers and preserves earlier edits. Undo removes the latest insertion.

## Cutouts

Place a full-bleed photo on your slide. Select the photo, open **Cutouts**, and choose a frame color. The checkerboard shows where the photo will appear. **Insert cutouts** adds one PNG layer. **Save PNG** saves the same overlay separately. Neither includes the photo.

Cutouts starts with the same layout as Pattern. Adjust the count, diameter and clustering, or choose a corner under **Distribution**. **Bottom right** with 180 holes at 70 px gives a dense corner with scattered openings across the slide. Edge grain and inner shadow affect the rim. For a clean cut, set both to zero. Frame opacity starts at 100% and is independent of sticker opacity.

Slides uses 1920 × 1080. A selected full-slide photo gets the overlay directly above it so titles can stay in front. Otherwise the overlay goes on top of the slide. In Design, choose the format that matches your photo or frame. The overlay aligns to a matching, unrotated image rectangle in a regular frame or on the page. It can also go inside a matching standard frame. Without a match, it appears at the center of the viewport.

## Resize one sticker

Select one sticker in Figma. For a dot inside a pattern, double-click through the frame to select the dot. In **Pattern** or **Single stickers**, enter a diameter in **Selected sticker** and click **Resize**, or press **2×** to double it. To place a new large sticker, set **Diameter** in **Single stickers** before clicking a color.

Individual diameters range from 40 to 1920 px. The Figma layer includes transparent space around the colored circle for the shadow, so its width is larger than the diameter. Resizing redraws the surface and shadow around the same center. It preserves layer opacity, rotation and the rest of the pattern. Figma's own resize handles stretch the existing image.

To refresh a sticker made with the earlier renderer, select it and click **Resize** at its current diameter. Large stickers show more paper fibers. The shadow stays close to the cut edge as the diameter increases.

New stickers remember their color, grain, lighting and random seeds. Older stickers with their original layer names use the color in the name and the current grain and shadow settings on the first resize. Their exact texture will change.

The plugin works offline. This desktop copy is independent of the web app and does not auto-update.
