# IDEP Tools

[Open the sticker generator](https://idep.ananmay01.workers.dev/tools/stickers/)

Make transparent PNGs of scanned paper dots. Adjust the palette, spacing, grain, opacity, and shadows. Shuffle generates a fresh layout. The back arrow returns to the previous one.

Presentation exports default to 1920 × 1080 for slides. Select 3840 × 2160 under the preview for a 4K PNG.

Open `public/tools/stickers/index.html` in a browser to run locally. The generator runs entirely on your device and uses ABC Areal if installed, with Arial as a fallback.

The Cloudflare Worker `idep` serves static files from `public/`. Deploy from the repository root with `npx wrangler deploy` using the personal Cloudflare account.

The old `idep-tools` Worker only redirects existing links. Deploy it separately with `npx wrangler deploy --config legacy/wrangler.jsonc` if the destination changes.
