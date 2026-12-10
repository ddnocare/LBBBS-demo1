const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9215
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'migrations.sqlite')
let child

function clean() {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
}

function start() {
  return spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB },
    stdio: 'ignore'
  })
}

async function waitReady() {
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start')
}

async function stop(target) {
  if (!target) return
  await new Promise(resolve => {
    const timer = setTimeout(resolve, 2000)
    target.once('exit', () => { clearTimeout(timer); resolve() })
    try { target.kill('SIGTERM') } catch (e) { clearTimeout(timer); resolve() }
  })
}

before(async () => {
  clean()
  child = start()
  await waitReady()
})

after(async () => {
  await stop(child)
  clean()
})

test('fresh database applies all schema migrations and reports them in health', async () => {
  const res = await fetch(BASE + '/api/health')
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.data.db.schema.version, 5)
  assert.equal(body.data.db.schema.applied, 5)
})

test('restarting an existing database does not reapply migrations', async () => {
  await stop(child)
  child = start()
  await waitReady()
  const res = await fetch(BASE + '/api/health')
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.data.db.schema.version, 5)
  assert.equal(body.data.db.schema.applied, 5)
})
