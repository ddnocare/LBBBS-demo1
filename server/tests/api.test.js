const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

// Seam 2: HTTP API（方案 1.10c 已确认）
// 测试只通过公共 HTTP 接口观察行为，不查询数据库、不调用内部函数

const PORT = 9199
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'test.sqlite')
const BACKUP_DIR = path.join(__dirname, 'backups')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB, LB_BACKUP_DIR: BACKUP_DIR },
    stdio: 'ignore'
  })
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start')
})

after(() => {
  if (child) child.kill()
  if (fs.existsSync(BACKUP_DIR)) fs.rmSync(BACKUP_DIR, { recursive: true, force: true })
})

async function api(method, p, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json()) }
}

test('静态资源路径 /admin/index.html 返回商家后台页面', async () => {
  const res = await fetch(BASE + '/admin/index.html')
  assert.equal(res.status, 200)
  const html = await res.text()
  assert.match(html, /商家管理后台/)
})

test('后台引用的设计资源在根路径可访问', async () => {
  for (const p of ['/design.css', '/design.js']) {
    const res = await fetch(BASE + p)
    assert.equal(res.status, 200, `${p} should be served`)
  }
})

test('后台样式覆盖客户预览页的深色 body 背景', async () => {
  const res = await fetch(BASE + '/admin/admin.css')
  assert.equal(res.status, 200)
  const css = await res.text()
  assert.match(css, /body\s*\{[^}]*background(?:-color)?\s*:\s*var\(--bg\)/)
})

test('公开筛选接口从服务端商品数据返回分类标签与材质', async () => {
  const all = await api('GET', '/api/filters')
  assert.equal(all.ok, true)
  assert.ok(all.data.chips.length > 0)
  assert.ok(all.data.materials.includes('全部材质'))
  assert.ok(all.data.materials.length > 1)
  const desk = await api('GET', '/api/filters?type=desk')
  assert.equal(desk.ok, true)
  assert.ok(desk.data.chips.length > 0)
  assert.ok(desk.data.chips.every(c => all.data.chips.includes(c)))
})

test('客户微信授权获得 token，商家账号密码登录获得 merchant 角色', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'test-openid-1', name: '测试客户' })
  assert.equal(c.ok, true)
  assert.equal(c.data.role, 'customer')
  const m = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  assert.equal(m.ok, true)
  assert.equal(m.data.role, 'merchant')
})

test('商家登录密码错误返回授权失败错误码', async () => {
  const r = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: 'wrong' })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'auth.oauth.failed')
})

test('未带 token 访问订单接口被拒，错误码为凭证过期', async () => {
  const r = await api('GET', '/api/orders')
  assert.equal(r.status, 401)
  assert.equal(r.error.code, 'auth.token.expired')
})

test('客户下单→商家后台可见→发货→客户确认收货，消息按角色投递', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'test-openid-2', name: '下单客户' })
  const m = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  const ct = c.data.token, mt = m.data.token

  const placed = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: '橡木长桌', price: 3280 }, qty: 1, color: '原木色' }],
    address: { name: '测试', phone: '13800138000', detail: '测试地址' }, pay: 'wechat'
  }, ct)
  assert.equal(placed.ok, true)
  assert.equal(placed.data.status, '待支付')
  assert.equal(placed.data.total, 3280)
  const no = placed.data.no

  const merchantOrders = await api('GET', '/api/orders', null, mt)
  assert.equal(merchantOrders.ok, true)
  assert.ok(merchantOrders.data.list.some(o => o.no === no))

  const paid = await api('POST', `/api/payments/${placed.data.paymentId}/pay`, {}, ct)
  assert.equal(paid.ok, true)
  assert.equal(paid.data.orderStatus, '待发货')

  const customerShipBlocked = await api('POST', `/api/orders/${no}/advance`, { to: '待收货' }, ct)
  assert.equal(customerShipBlocked.ok, false)
  assert.equal(customerShipBlocked.error.code, 'auth.deny.role')

  const shipped = await api('POST', `/api/orders/${no}/advance`, { to: '待收货' }, mt)
  assert.equal(shipped.ok, true)
  assert.equal(shipped.data.status, '待收货')

  const done = await api('POST', `/api/orders/${no}/advance`, { to: '已完成' }, ct)
  assert.equal(done.ok, true)
  assert.equal(done.data.status, '已完成')

  const cm = await api('GET', '/api/messages', null, ct)
  assert.ok(cm.data.list.some(x => x.title === '订单已发货'))
  const mm = await api('GET', '/api/messages', null, mt)
  assert.ok(mm.data.list.some(x => x.title === '新订单待处理'))
})

