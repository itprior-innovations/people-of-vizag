#!/usr/bin/env node
/**
 * The single test entry point (build test convention v1).
 *
 * Runs every suite declared in test.config.json, writes reports/latest.json and reports/latest.txt in
 * the convention's shape, and exits non-zero on any failure or on a suite that reported zero tests -
 * an empty suite is a failure, not a pass. The report is always written, pass or fail, so a reader can
 * see what ran rather than trusting whoever ran it.
 */
import { spawnSync, execSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const cfg = JSON.parse(readFileSync('test.config.json', 'utf8'))
const started = new Date()
const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
const dirty = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout.trim() ? '-dirty' : ''
const stamp = (() => { try { return readFileSync('out/build.txt', 'utf8').split('\n')[0].trim() } catch { return cfg.build } })()
const build = stamp

const suites = []
let hardError = false

const naSuites = []
for (const [name, cmd] of Object.entries(cfg.commands || {})) {
  if (cmd === null) continue
  if (typeof cmd === 'object' && cmd.status === 'not_applicable') {
    naSuites.push({ name, status: 'not_applicable', reason: String(cmd.reason || '') })
    continue
  }
  const t0 = Date.now()
  // A suite that is not vitest prints its own PASS/FAIL lines, one per test, and says so by exit code.
  if (!/vitest/.test(cmd)) {
    const run = spawnSync('sh', ['-c', cmd], { encoding: 'utf8' })
    const out = `${run.stdout ?? ''}${run.stderr ?? ''}`
    const parsed = out
      .split('\n')
      .map((l) => l.match(/^(PASS|FAIL|SKIP)\s+\S+\s*::\s*(.+)$/))
      .filter(Boolean)
      .map((m) => ({ status: m[1] === 'PASS' ? 'passed' : m[1] === 'FAIL' ? 'failed' : 'pending', fullName: m[2].trim() }))
    const failures = parsed.filter((t) => t.status === 'failed').map((t) => ({ test: t.fullName, expected: '', actual: '', file: cmd }))
    if (parsed.length === 0 || run.status !== 0) hardError = true
    suites.push({
      name,
      passed: parsed.filter((t) => t.status === 'passed').length,
      failed: failures.length,
      skipped: parsed.filter((t) => t.status === 'pending').length,
      failures,
      ms: Date.now() - t0,
      tests: parsed,
    })
    continue
  }
  const run = spawnSync('sh', ['-c', `${cmd} --reporter=json --outputFile=/tmp/vitest-${name}.json`], { encoding: 'utf8' })
  let results = null
  try {
    results = JSON.parse(readFileSync(`/tmp/vitest-${name}.json`, 'utf8'))
  } catch {
    hardError = true
  }
  const tests = results?.testResults?.flatMap((f) => f.assertionResults ?? []) ?? []
  const failures = tests
    .filter((t) => t.status === 'failed')
    .map((t) => ({ test: t.fullName ?? t.title, expected: '', actual: (t.failureMessages ?? []).join(' ').slice(0, 300), file: '' }))
  const passed = tests.filter((t) => t.status === 'passed').length
  const skipped = tests.filter((t) => t.status === 'pending' || t.status === 'skipped').length
  if (tests.length === 0) hardError = true
  if (run.status !== 0) hardError = true
  suites.push({ name, passed, failed: failures.length, skipped, failures, ms: Date.now() - t0, tests })
}

const totals = suites.reduce(
  (a, s) => ({ passed: a.passed + s.passed, failed: a.failed + s.failed, skipped: a.skipped + s.skipped }),
  { passed: 0, failed: 0, skipped: 0 },
)
const result = hardError || totals.failed > 0 ? 'fail' : 'pass'

mkdirSync('reports', { recursive: true })
writeFileSync(
  'reports/latest.json',
  JSON.stringify(
    {
      build,
      started: started.toISOString(),
      duration_ms: Date.now() - started.getTime(),
      commit,
      environment: { node: process.version },
      all_tests: suites.flatMap(({ tests }) => (tests || []).map((x) => x.fullName || x.title || '')).join(' '),
      suites: [...suites.map(({ tests, ms, ...s }) => s), ...naSuites],
      totals,
      result,
    },
    null,
    2,
  ),
)
const lines = []
for (const s of suites) {
  for (const t of s.tests) lines.push(`${t.status === 'passed' ? 'PASS' : t.status === 'failed' ? 'FAIL' : 'SKIP'}  ${s.name} :: ${t.fullName ?? t.title}`)
}
for (const [w, why] of Object.entries(cfg.acknowledgements || {})) lines.push(`ACK  ${w}  ${why}`)
for (const n of naSuites) lines.push(`N/A  ${n.name}  ${n.reason}`)
lines.push(`RESULT ${result}  build ${build}  ${totals.passed} passed ${totals.failed} failed  ${naSuites.length} not applicable`)
writeFileSync('reports/latest.txt', lines.join('\n') + '\n')
console.log(lines.slice(-6).join('\n'))
process.exit(result === 'pass' ? 0 : 1)
