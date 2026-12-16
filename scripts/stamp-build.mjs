#!/usr/bin/env node
/**
 * Stamp the build so a test report can be tied to the artefact it describes.
 *
 * The stamp is the release id (`vizag-<version>`), not the git sha, because the report and the config
 * both have to name the same build and a sha changes every commit - a report could never match a
 * config that was committed with it. The sha still travels in the report's own `commit` field, and the
 * live site's meta tag keeps its sha, so the two can be tied together when it matters.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const id = `vizag-${pkg.version}`
if (!existsSync('out')) mkdirSync('out')
writeFileSync('out/build.txt', `${id}\n`)
// build-id.txt carries the commit, and it is the file a person reads to check what is live. It has to
// be written by the build, because the deploy copies out/ with --delete: a file that only ever existed
// in the gh-pages branch was removed by the next deploy (it went on 15 Dec and nobody noticed).
const sha = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'
writeFileSync('out/build-id.txt', `${sha}\n`)
console.log(`stamped out/build.txt ${id} and out/build-id.txt ${sha}`)
