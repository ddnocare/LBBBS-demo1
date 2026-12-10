const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9217
const BASE = `http://127.0.0.1:${PORT}`
const TOKEN = 'ops-test-token-123'
const DB = path.join(__dirname, 'ops-auth.sqlite')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB, LB_OPS_TOKEN: TOKEN },
    stdio: 'ignore'
  })
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start')
})

after(() => {
  try { child && child.kill('SIGTERM') } catch (e) {}
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
})

test('metrics and health require ops token when configured', async () => {
  for (const p of ['/metrics', '/api/health', '/api/ready']) {
    const denied = await fetch(BASE + p)
    assert.equal(denied.status, 401, p)
    assert.equal(denied.headers.get('access-control-allow-headers').includes('X-Ops-Token'), true)
  }
  const metrics = await fetch(BASE + '/metrics', { headers: { 'X-Ops-Token': TOKEN } })
  assert.equal(metrics.status, 200)
  assert.match(await metrics.text(), /# TYPE lbbbs_http_requests_total counter/)

  const health = await fetch(BASE + '/api/health', { headers: { Authorization: 'Bearer ' + TOKEN } })
  assert.equal(health.status, 200)
  const body = await health.json()
  assert.equal(body.data.db.ok, true)
  assert.equal('path' in body.data.db, false)
  assert.equal(body.data.rateLimit.max, undefined)
})
