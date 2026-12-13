# IDEP Tools

[Open the sticker generator](https://tools.idep.workers.dev/)

Make transparent PNGs of scanned paper dots. Adjust the palette, spacing, grain, opacity, and shadows. Shuffle generates a fresh layout. The back arrow returns to the previous one.

Presentation exports default to 1920 × 1080 for slides. Select 3840 × 2160 under the preview for a 4K PNG.

Open `public/index.html` in a browser to run locally. The generator runs entirely on your device and uses ABC Areal if installed, with Arial as a fallback.

The `tools` Worker in the `idep` Cloudflare account serves static files from `public/`. Cloudflare Workers Builds automatically deploys pushes to `main` with `npx wrangler deploy`. Other branches have preview builds disabled.

The former Workers `idep` and `idep-tools` in the personal account redirect old links. To change their destination, edit `legacy/redirect.js` and deploy with `npx wrangler deploy --config legacy/wrangler.jsonc --name <worker-name>` for each former Worker in the personal account.
