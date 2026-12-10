const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9209
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'config-center.sqlite')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB },
    stdio: 'ignore'
  })
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start')
})

after(() => {
  if (child) child.kill()
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
})

async function api(method, p, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json()) }
}

test('public config endpoint returns all registered defaults', async () => {
  const r = await api('GET', '/api/config')
  assert.equal(r.ok, true)
  assert.equal(r.data.mallName, '萝卜BBS')
  assert.equal(r.data.hotSearchWords, '沙发,床垫,衣柜,餐桌,书桌')
  assert.ok(Array.isArray(r.data.homeSections))
  assert.equal(r.data.points_step, 100)
})

test('merchant can update config and changes are visible publicly', async () => {
  const login = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  assert.equal(login.ok, true)
  const denied = await api('GET', '/api/admin/config/definitions')
  assert.equal(denied.ok, false)
  const defs = await api('GET', '/api/admin/config/definitions', null, login.data.token)
  assert.equal(defs.ok, true)
  assert.ok(defs.data.some(d => d.key === 'mallName'))
  assert.ok(defs.data.every(d => !('default' in d)))

  const saved = await api('POST', '/api/admin/config', {
    mallName: '我的家具馆', hotSearchWords: '胡桃木,沙发', noticeBarEnabled: false
  }, login.data.token)
  assert.equal(saved.ok, true)
  const publicConfig = await api('GET', '/api/config')
  assert.equal(publicConfig.data.mallName, '我的家具馆')
  assert.equal(publicConfig.data.hotSearchWords, '胡桃木,沙发')
  assert.equal(publicConfig.data.noticeBarEnabled, false)
})

test('invalid config values are rejected without partial writes', async () => {
  const login = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  const bad = await api('POST', '/api/admin/config', {
    mallName: '不应保存', hotSearchWords: '', homeSections: 'NOT_JSON'
  }, login.data.token)
  assert.equal(bad.ok, false)
  const publicConfig = await api('GET', '/api/config')
  assert.equal(publicConfig.data.mallName, '我的家具馆', '非法批次不应部分写入')
  assert.equal(publicConfig.data.hotSearchWords, '胡桃木,沙发', '已保存的值不应被非法批次破坏')
})
