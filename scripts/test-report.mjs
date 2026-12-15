#!/usr/bin/env node
/**
 * Run the suite and keep the report in the repo.
 *
 * A build without its tests and a passing run does not get shown, so the run has to leave something
 * behind that a reader can check without trusting whoever ran it: what ran, when, on which commit,
 * and whether it passed. This writes reports/tests-last.md every time, pass or fail, and exits with
 * the runner's own code so a failing run cannot be mistaken for a green one.
 */
import { execSync, spawnSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
const dirty = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout.trim() ? '-dirty' : ''
const when = new Date().toISOString()
const run = spawnSync('npx', ['vitest', 'run', '--reporter=basic'], { encoding: 'utf8' })
const out = `${run.stdout ?? ''}${run.stderr ?? ''}`
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')
const clean = strip(out)
const files = clean.match(/Test Files\s+(.+)/)?.[1]?.trim() ?? 'unknown'
const tests = clean.match(/Tests\s+(.+)/)?.[1]?.trim() ?? 'unknown'
const failed = run.status !== 0
const failures = clean
  .split('\n')
  .filter((l) => /^\s*(FAIL|×)/.test(l))
  .slice(0, 40)
  .map((l) => l.trim())

mkdirSync('reports', { recursive: true })
writeFileSync(
  'reports/tests-last.md',
  `# Last test run

- when: ${when}
- build: \`${sha}${dirty}\`
- runner: \`npx vitest run\` (npm test)
- result: **${failed ? 'FAIL' : 'PASS'}**
- files: ${files}
- tests: ${tests}

${failures.length ? `## Failures\n\n${failures.map((f) => `- ${f}`).join('\n')}\n` : 'No failures.\n'}
## What this suite covers

- the arrival rules: exact stand points, the clearance floor, no nudging off a wall, the sight line
- the frontage geometry: distance to a plot's footprint in its own frame, including rotation
- the stands record: finite coordinates, provenance (rule, distance, build) on every generated stand,
  a readable reason for every row refused for want of one
- the venue records: a record line on every row, a source or a stated reason there is none, a stated
  reason wherever a record refuses its marker, no invented coordinate
- the places list against the records: no row under a name the records decided was wrong
`,
)
process.stdout.write(clean.split('\n').slice(-8).join('\n') + '\n')
process.exit(run.status ?? 1)
