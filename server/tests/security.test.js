const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('child_process')
const { DatabaseSync } = require('node:sqlite')
const path = require('path')
const fs = require('fs')

const PORT = 9207
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'security.sqlite')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB, LB_BACKUP_DIR: path.join(__dirname, 'security-backups') },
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

test('客户登录必须提供 openid，不能由服务端任意生成身份', async () => {
  const bad = await api('POST', '/api/auth/customer', { name: '无 openid' })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'auth.oauth.failed')
  const good = await api('POST', '/api/auth/customer', { openid: 'security-openid-1' })
  assert.equal(good.ok, true)
})

test('静态服务不泄露源码、数据库与配置', async () => {
  for (const p of ['/server/index.js', '/server/config.js', '/data/lbbbs.sqlite', '/.env.example', '/package.json']) {
    const res = await fetch(BASE + p)
    assert.notEqual(res.status, 200, `${p} should not be served`)
  }
  const page = await fetch(BASE + '/web/index.html')
  assert.equal(page.status, 200)
})

test('客户端伪造价格无效，订单金额以服务端商品表为准', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'security-price-test' })
  const product = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101')
  const placed = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: '被篡改的名称', price: 1 }, qty: 1 }],
    address: { name: '测试', phone: '13800138000', detail: '测试地址' }
  }, c.data.token)
  assert.equal(placed.ok, true)
  assert.equal(placed.data.total, product.price)
  assert.equal(placed.data.items[0].name, product.name)
  assert.equal(placed.data.items[0].price, product.price)
})

test('订单与支付单响应不泄露支付签名，且不能查他人支付单', async () => {
  const a = await api('POST', '/api/auth/customer', { openid: 'security-pay-a' })
  const b = await api('POST', '/api/auth/customer', { openid: 'security-pay-b' })
  const placed = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', qty: 1 } }],
    address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, a.data.token)
  assert.equal(Object.prototype.hasOwnProperty.call(placed.data, 'paymentSignature'), false)
  const mine = await api('GET', `/api/payments/${placed.data.paymentId}`, null, a.data.token)
  assert.equal(mine.ok, true)
  assert.equal(Object.prototype.hasOwnProperty.call(mine.data, 'signature'), false)
  const other = await api('GET', `/api/payments/${placed.data.paymentId}`, null, b.data.token)
  assert.equal(other.ok, false)
  assert.equal(other.error.code, 'auth.deny.data_scope')
})

test('短信验证码为 6 位且错误尝试达到上限后被限流', async () => {
  const phone = '13700000009'
  const sent = await api('POST', '/api/auth/sms/send', { phone })
  assert.match(sent.data.devCode, /^\d{6}$/)
  for (let i = 0; i < 5; i++) {
    const bad = await api('POST', '/api/auth/sms/login', { phone, code: '000000' })
    assert.equal(bad.ok, false)
  }
  const blocked = await api('POST', '/api/auth/sms/login', { phone, code: sent.data.devCode })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.error.code, 'rate.limit')
})

test('登出后旧 token 立即失效', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'security-logout' })
  const out = await api('POST', '/api/logout', {}, c.data.token)
  assert.equal(out.ok, true)
  const me = await api('GET', '/api/me', null, c.data.token)
  assert.equal(me.ok, false)
  assert.equal(me.error.code, 'auth.token.revoked')
})

test('production refuses to start with mock payment gateway', () => {
  const db = path.join(__dirname, 'security-prod.sqlite')
  for (const f of [db, db + '-wal', db + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  const r = spawnSync(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: {
      ...process.env, NODE_ENV: 'production', PORT: '9399', LB_DB_PATH: db,
      LB_CORS_ORIGIN: 'https://example.com', LB_PAY_SECRET: 'prod-test-secret-0123456789',
      LB_PAY_GATEWAY: 'mock'
    },
    encoding: 'utf8', timeout: 8000
  })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /禁止使用 mock/)
  for (const f of [db, db + '-wal', db + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
})

test('oversized request body is rejected with 413', async () => {
  const res = await fetch(BASE + '/api/auth/customer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ openid: 'x'.repeat(1024 * 1024 + 1024) })
  })
  assert.equal(res.status, 413)
  const body = await res.json()
  assert.equal(body.error.code, 'payload.too_large')
})

test('SMS codes are stored as hashes instead of plaintext', async () => {
  const phone = '13700000019'
  const sent = await api('POST', '/api/auth/sms/send', { phone })
  const db = new DatabaseSync(DB)
  const row = db.prepare('SELECT code,code_hash FROM sms_codes WHERE phone=?').get(phone)
  db.close()
  assert.equal(row.code, '')
  assert.match(row.code_hash, /^[a-f0-9]{64}$/)
  assert.notEqual(row.code_hash, sent.data.devCode)
})
