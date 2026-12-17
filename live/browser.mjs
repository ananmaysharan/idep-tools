import { chromium } from '../../wireframe/node_modules/playwright-core/index.mjs'
import { globSync } from 'node:fs'
import { homedir } from 'node:os'

// Use the project's Playwright runtime and an installed headless Chromium.
export function browserForChecks(args = []) {
  const installed = globSync(
    homedir() +
      '/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell',
  )
  return chromium.launch({ executablePath: process.env.CHROME || installed.sort().at(-1), args })
}
