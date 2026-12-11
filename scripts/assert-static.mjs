#!/usr/bin/env node
/**
 * The static export must be publishable to GitHub Pages as it stands.
 *
 * Pages runs Jekyll, and Jekyll refuses to publish directories whose name starts with an
 * underscore. Next puts the whole app under out/_next, so without an empty .nojekyll at the
 * export root the page loads and every asset it asks for 404s: the site is dead while
 * index.html still returns 200 and build-id.txt still reads correctly.
 *
 * This runs as postbuild, so a build that would publish a dead site fails here instead of
 * going live. It writes the file rather than expecting it to survive in public/.
 */
import { existsSync, writeFileSync, statSync } from 'node:fs'

const OUT = 'out'
const missing = []
for (const p of [`${OUT}/_next`, `${OUT}/index.html`]) if (!existsSync(p)) missing.push(p)
if (missing.length) {
  console.error(`assert-static: export is incomplete, missing ${missing.join(', ')}`)
  process.exit(1)
}
writeFileSync(`${OUT}/.nojekyll`, '')
if (statSync(`${OUT}/.nojekyll`).size !== 0) {
  console.error('assert-static: out/.nojekyll is not empty')
  process.exit(1)
}
console.log('assert-static: out/.nojekyll written, out/_next present')
