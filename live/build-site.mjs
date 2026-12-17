// Wrangler runs this on Linux. Only publish the UI and the worker entry points.
// The cover image, models, pen SDK, Mac code and credentials stay off the site.
import { cp, mkdir, readdir, rm } from 'node:fs/promises'
const site = new URL('../public/live/', import.meta.url)
const ui = new URL('./ui/', import.meta.url)
await rm(site, { recursive: true, force: true })
await mkdir(site, { recursive: true })
for (const name of await readdir(ui)) {
  if (/^[\w.-]+\.(html|css|m?js)$/.test(name)) await cp(new URL(name, ui), new URL(name, site))
}
await cp(new URL('./hosted/wire/', import.meta.url), new URL('wire/', site), { recursive: true })
