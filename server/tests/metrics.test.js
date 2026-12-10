const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const ROOT = path.join(__dirname, '..', '..')
const ENABLED_PORT = 9213
const DISABLED_PORT = 9214
const ENABLED_DB = path.join(__dirname, 'metrics.sqlite')
const DISABLED_DB = path.join(__dirname, 'metrics-disabled.sqlite')
let enabledChild, disabledChild

function start(port, dbFile, metricsEnabled) {
  for (const f of [dbFile, dbFile + '-wal', dbFile + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), LB_DB_PATH: dbFile, LB_METRICS_ENABLED: String(metricsEnabled) },
    stdio: 'ignore'
  })
  return child
}

async function waitReady(base) {
  for (let i = 0; i < 300; i++) {
    try { await fetch(base + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start: ' + base)
}

function stop(child) {
  if (!child) return
  try { child.kill('SIGTERM') } catch (e) {}
}

before(async () => {
  enabledChild = start(ENABLED_PORT, ENABLED_DB, true)
  disabledChild = start(DISABLED_PORT, DISABLED_DB, false)
  await Promise.all([
    waitReady(`http://127.0.0.1:${ENABLED_PORT}`),
    waitReady(`http://127.0.0.1:${DISABLED_PORT}`)
  ])
})

after(() => {
  stop(enabledChild)
  stop(disabledChild)
  for (const dbFile of [ENABLED_DB, DISABLED_DB]) {
    for (const f of [dbFile, dbFile + '-wal', dbFile + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  }
})

test('metrics endpoint exposes Prometheus counters, histogram and in-flight gauge', async () => {
  const base = `http://127.0.0.1:${ENABLED_PORT}`
  await fetch(base + '/api/products')
  await fetch(base + '/api/not-found')

  const res = await fetch(base + '/metrics')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') || '', /text\/plain/)
  const text = await res.text()
  assert.match(text, /# TYPE lbbbs_http_requests_total counter/)
  assert.match(text, /lbbbs_http_requests_total\{method="GET",route="GET \/api\/products",status="200"\} [1-9]\d*/)
  assert.match(text, /# TYPE lbbbs_http_errors_total counter/)
  assert.match(text, /lbbbs_http_errors_total\{method="GET",route="unmatched",status="404"\} [1-9]\d*/)
  assert.match(text, /# TYPE lbbbs_http_request_duration_seconds histogram/)
  assert.match(text, /lbbbs_http_request_duration_seconds_bucket\{method="GET",route="GET \/api\/products",le="\+Inf"\} [1-9]\d*/)
  assert.match(text, /# TYPE lbbbs_in_flight_requests gauge/)
  assert.match(text, /lbbbs_in_flight_requests \d+/)
})

test('metrics endpoint is disabled by configuration', async () => {
  const res = await fetch(`http://127.0.0.1:${DISABLED_PORT}/metrics`)
  assert.equal(res.status, 404)
  const body = await res.json()
  assert.equal(body.error.code, 'not_found')
})
