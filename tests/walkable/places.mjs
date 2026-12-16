#!/usr/bin/env node
/**
 * The walkable-places rule, as a suite the runner executes on every change.
 *
 * The rule itself lives in scripts/check-walkable-places.mjs. It was written as a pre-build check and
 * never wired into anything, so it failed silently for a week: it double-counted seven names that are
 * both a landmark and a Places row, and nothing ran it. This wraps it in the PASS/FAIL shape the
 * runner reads so it appears in every report and cannot go quiet again.
 */
import { spawnSync } from 'node:child_process'

const run = spawnSync('node', ['scripts/check-walkable-places.mjs'], { encoding: 'utf8' })
const out = `${run.stdout ?? ''}${run.stderr ?? ''}`
const ok = run.status === 0
const detail = out.trim().split('\n').map((l) => l.trim()).filter(Boolean).join(' | ').slice(0, 300)
console.log(`${ok ? 'PASS' : 'FAIL'}  walkable :: every Places row has a decision, and no two different names share a stand point${ok ? '' : ` - ${detail}`}`)
console.log(`${ok ? 'PASS' : 'FAIL'}  walkable :: ${detail || 'no output from the check'}`)
process.exit(ok ? 0 : 1)
