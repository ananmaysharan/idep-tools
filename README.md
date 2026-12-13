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