test('非法状态流转被拦截并返回独立错误码', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'test-openid-3', name: '非法流转' })
  const placed = await api('POST', '/api/orders', {
    items: [{ product: { code: 'C101', name: '橡木餐椅', price: 880 }, qty: 1 }],
    address: { name: '测试', phone: '13800138000', detail: '测试地址' }
  }, c.data.token)
  const illegal = await api('POST', `/api/orders/${placed.data.no}/advance`, { to: '已完成' }, c.data.token)
  assert.equal(illegal.ok, false)
  assert.equal(illegal.error.code, 'order.reject.transition')
})

test('越权访问他人订单被拒，错误码为数据越权', async () => {
  const a = await api('POST', '/api/auth/customer', { openid: 'scope-a', name: 'A' })
  const b = await api('POST', '/api/auth/customer', { openid: 'scope-b', name: 'B' })
  const placed = await api('POST', '/api/orders', {
    items: [{ code: 'Z101', name: '橡木长桌', price: 3280, qty: 1 }],
    address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, a.data.token)
  const leak = await api('GET', `/api/orders/${placed.data.no}`, null, b.data.token)
  assert.equal(leak.ok, false)
  assert.equal(leak.error.code, 'auth.deny.data_scope')
})

test('分页总数是权限过滤后的总数，不泄露全量订单数', async () => {
  const c = await api('POST', '/api/auth/customer', { openid: 'page-test', name: '分页客户' })
  const placed = await api('POST', '/api/orders', {
    items: [{ code: 'C101', name: '橡木餐椅', price: 880, qty: 1 }],
    address: { name: '分页', phone: '13800138000', detail: '地址' }
  }, c.data.token)
  assert.equal(placed.ok, true)
  const page = await api('GET', '/api/orders?page=1&pageSize=2', null, c.data.token)
  assert.equal(page.ok, true)
  assert.equal(page.data.page, 1)
  assert.equal(page.data.pageSize, 2)
  assert.equal(page.data.total, 1)
  assert.ok(page.data.list.every(o => o.customer_id === String(page.data.list[0].customer_id)))
})

test('健康检查公开返回数据库与 Redis 状态', async () => {
  const r = await api('GET', '/api/health')
  assert.equal(r.ok, true)
  assert.equal(r.data.db.ok, true)
  assert.equal(typeof r.data.redis.enabled, 'boolean')
  assert.ok(r.data.uptimeSeconds >= 0)
})

test('商家可生成数据库备份，客户登出后 token 失效', async () => {
  const m = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  const backup = await api('POST', '/api/admin/backup', {}, m.data.token)
  assert.equal(backup.ok, true)
  assert.ok(!path.isAbsolute(backup.data.file), 'backup response should not leak absolute path')
  assert.ok(fs.existsSync(path.join(BACKUP_DIR, backup.data.file)))

  const c = await api('POST', '/api/auth/customer', { openid: 'logout-test', name: '登出测试' })
  const before = await api('GET', '/api/orders', null, c.data.token)
  assert.equal(before.ok, true)
  await api('POST', '/api/logout', {}, c.data.token)
  const after = await api('GET', '/api/orders', null, c.data.token)
  assert.equal(after.ok, false)
  assert.equal(after.error.code, 'auth.token.revoked')
})
