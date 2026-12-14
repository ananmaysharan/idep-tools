# Sticker generator

Unzip the whole folder and keep it in place. In the Figma desktop app, open a Design file and choose Plugins → Development → Import plugin from manifest… Select the included manifest.json. Each teammate imports it once on their own computer.

Run Sticker generator from Plugins → Development. Choose Single stickers and click a color to add one movable layer at the center of the active slide or Design viewport. Repeated clicks stack at the center. For a full pattern, choose Pattern, adjust the preview, then click Insert stickers.

- In Design, the plugin creates a transparent frame at the selected size. Double-click a dot to select it inside the frame, then drag. On Mac, Command-click also selects a nested layer.
- In Slides, focus one slide before inserting. The plugin adds a transparent 1920 × 1080 frame at the slide origin. Double-click a sticker to move it independently.
- Each sticker uses its own transparent 2× image fill. Its paper, dye and shadow move together. Opacity is editable on the layer.
- Shuffle changes the preview. Inserting again creates new layers and preserves earlier edits. Undo removes the latest insertion.

The plugin works offline. This desktop copy is independent of the web app and does not auto-update.
